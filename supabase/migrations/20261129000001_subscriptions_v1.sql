-- =============================================================================
-- Migration: Revenue V1 — Suscripciones de grupo (BASIC Q10 / PLUS Q50)
--
-- Safe & idempotent for Staging. NOT to be applied to Production until GO.
--
-- Tables:
--   public.group_subscriptions   — Plan activo de cada grupo (BASIC/PLUS)
--   public.subscription_payments — Pagos verificados de suscripciones
--
-- RLS:
--   - group_subscriptions: miembros del grupo pueden leer; comercial_operators
--     pueden gestionar.
--   - subscription_payments: solo commercial_operators pueden insertar/leer.
--
-- No hay tablas de sponsors ni patrocinios de Revenue V0.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. group_subscriptions — Plan de suscripción activo de cada grupo
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  plan_tier text NOT NULL CHECK (plan_tier IN ('basic', 'plus')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'canceled', 'expired', 'past_due')),
  valid_from date NOT NULL DEFAULT CURRENT_DATE,
  valid_until date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS group_subscriptions_group_id_active_idx
  ON public.group_subscriptions (group_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS group_subscriptions_group_id_idx
  ON public.group_subscriptions (group_id);

ALTER TABLE public.group_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.group_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.group_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.group_subscriptions TO service_role;

-- Miembros del grupo pueden leer la suscripción de su propio grupo
CREATE POLICY "group_subscriptions_select_group_member"
  ON public.group_subscriptions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = group_subscriptions.group_id
        AND gm.profile_id = auth.uid()
        AND gm.is_active = true
    )
  );

-- Comercial operators pueden gestionar todas las suscripciones
CREATE POLICY "group_subscriptions_manage_commercial_operator"
  ON public.group_subscriptions
  FOR ALL
  TO authenticated
  USING (public.is_commercial_operator())
  WITH CHECK (public.is_commercial_operator());

-- ---------------------------------------------------------------------------
-- 2. subscription_payments — Pagos verificados de suscripciones
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  plan_tier text NOT NULL CHECK (plan_tier IN ('basic', 'plus')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'GTQ' CHECK (currency = 'GTQ'),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  validity_period_start date NOT NULL,
  validity_period_end date NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('transferencia', 'efectivo', 'yape', 'placa')),
  payment_reference text,
  notes text,
  recorded_by uuid REFERENCES auth.users(id),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscription_payments_group_id_idx
  ON public.subscription_payments (group_id);
CREATE INDEX IF NOT EXISTS subscription_payments_payment_date_idx
  ON public.subscription_payments (payment_date);
CREATE INDEX IF NOT EXISTS subscription_payments_validity_idx
  ON public.subscription_payments (validity_period_start, validity_period_end);

ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.subscription_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.subscription_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.subscription_payments TO service_role;

-- Comercial operators pueden leer y gestionar todos los pagos
CREATE POLICY "subscription_payments_select_commercial_operator"
  ON public.subscription_payments
  FOR SELECT
  TO authenticated
  USING (public.is_commercial_operator());

CREATE POLICY "subscription_payments_insert_commercial_operator"
  ON public.subscription_payments
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_commercial_operator());

CREATE POLICY "subscription_payments_update_commercial_operator"
  ON public.subscription_payments
  FOR UPDATE
  TO authenticated
  USING (public.is_commercial_operator())
  WITH CHECK (public.is_commercial_operator());

COMMIT;

-- Verificación
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('group_subscriptions', 'subscription_payments')
ORDER BY table_name;
