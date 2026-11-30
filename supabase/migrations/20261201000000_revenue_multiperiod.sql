-- =============================================================================
-- Migration: Revenue V1.1 — multi-period plans (1/3/6/12 months) + revenue metrics
--
-- Additive. Depends on 20261130000000_recurrente_payments.sql.
-- Existing rows keep their conditions: period_months defaults to 1 (the BASIC
-- monthly subscription already paid stays monthly).
--
--   * period_months on checkouts / payments / group subscriptions
--   * amount_cents on group_subscriptions = next renewal amount
--   * scheduled_period_months: period change applied when the current paid
--     period ends (never two live subscriptions, never lost paid days)
--   * provider_fee_cents / is_renewal / acquired_by on payments
--   * revenue_ledger (cash) and revenue_mrr (normalized MRR) views,
--     security_invoker → RLS of the base tables applies
-- =============================================================================
BEGIN;

-- 1. Columns ------------------------------------------------------------------
ALTER TABLE public.subscription_checkouts
  ADD COLUMN IF NOT EXISTS period_months integer NOT NULL DEFAULT 1;
ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS period_months integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS provider_fee_cents integer,
  ADD COLUMN IF NOT EXISTS is_renewal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS acquired_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.group_subscriptions
  ADD COLUMN IF NOT EXISTS period_months integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS amount_cents integer,
  ADD COLUMN IF NOT EXISTS scheduled_period_months integer,
  ADD COLUMN IF NOT EXISTS canceled_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.subscription_checkouts ADD CONSTRAINT subscription_checkouts_period_check CHECK (period_months IN (1, 3, 6, 12));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.subscription_payments ADD CONSTRAINT subscription_payments_period_check CHECK (period_months IN (1, 3, 6, 12));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.subscription_payments ADD CONSTRAINT subscription_payments_fee_check CHECK (provider_fee_cents IS NULL OR provider_fee_cents >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.group_subscriptions ADD CONSTRAINT group_subscriptions_period_check CHECK (period_months IN (1, 3, 6, 12));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.group_subscriptions ADD CONSTRAINT group_subscriptions_sched_period_check CHECK (scheduled_period_months IS NULL OR scheduled_period_months IN (1, 3, 6, 12));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill: existing Recurrente subscriptions are monthly at their paid amount.
UPDATE public.group_subscriptions g
   SET amount_cents = c.amount_cents
  FROM public.subscription_checkouts c
 WHERE g.amount_cents IS NULL AND g.provider = 'recurrente' AND c.provider_checkout_id = g.provider_checkout_id;

-- 2. apply_verified_payment (adds p_provider_fee_cents; period-aware) ----------
DROP FUNCTION IF EXISTS public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text);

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

  -- Validity: the provider's verified period end; otherwise (one-time bank
  -- transfer) stack period_months on top of any remaining paid time.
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
    period_months, amount_cents, scheduled_period_months, canceled_at
  ) VALUES (
    c.group_id, c.plan_tier, 'active', current_date, v_until, c.environment, 'recurrente',
    p_provider_subscription_id, c.provider_checkout_id, false, p_period_end, now(),
    c.period_months, c.amount_cents, NULL, NULL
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
    last_payment_at = now(),
    updated_at = now();

  UPDATE public.subscription_checkouts
     SET status = 'paid',
         paid_at = COALESCE(paid_at, now()),
         provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id)
   WHERE id = c.id;

  RETURN jsonb_build_object('duplicate', false, 'group_id', c.group_id, 'plan_tier', c.plan_tier,
                            'period_months', c.period_months, 'valid_until', v_until,
                            'payment_id', v_payment_id, 'is_renewal', v_renewal);
END;
$$;

-- 3. sync_subscription_status: record canceled_at -----------------------------
CREATE OR REPLACE FUNCTION public.sync_subscription_status(
  p_checkout_id uuid,
  p_provider_subscription_id text,
  p_status text,
  p_cancel_at_period_end boolean,
  p_period_end timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c public.subscription_checkouts%ROWTYPE;
  v_count integer;
BEGIN
  IF p_status NOT IN ('active', 'past_due', 'canceled') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  SELECT * INTO c FROM public.subscription_checkouts WHERE id = p_checkout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'checkout_not_found'; END IF;

  UPDATE public.subscription_checkouts
     SET provider_subscription_id = COALESCE(provider_subscription_id, p_provider_subscription_id)
   WHERE id = c.id;

  UPDATE public.group_subscriptions g
     SET status = p_status,
         cancel_at_period_end = COALESCE(p_cancel_at_period_end, g.cancel_at_period_end),
         canceled_at = CASE
           -- a scheduled period change also turns renewal off, but it is not churn
           WHEN g.scheduled_period_months IS NOT NULL THEN g.canceled_at
           WHEN (p_status = 'canceled' OR COALESCE(p_cancel_at_period_end, false)) THEN COALESCE(g.canceled_at, now())
           WHEN p_status = 'active' AND NOT COALESCE(p_cancel_at_period_end, false) THEN NULL
           ELSE g.canceled_at END,
         current_period_end = COALESCE(p_period_end, g.current_period_end),
         provider_subscription_id = COALESCE(g.provider_subscription_id, p_provider_subscription_id),
         updated_at = now()
   WHERE g.group_id = c.group_id
     AND g.environment = c.environment
     AND (g.provider_subscription_id = p_provider_subscription_id
          OR (g.provider_subscription_id IS NULL AND g.provider_checkout_id = c.provider_checkout_id));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('updated', v_count, 'group_id', c.group_id);
END;
$$;

-- 4. group_plan exposes period / next charge / scheduled change ---------------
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

-- 5. Metrics views (RLS of base tables applies) --------------------------------
-- security_invoker (PG15+, Supabase runs 17) makes the views obey the RLS of
-- the base tables. Older local test servers create them without the option.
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
       p.provider_subscription_id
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
       count(*) FILTER (WHERE s.scheduled_period_months IS NOT NULL)                               AS scheduled_period_changes
  FROM public.group_subscriptions s
 WHERE s.status IN ('active', 'past_due', 'canceled') AND s.valid_until >= current_date
 GROUP BY s.environment
$v$;
END $do$;

REVOKE ALL ON public.revenue_ledger, public.revenue_mrr FROM PUBLIC, anon;
GRANT SELECT ON public.revenue_ledger, public.revenue_mrr TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.sync_subscription_status(uuid, text, text, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_subscription_status(uuid, text, text, boolean, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.group_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_plan(uuid) TO authenticated, service_role;

COMMIT;
