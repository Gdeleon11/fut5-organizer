-- =============================================================================
-- OPS — 30 días de cortesía BASIC para los 7 grupos históricos de Production.
-- PREPARADO, NO EJECUTADO. Ejecutar solo con autorización del propietario.
--
-- * Un plan nunca bloquea un grupo: esto solo marca el estado BASIC 30 días.
-- * Idempotente: no toca grupos que ya tengan fila LIVE (p. ej. el grupo piloto
--   con su pago real). Sin pagos ficticios: no inserta en subscription_payments.
-- * Un pago real posterior respeta la cortesía (apply_verified_payment nunca
--   acorta la vigencia). Rollback al final.
-- =============================================================================
BEGIN;
INSERT INTO public.group_subscriptions (group_id, plan_tier, status, valid_from, valid_until, environment, provider)
SELECT g.id, 'basic', 'active', current_date, current_date + 30, 'live', 'courtesy'
  FROM public.groups g
 WHERE g.id IN (
   'ff77c66a-24d8-48a1-82f4-d1474867345e', -- Mi chamusca
   '535067ee-ab1b-424c-8231-6d40dfba4b8e', -- Tinco
   'c1e23d1d-4346-4b89-acdc-f43018bfa2a2', -- Chamusca tinco
   'a099e8b6-a470-4e9a-b0cf-76884b40dd74', -- Chamusca Tinco
   '5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3', -- Chamusca domingo
   '708fafdd-1a27-4e79-b14c-2b231e3a3384', -- Chamusca Tinco (2)
   '00e93596-77dd-49fc-9282-5f1c1d052cfe'  -- Grupo Prueba (piloto: se omite si ya pagó)
 )
ON CONFLICT (group_id, environment) DO NOTHING;
SELECT g.name, s.plan_tier, s.status, s.valid_until, s.provider
  FROM public.group_subscriptions s JOIN public.groups g ON g.id = s.group_id
 WHERE s.environment = 'live' ORDER BY g.name;
COMMIT;

-- Rollback de la cortesía (no afecta suscripciones pagadas):
-- DELETE FROM public.group_subscriptions WHERE provider = 'courtesy' AND environment = 'live';
