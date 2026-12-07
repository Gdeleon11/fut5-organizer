-- =============================================================================
-- Migration: International Revenue V1 — BASIC en USD (El Salvador primero)
--
-- Requiere 20261201000000_revenue_multiperiod. Idempotente.
--
-- * subscription_checkouts / subscription_payments aceptan GTQ y USD.
-- * group_subscriptions.currency (default GTQ: todas las filas existentes son
--   GTQ y conservan su precio y condiciones). subscription_checkouts.market
--   guarda el país que el organizador confirmó.
-- * apply_verified_payment escribe la moneda del checkout en el plan del grupo.
-- * group_plan expone la moneda.
-- * revenue_ledger y revenue_mrr se preservan: mismas columnas, en el mismo
--   orden, más `currency` al final. revenue_mrr agrupa por moneda: nunca suma
--   GTQ con USD.
-- * fx_rates + revenue_consolidated_gtq: reporte en GTQ equivalente que
--   muestra el tipo de cambio empleado (nunca se usa para cobrar).
-- =============================================================================

BEGIN;

-- 1. Monedas permitidas --------------------------------------------------------
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conrelid::regclass AS tbl, conname
      FROM pg_constraint
     WHERE contype = 'c'
       AND conrelid IN ('public.subscription_checkouts'::regclass, 'public.subscription_payments'::regclass)
       AND pg_get_constraintdef(oid) ILIKE '%currency%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $do$;

ALTER TABLE public.subscription_checkouts
  ADD CONSTRAINT subscription_checkouts_currency_check CHECK (currency IN ('GTQ', 'USD'));
ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_currency_check CHECK (currency IN ('GTQ', 'USD'));

ALTER TABLE public.subscription_checkouts ADD COLUMN IF NOT EXISTS market text;
DO $$ BEGIN
  ALTER TABLE public.subscription_checkouts
    ADD CONSTRAINT subscription_checkouts_market_check CHECK (market IS NULL OR market ~ '^[A-Z]{2,5}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.group_subscriptions ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'GTQ';
DO $$ BEGIN
  ALTER TABLE public.group_subscriptions
    ADD CONSTRAINT group_subscriptions_currency_check CHECK (currency IN ('GTQ', 'USD'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. apply_verified_payment: la moneda del checkout pasa al plan del grupo ------
CREATE OR REPLACE FUNCTION public.apply_verified_payment(
  p_checkout_id uuid,
  p_provider_payment_id text,
  p_provider_subscription_id text,
  p_amount_cents integer,
  p_currency text,
  p_period_end timestamptz,
  p_event_id text,
  p_provider_fee_cents integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c public.subscription_checkouts%ROWTYPE;
  s public.group_subscriptions%ROWTYPE;
  v_until date;
  v_start date;
  v_payment_id uuid;
  v_renewal boolean;
BEGIN
  IF p_provider_payment_id IS NULL OR length(p_provider_payment_id) = 0 THEN
    RAISE EXCEPTION 'provider_payment_id_required';
  END IF;

  SELECT * INTO c FROM public.subscription_checkouts WHERE id = p_checkout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'checkout_not_found'; END IF;
  IF p_amount_cents IS DISTINCT FROM c.amount_cents OR p_currency IS DISTINCT FROM c.currency THEN
    RAISE EXCEPTION 'amount_mismatch';
  END IF;

  SELECT * INTO s FROM public.group_subscriptions
   WHERE group_id = c.group_id AND environment = c.environment FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.subscription_payments
              WHERE provider = 'recurrente' AND provider_payment_id = p_provider_payment_id) THEN
    RETURN jsonb_build_object('duplicate', true, 'group_id', c.group_id, 'valid_until', s.valid_until);
  END IF;

  IF p_period_end IS NOT NULL AND (p_period_end AT TIME ZONE 'America/Guatemala')::date > current_date THEN
    v_until := (p_period_end AT TIME ZONE 'America/Guatemala')::date;
    v_start := current_date;
  ELSE
    v_start := GREATEST(current_date,
                 COALESCE(CASE WHEN s.status IN ('active', 'past_due', 'canceled') THEN s.valid_until END, current_date));
    v_until := (v_start + make_interval(months => c.period_months))::date;
  END IF;
  IF s.id IS NOT NULL AND s.plan_tier = c.plan_tier AND s.valid_until > v_until THEN
    v_until := s.valid_until; -- never shorten paid or courtesy time
  END IF;

  v_renewal := p_provider_subscription_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.subscription_payments
     WHERE provider = 'recurrente' AND provider_subscription_id = p_provider_subscription_id);

  INSERT INTO public.subscription_payments (
    group_id, plan_tier, amount_cents, currency, payment_date,
    validity_period_start, validity_period_end, payment_method, payment_reference, notes,
    provider, provider_payment_id, provider_checkout_id, provider_subscription_id, environment, raw_event_id,
    period_months, provider_fee_cents, is_renewal, acquired_by
  ) VALUES (
    c.group_id, c.plan_tier, c.amount_cents, c.currency, current_date,
    v_start, v_until,
    CASE c.method WHEN 'card_recurring' THEN 'recurrente_card' ELSE 'recurrente_bank_transfer' END,
    p_provider_payment_id, 'Recurrente ' || c.environment,
    'recurrente', p_provider_payment_id, c.provider_checkout_id, p_provider_subscription_id, c.environment, p_event_id,
    c.period_months, p_provider_fee_cents, v_renewal, c.created_by
  )
  ON CONFLICT (provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_payment_id;

  IF v_payment_id IS NULL THEN
    RETURN jsonb_build_object('duplicate', true, 'group_id', c.group_id, 'valid_until', s.valid_until);
  END IF;

  INSERT INTO public.group_subscriptions AS g (
    group_id, plan_tier, status, valid_from, valid_until, environment, provider,
    provider_subscription_id, provider_checkout_id, cancel_at_period_end, current_period_end, last_payment_at,
    period_months, amount_cents, currency, scheduled_period_months, canceled_at
  ) VALUES (
    c.group_id, c.plan_tier, 'active', current_date, v_until, c.environment, 'recurrente',
    p_provider_subscription_id, c.provider_checkout_id, false, p_period_end, now(),
    c.period_months, c.amount_cents, c.currency, NULL, NULL
  )
  ON CONFLICT (group_id, environment) DO UPDATE SET
    plan_tier = EXCLUDED.plan_tier,
    status = 'active',
    valid_from = CASE WHEN g.status IN ('active', 'past_due', 'canceled') AND g.valid_until >= current_date
                      THEN g.valid_from ELSE current_date END,
    valid_until = EXCLUDED.valid_until,
    provider = 'recurrente',
    cancel_at_period_end = CASE
      WHEN EXCLUDED.provider_subscription_id IS NOT NULL
       AND EXCLUDED.provider_subscription_id IS DISTINCT FROM g.provider_subscription_id THEN false
      ELSE g.cancel_at_period_end END,
    canceled_at = CASE
      WHEN EXCLUDED.provider_subscription_id IS NOT NULL
       AND EXCLUDED.provider_subscription_id IS DISTINCT FROM g.provider_subscription_id THEN NULL
      ELSE g.canceled_at END,
    scheduled_period_months = CASE
      WHEN g.scheduled_period_months = EXCLUDED.period_months THEN NULL
      ELSE g.scheduled_period_months END,
    provider_subscription_id = COALESCE(EXCLUDED.provider_subscription_id, g.provider_subscription_id),
    provider_checkout_id = EXCLUDED.provider_checkout_id,
    current_period_end = COALESCE(EXCLUDED.current_period_end, g.current_period_end),
    period_months = EXCLUDED.period_months,
    amount_cents = EXCLUDED.amount_cents,
    currency = EXCLUDED.currency,
    last_payment_at = now(),
    updated_at = now();

  UPDATE public.subscription_checkouts
     SET status = 'paid',
         paid_at = COALESCE(paid_at, now()),
         provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id)
   WHERE id = c.id;

  RETURN jsonb_build_object('duplicate', false, 'group_id', c.group_id, 'plan_tier', c.plan_tier,
                            'period_months', c.period_months, 'currency', c.currency, 'valid_until', v_until,
                            'payment_id', v_payment_id, 'is_renewal', v_renewal);
END;
$$;

-- 3. group_plan expone la moneda ------------------------------------------------
CREATE OR REPLACE FUNCTION public.group_plan(p_group_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
           'plan_tier', s.plan_tier,
           'status', s.status,
           'valid_until', s.valid_until,
           'cancel_at_period_end', s.cancel_at_period_end,
           'environment', s.environment,
           'recurring', s.provider_subscription_id IS NOT NULL,
           'courtesy', s.provider = 'courtesy',
           'period_months', s.period_months,
           'currency', s.currency,
           'next_charge_cents', CASE WHEN s.provider_subscription_id IS NOT NULL AND NOT s.cancel_at_period_end
                                       AND s.status IN ('active', 'past_due') THEN s.amount_cents END,
           'next_charge_at', CASE WHEN s.provider_subscription_id IS NOT NULL AND NOT s.cancel_at_period_end
                                    AND s.status IN ('active', 'past_due') THEN s.current_period_end END,
           'scheduled_period_months', s.scheduled_period_months,
           'ad_free', s.plan_tier = 'plus')
    FROM public.group_subscriptions s
   WHERE s.group_id = p_group_id
     AND s.status IN ('active', 'past_due', 'canceled')
     AND s.valid_until >= current_date
     AND EXISTS (SELECT 1 FROM public.group_members gm
                  WHERE gm.group_id = p_group_id AND gm.profile_id = auth.uid() AND gm.is_active = true)
   ORDER BY (s.plan_tier = 'plus') DESC, s.valid_until DESC
   LIMIT 1;
$$;

-- 4. Tipos de cambio para reportes (solo contabilidad, nunca cobros) ------------
CREATE TABLE IF NOT EXISTS public.fx_rates (
  currency text NOT NULL CHECK (currency IN ('USD')),
  effective_date date NOT NULL,
  gtq_per_unit numeric(12, 5) NOT NULL CHECK (gtq_per_unit > 0),
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (currency, effective_date)
);
ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fx_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.fx_rates TO authenticated;
GRANT ALL ON TABLE public.fx_rates TO service_role;
DROP POLICY IF EXISTS fx_rates_operator_read ON public.fx_rates;
CREATE POLICY fx_rates_operator_read ON public.fx_rates FOR SELECT TO authenticated
  USING (public.is_commercial_operator());

-- 5. Vistas: mismas columnas y orden + currency al final -------------------------
DO $do$
DECLARE opt text := CASE WHEN current_setting('server_version_num')::int >= 150000
                         THEN ' WITH (security_invoker = true)' ELSE '' END;
BEGIN
  EXECUTE 'CREATE OR REPLACE VIEW public.revenue_ledger' || opt || $v$ AS
SELECT p.id,
       p.recorded_at,
       p.environment,
       p.group_id,
       p.acquired_by,
       p.plan_tier,
       p.period_months,
       p.amount_cents                                         AS gross_cents,
       p.provider_fee_cents,
       CASE WHEN p.provider_fee_cents IS NULL THEN NULL
            ELSE p.amount_cents - p.provider_fee_cents END    AS net_cents,
       round(p.amount_cents::numeric / p.period_months, 2)    AS mrr_contribution_cents,
       p.validity_period_start,
       p.validity_period_end,
       p.is_renewal,
       p.payment_method,
       p.provider_payment_id,
       p.provider_subscription_id,
       p.currency
  FROM public.subscription_payments p
 WHERE p.provider = 'recurrente'
$v$;
  EXECUTE 'CREATE OR REPLACE VIEW public.revenue_mrr' || opt || $v$ AS
SELECT s.environment,
       count(*) FILTER (WHERE s.provider_subscription_id IS NOT NULL)                              AS paying_groups,
       round(sum(s.amount_cents::numeric / s.period_months)
             FILTER (WHERE s.provider_subscription_id IS NOT NULL), 2)                            AS mrr_cents,
       round(sum(s.amount_cents::numeric / s.period_months)
             FILTER (WHERE s.provider_subscription_id IS NOT NULL AND NOT s.cancel_at_period_end), 2) AS committed_mrr_cents,
       count(*) FILTER (WHERE (s.cancel_at_period_end OR s.status = 'canceled')
                          AND s.scheduled_period_months IS NULL)                                    AS canceling_or_canceled,
       count(*) FILTER (WHERE s.provider = 'courtesy')                                             AS courtesy_groups,
       count(*) FILTER (WHERE s.scheduled_period_months IS NOT NULL)                               AS scheduled_period_changes,
       s.currency
  FROM public.group_subscriptions s
 WHERE s.status IN ('active', 'past_due', 'canceled') AND s.valid_until >= current_date
 GROUP BY s.environment, s.currency
$v$;
  -- Consolidado en GTQ equivalente: cada pago USD usa el último tipo de cambio
  -- vigente a su fecha de pago (fx_rates); GTQ queda 1:1. fx_* muestra la tasa.
  EXECUTE 'CREATE OR REPLACE VIEW public.revenue_consolidated_gtq' || opt || $v$ AS
SELECT l.environment,
       date_trunc('month', l.recorded_at AT TIME ZONE 'America/Guatemala')::date AS month,
       l.currency,
       count(*)                                                         AS payments,
       sum(l.gross_cents)                                               AS gross_cents_original,
       sum(l.net_cents)                                                 AS net_cents_original,
       max(fx.gtq_per_unit)                                             AS fx_gtq_per_unit,
       max(fx.effective_date)                                           AS fx_effective_date,
       max(fx.source)                                                   AS fx_source,
       round(sum(l.gross_cents * CASE WHEN l.currency = 'GTQ' THEN 1 ELSE fx.gtq_per_unit END), 0) AS gross_cents_gtq_equiv,
       round(sum(l.net_cents * CASE WHEN l.currency = 'GTQ' THEN 1 ELSE fx.gtq_per_unit END), 0)   AS net_cents_gtq_equiv,
       bool_or(l.currency <> 'GTQ' AND fx.gtq_per_unit IS NULL)         AS missing_fx_rate
  FROM public.revenue_ledger l
  LEFT JOIN LATERAL (
         SELECT r.gtq_per_unit, r.effective_date, r.source
           FROM public.fx_rates r
          WHERE r.currency = l.currency
            AND r.effective_date <= (l.recorded_at AT TIME ZONE 'America/Guatemala')::date
          ORDER BY r.effective_date DESC
          LIMIT 1) fx ON l.currency <> 'GTQ'
 GROUP BY l.environment, 2, l.currency
$v$;
END $do$;

REVOKE ALL ON public.revenue_ledger, public.revenue_mrr, public.revenue_consolidated_gtq FROM PUBLIC, anon;
GRANT SELECT ON public.revenue_ledger, public.revenue_mrr, public.revenue_consolidated_gtq TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.group_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_plan(uuid) TO authenticated, service_role;

COMMIT;
