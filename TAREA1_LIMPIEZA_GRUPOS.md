# TAREA 1 — Limpieza de grupos abandonados (Production)

> **Estado: EJECUTADO** el 2026-11-30 con aprobación del propietario, tras respaldo verificado.
> Se eliminaron exactamente las 13 filas previstas (§3). Grupo Prueba y Mi chamusca quedaron intactos.
> Verificación posterior: 0 grupos eliminados restantes, 0 filas huérfanas, 72 perfiles, Mi chamusca
> igual al respaldo (65 miembros, 89 partidos, 42 multas, 674 estadísticas), Grupo Prueba con su pago.

## 1. Grupos

| Grupo | UUID | Propietario (`owner_id`) | Acción |
|---|---|---|---|
| Tinco | `535067ee-ab1b-424c-8231-6d40dfba4b8e` | `09008d8d…` | Eliminar |
| Chamusca tinco | `c1e23d1d-4346-4b89-acdc-f43018bfa2a2` | `09008d8d…` | Eliminar |
| Chamusca Tinco (708f) | `708fafdd-1a27-4e79-b14c-2b231e3a3384` | `09008d8d…` | Eliminar |
| Chamusca Tinco (a099) | `a099e8b6-a470-4e9a-b0cf-76884b40dd74` | `09008d8d…` | Eliminar |
| Chamusca domingo | `5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3` | `f47fbaee…` | Eliminar |
| Grupo Prueba | `00e93596-77dd-49fc-9282-5f1c1d052cfe` | `d8a7a2d8…` | Archivar (ver §5) |
| Mi chamusca | `ff77c66a-24d8-48a1-82f4-d1474867345e` | `d8a7a2d8…` | Conservar intacto |

Los 5 grupos a eliminar se crearon el 2026-06-19. Su última actividad de usuario es de junio/julio 2026
(2 partidos "upcoming" del 2026-06-25 y 2026-07-02, sin asistencias). La única escritura reciente es la
cortesía BASIC de $0 creada hoy a las 13:51 UTC por `supabase/ops/courtesy_30d_historical_groups.sql`
(apertura V1.1); no es actividad ni pago.

## 2. Respaldo verificable

`/Users/Macbook/Projects/fut5-organizer-backups/prod-20261130-pre-cleanup/` (fuera del repo, permisos 600)

- Generado con `supabase/ops/cleanup_groups_backup.cjs` (solo `GET` vía REST, service role).
- `delete__*.json`: todas las filas que el borrado eliminaría en cascada.
- `keep_Grupo_Prueba__*.json` (15 filas) y `keep_Mi_chamusca__*.json` (2.504 filas): copia completa de los grupos conservados.
- `MANIFEST.json`: filas y sha256 por archivo. Verificado: 36 archivos, 0 diferencias de checksum o conteo.

## 3. Conteo exacto de lo que se eliminaría (cascada completa, 40+ tablas revisadas)

| Tabla | Filas |
|---|---|
| groups | 5 |
| group_subscriptions (cortesía, $0, `provider='courtesy'`) | 5 |
| matches (708f, "upcoming", sin asistencias) | 2 |
| group_members (super_admin de 708f) | 1 |
| **Total** | **13** |

- `ON DELETE SET NULL` afectado: 0 filas.
- Pagos (`subscription_payments`), checkouts, ingresos, multas, gastos, cobros, estadísticas, asistencias: **0**.
- Jugadores compartidos: el único perfil miembro (`09008d8d…`) no pertenece a otro grupo; ninguna fila de otro grupo se toca.
- Perfiles y cuentas (`profiles`, `auth.users`): no se eliminan (la FK `groups.owner_id` apunta de grupos a perfiles).
- Métrica: `revenue_mrr.courtesy_groups` baja de 6 a 1; `paying_groups` y `mrr_cents` no cambian.

## 4. SQL de borrado (ejecutado el 2026-11-30; todas las guardas pasaron)

`supabase/ops/cleanup_5_abandoned_groups.sql` — una transacción con guardas que hacen ROLLBACK si:
un grupo protegido está en la lista; existe cualquier pago, checkout o suscripción no-cortesía; o los
conteos difieren del respaldo (5 grupos, 1 membresía, 5 cortesías, 2 partidos, 0 otras filas).
Probado en una BD local desechable: aborta ante un pago, aborta ante una asistencia nueva, y en el
estado exacto borra solo esas 13 filas (Grupo Prueba, su pago y Mi chamusca intactos).

## 5. Grupo Prueba — "archivar"

`groups` no tiene columna ni mecanismo de archivo, y agregarlo sería una funcionalidad nueva. Estado
actual: 10 membresías (1 activa: el propietario), BASIC pagado por Recurrente hasta 2026-12-29 con la
renovación cancelada, 1 pago real (Q10, fee Q2.45). Es además el grupo del pilot gate si
`BILLING_PILOT_GROUP_IDS` no está en `*`.

**Decisión del propietario: no tocarlo.** Se considera archivado sin modificar ningún dato; el plan
pagado vence solo el 2026-12-29 y el historial financiero queda intacto.
