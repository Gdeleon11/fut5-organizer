# TAREA 1 — Limpieza de grupos abandonados (Preparación, sin ejecutar en Production)

> **Estado:** LISTO PARA REVISIÓN DEL PROPIETARIO. No se ha ejecutado ninguna eliminación en Production.
> La ejecución definitiva en Production requiere: (a) acceso a la BD de Production, (b) aprobación explícita del propietario, y (c) respaldo previo.

## 0. Rama y commit base
- Rama: `feat/f5-promotional-codes-v1` (creada desde `origin/master` = `e491509`, commit aprobado en Production).
- Commit base verificado: `e4915098e647153593a473a12cf517d4a26ecd11` (es ancestro directo de HEAD `d17075ac`).
- Cambios locales sin commitear: ninguno relevante (solo artefactos de prueba sin trackear: `frontend/test-results/`, `frontend/playwright-report/`, etc., preservados).

## 1. UUIDs exactos (identificados)

Los UUIDs se extrajeron del archivo de ops ya preparado para este propósito
(`supabase/ops/courtesy_30d_historical_groups.sql`), cuyos nombres coinciden 1:1
con los grupos de la tarea (incluidos los sufijos `708f` y `a099` en los UUID).

| # | Grupo (tal cual solicita la tarea) | UUID | Acción |
|---|---|---|---|
| 1 | Tinco | `535067ee-ab1b-424c-8231-6d40dfba4b8e` | **Eliminar** |
| 2 | Chamusca tinco | `c1e23d1d-4346-4b89-acdc-f43018bfa2a2` | **Eliminar** |
| 3 | Chamusca Tinco (708f) | `708fafdd-1a27-4e79-b14c-2b231e3a3384` | **Eliminar** |
| 4 | Chamusca Tinco (a099) | `a099e8b6-a470-4e9a-b0cf-76884b40dd74` | **Eliminar** |
| 5 | Chamusca domingo | `5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3` | **Eliminar** |
| 6 | Grupo Prueba | `00e93596-77dd-49fc-9282-5f1c1d052cfe` | **Archivar (conservar)** |
| 7 | Mi chamusca | `ff77c66a-24d8-48a1-82f4-d1474867345e` | **Conservar intacto** (no tocar) |

Nota: el archivo de ops etiqueta a `708fafdd…` como "Chamusca Tinco (2)" y a
`a099e8b6…` como "Chamusca Tinco"; los sufijos `708f`/`a099` de los UUID
confirman el mapeo con los nombres de la tarea.

## 2. Reglas de conservación (PROHIBICIONES respetadas)

- **Mi chamusca (`ff77c66a…`)**: absolutamente todos sus datos conservados. No se modifica ni se toca.
- **Grupo Prueba (`00e93596…`)**: se ARCHIVA (no se elimina). Se conserva su historial financiero y el pago real registrado en Recurrente (`subscription_payments` y `group_subscriptions` se dejan intactos).
- No se eliminan perfiles (`profiles`), cuentas de usuarios (`auth.users`) ni jugadores compartidos (`guest_players` de otros grupos).
- No se tocan: recurrencias, posiciones, alineaciones, estadísticas, campeonatos, motor de pagos Recurrente, ni tarifario vigente.

## 3. Dependencias que se verían afectadas al eliminar (ON DELETE CASCADE)

La tabla `public.groups` es referenciada con `ON DELETE CASCADE` desde, al menos:
`group_members`, `matches`, `recurring_matches`, `subscription_payments`,
`group_subscriptions`, `collections`, `fines`, `venues`, `court_reservations`,
`player_ratings`, `group_expenses`, `group_tags`, `settings`,
`match_player_stats`, `player_skills`, `tournament_teams`, `radar_listings`,
`radar_group_settings`.

Al eliminar los 5 grupos abandonados se borran en cascada sus filas en esas tablas.
**Antes de ejecutar en Production hay que confirmar** que ninguno de esos 5 grupos
tiene pagos reales en Recurrente o membresías con jugadores compartidos que deban
conservarse (si los hubiera, se revisa caso por caso). Grupo Prueba y Mi chamusca
quedan fuera de la eliminación, por lo que sus dependencias se preservan.

## 4. Respaldo recomendado (antes de cualquier eliminación en Production)

```bash
# Ejemplo: volcado de los grupos afectados y sus tablas dependientes
pg_dump $DATABASE_URL \
  --table=public.groups \
  --table=public.group_members \
  --table=public.matches \
  --table=public.recurring_matches \
  --table=public.subscription_payments \
  --table=public.group_subscriptions \
  --table=public.collections \
  --table=public.fines \
  --file=backup_grupos_antes_de_eliminar_$(date +%F).sql
```

## 5. SQL preparado para Production (NO ejecutar aún)

```sql
-- =============================================================================
-- TAREA 1 — Eliminación de 5 grupos abandonados (Production)
-- SOLO ejecutar tras: respaldo + verificación de dependencias + aprobación del propietario.
-- NO tocar: Grupo Prueba (00e93596…) ni Mi chamusca (ff77c66a…).
-- =============================================================================
BEGIN;

-- Opcional: marcar como archivado antes de borrar (auditoría)
-- INSERT INTO public.groups_audit_log (...) SELECT ... WHERE id IN (...);

DELETE FROM public.groups
WHERE id IN (
  '535067ee-ab1b-424c-8231-6d40dfba4b8e', -- Tinco
  'c1e23d1d-4346-4b89-acdc-f43018bfa2a2', -- Chamusca tinco
  '708fafdd-1a27-4e79-b14c-2b231e3a3384', -- Chamusca Tinco (708f)
  'a099e8b6-a470-4e9a-b0cf-76884b40dd74', -- Chamusca Tinco (a099)
  '5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3'  -- Chamusca domingo
);

-- Verificación: los grupos conservados deben seguir existiendo
SELECT id, name FROM public.groups
WHERE id IN (
  '00e93596-77dd-49fc-9282-5f1c1d052cfe', -- Grupo Prueba (archivado)
  'ff77c66a-24d8-48a1-82f4-d1474867345e'  -- Mi chamusca (conservado)
);

COMMIT;
```

## 6. ¿Por qué no se ejecutó en Production?

- No hay credenciales de la BD de Production disponibles en este entorno (solo una BD de desarrollo vacía).
- La instrucción es explícita: "No desplegar Production sin aprobación" y "Entregar el listado de registros afectados antes de ejecutar la eliminación definitiva en Production".
- Por tanto, este documento es el **listado de registros afectados entregado previo a la ejecución**. El propietario debe revisar UUIDs, dependencias y autorizar la ejecución.

## 7. GO/NO-GO para TAREA 1

- **Listado de registros afectados:** ENTREGADO (sección 1 y 4).
- **UUIDs exactos:** IDENTIFICADOS (sección 1).
- **Backup, dependencias y SQL preparado:** DOCUMENTADO (secciones 3, 4, 5).
- **Ejecución en Production:** PENDIENTE DE APROBACIÓN Y ACCESO A BD.
