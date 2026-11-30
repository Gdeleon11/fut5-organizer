-- =============================================================================
-- Migration: Código promocional F5-AMIGO30 (Revenue V1.1)
--
-- Safe & idempotent para Staging. NO aplicar en Production hasta GO.
--
-- * Inserta el código F5-AMIGO30: BASIC 30 días, 1 redención, grupo nuevo.
-- * Crea la función RPC redeem_promo_code: validación y consumo atómicos
--   en el servidor (una sola transacción, fila bloqueada con FOR UPDATE).
-- * No inserta en subscription_payments: la cortesía no contabiliza como
--   ingreso ni MRR pagado (provider = 'courtesy', revenue_mrr la cuenta como
--   courtesy_groups aparte, revenue_ledger solo filtra provider='recurrente').
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Código F5-AMIGO30 (idempotente: re-ejecutar no duplica ni desconfigura)
-- ---------------------------------------------------------------------------
INSERT INTO public.promo_codes (code, plan_tier, free_days, max_redemptions, expires_at, campaign_id, is_active)
VALUES ('F5-AMIGO30', 'basic', 30, 1, '2027-12-31', 'amigo-30d', true)
ON CONFLICT (code) DO UPDATE SET
  plan_tier = EXCLUDED.plan_tier,
  free_days = EXCLUDED.free_days,
  max_redemptions = EXCLUDED.max_redemptions,
  expires_at = EXCLUDED.expires_at,
  campaign_id = EXCLUDED.campaign_id,
  is_active = true,
  used_count = 0,
  used_by = NULL,
  used_at = NULL;

-- ---------------------------------------------------------------------------
-- 2. Función RPC: canje atómico del código promocional
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_code text, p_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code public.promo_codes%ROWTYPE;
  v_valid_until date;
BEGIN
  -- Bloquear la fila del código para evitar doble canje concurrente
  -- (una sola transacción: validar y consumir atómicamente).
  SELECT * INTO v_code
  FROM public.promo_codes
  WHERE code = trim(upper(p_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'promo_code_not_found';
  END IF;

  IF NOT v_code.is_active THEN
    RAISE EXCEPTION 'promo_code_inactive';
  END IF;

  IF v_code.expires_at < current_date THEN
    RAISE EXCEPTION 'promo_code_expired';
  END IF;

  IF v_code.used_count >= v_code.max_redemptions THEN
    RAISE EXCEPTION 'promo_code_fully_redeemed';
  END IF;

  -- El usuario debe ser miembro activo del grupo (grupo nuevo recién creado).
  IF NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND profile_id = auth.uid() AND is_active = true
  ) THEN
    RAISE EXCEPTION 'not_group_member';
  END IF;

  -- El grupo debe ser nuevo: sin suscripción activa y vigente.
  IF EXISTS (
    SELECT 1 FROM public.group_subscriptions
    WHERE group_id = p_group_id
      AND status = 'active'
      AND valid_until >= current_date
  ) THEN
    RAISE EXCEPTION 'group_already_subscribed';
  END IF;

  -- Desactivar eventuales filas activas ya vencidas (higiene de estado).
  UPDATE public.group_subscriptions
     SET status = 'expired'
   WHERE group_id = p_group_id
     AND environment = 'live'
     AND status = 'active'
     AND valid_until < current_date;

  -- Cortesía BASIC: 30 días gratis, sin cargo, sin renovación automática,
  -- jugadores gratis, no es ingreso ni MRR pagado (provider = 'courtesy').
  v_valid_until := current_date + v_code.free_days;

  INSERT INTO public.group_subscriptions (
    group_id, plan_tier, status, valid_from, valid_until,
    environment, provider, period_months, amount_cents
  ) VALUES (
    p_group_id, 'basic', 'active', current_date, v_valid_until,
    'live', 'courtesy', 1, 0
  )
  ON CONFLICT (group_id, environment) DO UPDATE SET
    plan_tier = 'basic',
    status = 'active',
    valid_from = current_date,
    valid_until = v_valid_until,
    provider = 'courtesy',
    period_months = 1,
    amount_cents = 0,
    updated_at = now();

  -- Consumir el código (atómico: una sola transacción).
  UPDATE public.promo_codes
     SET used_count = used_count + 1,
         used_by = auth.uid(),
         used_at = now()
   WHERE code = v_code.code;

  RETURN jsonb_build_object(
    'redeemed', true,
    'code', v_code.code,
    'plan_tier', 'basic',
    'free_days', v_code.free_days,
    'valid_until', v_valid_until,
    'group_id', p_group_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_promo_code(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(text, uuid) TO authenticated;

COMMIT;

-- Verificación
SELECT code, plan_tier, free_days, max_redemptions, used_count, expires_at, is_active
  FROM public.promo_codes WHERE code = 'F5-AMIGO30';
