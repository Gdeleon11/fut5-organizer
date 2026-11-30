-- =============================================================================
-- OPS — Eliminación de 5 grupos abandonados (Production). PREPARADO, NO EJECUTADO.
-- Ejecutar SOLO con aprobación explícita del propietario y tras el respaldo
-- ../fut5-organizer-backups/prod-20261130-pre-cleanup (MANIFEST.json, sha256).
--
-- Guardas: aborta (ROLLBACK) si cualquiera de los 5 grupos tiene pagos,
-- checkouts, una suscripción que no sea cortesía, miembros/partidos/filas
-- nuevas respecto del respaldo, o si el total eliminado no es exactamente 13.
-- No toca perfiles, cuentas, Grupo Prueba ni Mi chamusca.
-- =============================================================================
BEGIN;

CREATE TEMP TABLE _del(id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO _del VALUES
  ('535067ee-ab1b-424c-8231-6d40dfba4b8e'), -- Tinco
  ('c1e23d1d-4346-4b89-acdc-f43018bfa2a2'), -- Chamusca tinco
  ('708fafdd-1a27-4e79-b14c-2b231e3a3384'), -- Chamusca Tinco (708f)
  ('a099e8b6-a470-4e9a-b0cf-76884b40dd74'), -- Chamusca Tinco (a099)
  ('5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3'); -- Chamusca domingo

DO $$
DECLARE n_groups int; n_members int; n_subs int; n_matches int; n_other bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM _del WHERE id IN ('00e93596-77dd-49fc-9282-5f1c1d052cfe', 'ff77c66a-24d8-48a1-82f4-d1474867345e')) THEN
    RAISE EXCEPTION 'ABORT: protected group in delete list';
  END IF;
  IF EXISTS (SELECT 1 FROM public.subscription_payments WHERE group_id IN (SELECT id FROM _del))
     OR EXISTS (SELECT 1 FROM public.subscription_checkouts WHERE group_id IN (SELECT id FROM _del))
     OR EXISTS (SELECT 1 FROM public.group_subscriptions WHERE group_id IN (SELECT id FROM _del) AND provider <> 'courtesy') THEN
    RAISE EXCEPTION 'ABORT: financial history found';
  END IF;
  SELECT count(*) INTO n_groups FROM public.groups WHERE id IN (SELECT id FROM _del);
  SELECT count(*) INTO n_members FROM public.group_members WHERE group_id IN (SELECT id FROM _del);
  SELECT count(*) INTO n_subs FROM public.group_subscriptions WHERE group_id IN (SELECT id FROM _del);
  SELECT count(*) INTO n_matches FROM public.matches WHERE group_id IN (SELECT id FROM _del);
  SELECT (SELECT count(*) FROM public.attendances WHERE match_id IN (SELECT id FROM public.matches WHERE group_id IN (SELECT id FROM _del)))
       + (SELECT count(*) FROM public.match_player_stats WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.fines WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.court_reservations WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.guest_players WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.settings WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.recurring_matches WHERE group_id IN (SELECT id FROM _del))
       + (SELECT count(*) FROM public.radar_listings WHERE group_id IN (SELECT id FROM _del))
    INTO n_other;
  -- Respaldo 2026-11-30: 5 grupos, 1 membresía, 5 cortesías, 2 partidos, 0 otras filas.
  IF (n_groups, n_members, n_subs, n_matches, n_other) <> (5, 1, 5, 2, 0) THEN
    RAISE EXCEPTION 'ABORT: data changed since backup (groups %, members %, subs %, matches %, other %)',
      n_groups, n_members, n_subs, n_matches, n_other;
  END IF;
END $$;

DELETE FROM public.groups WHERE id IN (SELECT id FROM _del);

-- Verificación: protegidos intactos, ningún perfil eliminado.
SELECT id, name FROM public.groups
 WHERE id IN ('00e93596-77dd-49fc-9282-5f1c1d052cfe', 'ff77c66a-24d8-48a1-82f4-d1474867345e');

COMMIT;
