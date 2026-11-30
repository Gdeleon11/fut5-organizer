-- =============================================================================
-- Migration: Revenue V1 — Códigos promocionales para nuevos grupos
--
-- Safe & idempotent for Staging. NOT to be applied to Production until GO.
--
-- Tables:
--   public.promo_codes — Códigos de invitación para crear grupos con prueba gratuita
--
-- RLS:
--   - promo_codes: sin lectura directa (validación y canje vía RPC);
--     solo comercial_operators pueden gestionar (insertar/actualizar/desactivar).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. promo_codes — Códigos de invitación para grupos nuevos
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) BETWEEN 3 AND 50 AND code ~ '^[A-Z0-9-]+$'),
  plan_tier text NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'plus')),
  free_days integer NOT NULL DEFAULT 30 CHECK (free_days > 0),
  max_redemptions integer NOT NULL DEFAULT 1 CHECK (max_redemptions > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at date NOT NULL,
  campaign_id text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  used_by uuid REFERENCES auth.users(id),
  used_at timestamptz
);

CREATE INDEX IF NOT EXISTS promo_codes_code_idx ON public.promo_codes (code);
CREATE INDEX IF NOT EXISTS promo_codes_is_active_idx ON public.promo_codes (is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS promo_codes_expires_at_idx ON public.promo_codes (expires_at);

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

-- Sin lectura directa para usuarios: la validación pasa por la RPC
-- validate_promo_code (no permite listar ni enumerar códigos) y el canje por
-- redeem_promo_code (migración 20261201000001).
DROP POLICY IF EXISTS "promo_codes_select_active_public" ON public.promo_codes;

-- Solo comercial_operators pueden gestionar códigos
DROP POLICY IF EXISTS "promo_codes_manage_commercial_operator" ON public.promo_codes;
CREATE POLICY "promo_codes_manage_commercial_operator"
  ON public.promo_codes
  FOR ALL
  TO authenticated
  USING (public.is_commercial_operator())
  WITH CHECK (public.is_commercial_operator());

REVOKE ALL ON public.promo_codes FROM anon;

COMMIT;

-- Verificación
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name = 'promo_codes'
ORDER BY table_name;
