-- =============================================================================
-- Migration: Código promocional F5-AMIGO30 (Revenue V1.1)
--
-- Requiere 20261130000001_promo_codes (tabla promo_codes).
-- Idempotente. En Production se aplica únicamente al publicar la funcionalidad.
--
-- * Inserta el código F5-AMIGO30: BASIC 30 días, 1 redención, grupo nuevo.
--   Re-ejecutar NUNCA reinicia el uso de un código ya canjeado.
-- * validate_promo_code: consulta puntual (sin listar códigos) para la landing.
-- * redeem_promo_code: validación y consumo atómicos en el servidor (una sola
--   transacción, fila del código bloqueada con FOR UPDATE).
--   - Solo un admin/super_admin activo del grupo puede canjear.
--   - Solo grupos nuevos: sin ninguna fila en group_subscriptions ni pagos en
--     subscription_payments. Imposible reemplazar o pisar una suscripción
--     pagada (vigente, cancelada, vencida o en mora).
--   - Cortesía BASIC (provider = 'courtesy', amount 0, sin
--     provider_subscription_id): sin tarjeta, sin cobro, sin renovación, no
--     cuenta como ingreso (revenue_ledger) ni como MRR pagado (revenue_mrr).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Código F5-AMIGO30 (no pisa un código existente ni su uso)
-- ---------------------------------------------------------------------------
INSERT INTO public.promo_codes (code, plan_tier, free_days, max_redemptions, expires_at, campaign_id, is_active)
VALUES ('F5-AMIGO30', 'basic', 30, 1, '2027-12-31', 'amigo-30d', true)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. RPC: validación puntual de un código (anon y authenticated)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_promo_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code public.promo_codes%ROWTYPE;
BEGIN
  SELECT * INTO v_code FROM public.promo_codes WHERE code = upper(trim(coalesce(p_code, '')));
  IF NOT FOUND OR NOT v_code.is_active THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;
  IF v_code.expires_at < current_date THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired');
  END IF;
  IF v_code.used_count >= v_code.max_redemptions THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'fully_redeemed');
  END IF;
  RETURN jsonb_build_object('valid', true, 'code', v_code.code,
                            'plan_tier', v_code.plan_tier, 'free_days', v_code.free_days);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. RPC: canje atómico del código promocional
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_code text, p_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code public.promo_codes%ROWTYPE;
  v_valid_until date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  -- Autorización: admin o super_admin activo del grupo.
  IF NOT EXISTS (
    SELECT 1 FROM public.group_members
     WHERE group_id = p_group_id AND profile_id = v_uid AND is_active = true
       AND role IN ('admin', 'super_admin')
  ) THEN
    RAISE EXCEPTION 'not_group_admin';
  END IF;

  -- Bloquear la fila del código: canjes concurrentes se serializan aquí.
  SELECT * INTO v_code
    FROM public.promo_codes
   WHERE code = upper(trim(coalesce(p_code, '')))
   FOR UPDATE;

  IF NOT FOUND OR NOT v_code.is_active THEN
    RAISE EXCEPTION 'promo_code_not_found';
  END IF;
  IF v_code.expires_at < current_date THEN
    RAISE EXCEPTION 'promo_code_expired';
  END IF;
  IF v_code.used_count >= v_code.max_redemptions THEN
    RAISE EXCEPTION 'promo_code_fully_redeemed';
  END IF;

  -- Solo grupos nuevos: ninguna suscripción (de ningún tipo ni entorno) ni pago.
  IF EXISTS (SELECT 1 FROM public.group_subscriptions WHERE group_id = p_group_id)
     OR EXISTS (SELECT 1 FROM public.subscription_payments WHERE group_id = p_group_id) THEN
    RAISE EXCEPTION 'group_already_subscribed';
  END IF;

  v_valid_until := current_date + v_code.free_days;

  -- INSERT simple (sin upsert): nunca sobrescribe una fila existente. Si otra
  -- transacción insertó en paralelo, el índice único (group_id, environment)
  -- aborta esta transacción completa (el código no se consume).
  INSERT INTO public.group_subscriptions (
    group_id, plan_tier, status, valid_from, valid_until,
    environment, provider, period_months, amount_cents
  ) VALUES (
    p_group_id, v_code.plan_tier, 'active', current_date, v_valid_until,
    'live', 'courtesy', 1, 0
  );

  UPDATE public.promo_codes
     SET used_count = used_count + 1,
         used_by = v_uid,
         used_at = now()
   WHERE id = v_code.id;

  RETURN jsonb_build_object(
    'redeemed', true,
    'code', v_code.code,
    'plan_tier', v_code.plan_tier,
    'free_days', v_code.free_days,
    'valid_until', v_valid_until,
    'group_id', p_group_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_promo_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_promo_code(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.redeem_promo_code(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(text, uuid) TO authenticated;

COMMIT;

-- Verificación
SELECT code, plan_tier, free_days, max_redemptions, used_count, expires_at, is_active
  FROM public.promo_codes WHERE code = 'F5-AMIGO30';
