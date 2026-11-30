-- =============================================================================
-- Migration: Revenue V1 — Recurrente payment engine
--
-- Depends on 20261129000001_subscriptions_v1.sql. Staging first; NOT for
-- Production until GO.
--
--   subscription_checkouts  — server-created pending checkouts (source of truth
--                             for amount/plan/group; webhook must match it)
--   payment_webhook_events  — Svix delivery log, dedup by svix-id
--   apply_verified_payment  — atomic, exactly-once activation / renewal
--   sync_subscription_status— past_due / cancel / reactivate sync
--   group_plan              — effective plan of a group (members only)
--
-- Players are never charged; groups without a plan keep every feature.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. group_subscriptions: one row per (group, environment)
-- ---------------------------------------------------------------------------
ALTER TABLE public.group_subscriptions
  ADD COLUMN IF NOT EXISTS environment text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS provider_subscription_id text,
  ADD COLUMN IF NOT EXISTS provider_checkout_id text,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS last_payment_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.group_subscriptions
    ADD CONSTRAINT group_subscriptions_environment_check CHECK (environment IN ('test', 'live'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DROP INDEX IF EXISTS public.group_subscriptions_group_id_active_idx;
CREATE UNIQUE INDEX IF NOT EXISTS group_subscriptions_group_env_uidx
  ON public.group_subscriptions (group_id, environment);
CREATE INDEX IF NOT EXISTS group_subscriptions_provider_sub_idx
  ON public.group_subscriptions (provider_subscription_id);

-- ---------------------------------------------------------------------------
-- 2. subscription_payments: provider fields + exactly-once constraint
-- ---------------------------------------------------------------------------
ALTER TABLE public.subscription_payments
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS provider_payment_id text,
  ADD COLUMN IF NOT EXISTS provider_checkout_id text,
  ADD COLUMN IF NOT EXISTS provider_subscription_id text,
  ADD COLUMN IF NOT EXISTS environment text,
  ADD COLUMN IF NOT EXISTS raw_event_id text;

ALTER TABLE public.subscription_payments
  DROP CONSTRAINT IF EXISTS subscription_payments_payment_method_check;
ALTER TABLE public.subscription_payments
  ADD CONSTRAINT subscription_payments_payment_method_check
  CHECK (payment_method IN ('transferencia', 'efectivo', 'yape', 'placa', 'recurrente_card', 'recurrente_bank_transfer'));

DO $$ BEGIN
  ALTER TABLE public.subscription_payments
    ADD CONSTRAINT subscription_payments_environment_check CHECK (environment IS NULL OR environment IN ('test', 'live'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS subscription_payments_provider_payment_uidx
  ON public.subscription_payments (provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

DROP POLICY IF EXISTS "subscription_payments_select_group_admin" ON public.subscription_payments;
CREATE POLICY "subscription_payments_select_group_admin"
  ON public.subscription_payments FOR SELECT TO authenticated
  USING (public.is_group_admin(group_id));

-- ---------------------------------------------------------------------------
-- 3. subscription_checkouts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_checkouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  plan_tier text NOT NULL CHECK (plan_tier IN ('basic', 'plus')),
  method text NOT NULL CHECK (method IN ('card_recurring', 'bank_transfer')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'GTQ' CHECK (currency = 'GTQ'),
  environment text NOT NULL CHECK (environment IN ('test', 'live')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
  provider_checkout_id text UNIQUE,
  provider_subscription_id text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS subscription_checkouts_group_idx ON public.subscription_checkouts (group_id, created_at DESC);

ALTER TABLE public.subscription_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.subscription_checkouts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.subscription_checkouts TO authenticated;
GRANT ALL ON TABLE public.subscription_checkouts TO service_role;
DROP POLICY IF EXISTS "subscription_checkouts_select_group_admin" ON public.subscription_checkouts;
CREATE POLICY "subscription_checkouts_select_group_admin"
  ON public.subscription_checkouts FOR SELECT TO authenticated
  USING (public.is_group_admin(group_id));

-- ---------------------------------------------------------------------------
-- 4. payment_webhook_events (service role only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  svix_id text PRIMARY KEY,
  event_type text NOT NULL,
  environment text NOT NULL CHECK (environment IN ('test', 'live')),
  payload jsonb,
  outcome text,
  error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.payment_webhook_events TO service_role;

-- ---------------------------------------------------------------------------
-- 5. apply_verified_payment — called only by the webhook after verifying the
--    payment against the Recurrente API. Exactly-once per provider payment.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_verified_payment(
  p_checkout_id uuid,
  p_provider_payment_id text,
  p_provider_subscription_id text,
  p_amount_cents integer,
  p_currency text,
  p_period_end timestamptz,
  p_event_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c public.subscription_checkouts%ROWTYPE;
  s public.group_subscriptions%ROWTYPE;
  v_until date;
  v_payment_id uuid;
BEGIN
  IF p_provider_payment_id IS NULL OR length(p_provider_payment_id) = 0 THEN
    RAISE EXCEPTION 'provider_payment_id_required';
  END IF;

  SELECT * INTO c FROM public.subscription_checkouts WHERE id = p_checkout_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'checkout_not_found'; END IF;
  IF p_amount_cents IS DISTINCT FROM c.amount_cents OR p_currency IS DISTINCT FROM c.currency THEN
    RAISE EXCEPTION 'amount_mismatch';
  END IF;

  -- Serialize all payments of this group/environment.
  SELECT * INTO s FROM public.group_subscriptions
   WHERE group_id = c.group_id AND environment = c.environment FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.subscription_payments
              WHERE provider = 'recurrente' AND provider_payment_id = p_provider_payment_id) THEN
    RETURN jsonb_build_object('duplicate', true, 'group_id', c.group_id, 'valid_until', s.valid_until);
  END IF;

  IF p_period_end IS NOT NULL AND (p_period_end AT TIME ZONE 'America/Guatemala')::date > current_date THEN
    v_until := (p_period_end AT TIME ZONE 'America/Guatemala')::date;
  ELSE
    v_until := (GREATEST(current_date,
                 COALESCE(CASE WHEN s.status IN ('active', 'past_due', 'canceled') THEN s.valid_until END, current_date))
               + interval '1 month')::date;
  END IF;
  IF s.id IS NOT NULL AND s.plan_tier = c.plan_tier AND s.valid_until > v_until THEN
    v_until := s.valid_until; -- never shorten paid time
  END IF;

  INSERT INTO public.subscription_payments (
    group_id, plan_tier, amount_cents, currency, payment_date,
    validity_period_start, validity_period_end, payment_method, payment_reference, notes,
    provider, provider_payment_id, provider_checkout_id, provider_subscription_id, environment, raw_event_id
  ) VALUES (
    c.group_id, c.plan_tier, c.amount_cents, c.currency, current_date,
    current_date, v_until,
    CASE c.method WHEN 'card_recurring' THEN 'recurrente_card' ELSE 'recurrente_bank_transfer' END,
    p_provider_payment_id, 'Recurrente ' || c.environment,
    'recurrente', p_provider_payment_id, c.provider_checkout_id, p_provider_subscription_id, c.environment, p_event_id
  )
  ON CONFLICT (provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_payment_id;

  IF v_payment_id IS NULL THEN
    RETURN jsonb_build_object('duplicate', true, 'group_id', c.group_id, 'valid_until', s.valid_until);
  END IF;

  INSERT INTO public.group_subscriptions AS g (
    group_id, plan_tier, status, valid_from, valid_until, environment, provider,
    provider_subscription_id, provider_checkout_id, cancel_at_period_end, current_period_end, last_payment_at
  ) VALUES (
    c.group_id, c.plan_tier, 'active', current_date, v_until, c.environment, 'recurrente',
    p_provider_subscription_id, c.provider_checkout_id, false, p_period_end, now()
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
    provider_subscription_id = COALESCE(EXCLUDED.provider_subscription_id, g.provider_subscription_id),
    provider_checkout_id = EXCLUDED.provider_checkout_id,
    current_period_end = COALESCE(EXCLUDED.current_period_end, g.current_period_end),
    last_payment_at = now(),
    updated_at = now();

  UPDATE public.subscription_checkouts
     SET status = 'paid',
         paid_at = COALESCE(paid_at, now()),
         provider_subscription_id = COALESCE(p_provider_subscription_id, provider_subscription_id)
   WHERE id = c.id;

  RETURN jsonb_build_object('duplicate', false, 'group_id', c.group_id, 'plan_tier', c.plan_tier,
                            'valid_until', v_until, 'payment_id', v_payment_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. sync_subscription_status — never extends paid time; only the matching
--    provider subscription may change the group's status.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 7. expire_group_subscriptions — housekeeping (status only; effective plan is
--    already computed by date in group_plan).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_group_subscriptions()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH x AS (
    UPDATE public.group_subscriptions SET status = 'expired', updated_at = now()
     WHERE status IN ('active', 'past_due', 'canceled') AND valid_until < current_date
    RETURNING 1)
  SELECT count(*)::integer FROM x;
$$;

-- ---------------------------------------------------------------------------
-- 8. group_plan — effective plan for members of the group (null otherwise).
-- ---------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_subscription_status(uuid, text, text, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_group_subscriptions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.group_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_subscription_status(uuid, text, text, boolean, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_group_subscriptions() TO service_role;
GRANT EXECUTE ON FUNCTION public.group_plan(uuid) TO authenticated, service_role;

COMMIT;
