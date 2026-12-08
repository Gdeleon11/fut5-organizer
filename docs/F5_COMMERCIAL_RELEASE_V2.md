# F5 Manager — Commercial Release V2 (candidato único)

Fecha: 2026-12-08 · Rama `feat/onboarding-ux-conversion` · Candidato `c3270ee`
Production actual: `94ed132` · deployment `dpl_FSxuzD7bRVu87JhxBMPLyX8t96Rb` (rollback)

## Contenido del candidato

| Entrega | Commits | Estado en Production |
|---|---|---|
| Google Growth V1 | `286fb6e` … `94ed132` | Ya publicado |
| International Revenue V1 (BASIC USD, El Salvador) | `750ed80`, `fb454d1`, `4f43051` | Pendiente |
| Corrección de rutas HTTP (rewrites con `cleanUrls`) | `bfebc10` | Pendiente |
| Onboarding UX & Conversion | `4e3ea85` | Pendiente |
| Mensaje correcto del límite de correos de Supabase | `c3270ee` | Pendiente |
| F5-AMIGO30 | migración `20261201000001` | Ya publicado: activo, 0/1 canjes |
| Medición comercial (GA4 server-side, UTMs 30 días, `user_intent`) | incluido arriba | Parcial |

`master` (`94ed132`) es ancestro directo del candidato: la reconciliación es un fast-forward, sin conflictos.

## Bloqueo de registro: "demasiados intentos"

- **Causa:** Staging (`ylynjvssjlmhzgmhkrsd`) envía los correos de Auth con el servicio integrado de Supabase.
  - Tiene un cupo de unos 2 correos por hora para todo el proyecto.
  - Solo entrega a direcciones del equipo de la organización de Supabase.
- **Lo que pasó:** el registro del 08/12 a las 15:40 UTC se creó y la confirmación se envió, pero sigue sin confirmar.
  - Los reintentos chocaron con el cupo: `email rate limit exceeded`.
  - La app mostraba ese error como «Hiciste muchos intentos seguidos», lo que empujaba a reintentar.
- **No es** un rate limiting propio ni un bloqueo de seguridad de la app.
- **Corrección en el código (`c3270ee`):** el mensaje ahora dice la causa real y pide revisar el correo y spam en lugar de reintentar. No se desactivó ninguna protección.
- **Corrección de configuración (la decides tú):** configurar SMTP propio en Supabase Auth (Dashboard → Authentication → Emails → SMTP). Hay que hacerlo en Staging y **confirmar que Production ya lo tiene**; sin SMTP propio, los organizadores reales no reciben la confirmación. No pude leer la configuración de Auth de Production.

## security-and-regression (fallo previo)

- **Qué falla:** solo `enforces role visibility … in demo simulator`.
  - Falla en un selector de navegación (`Más` / `Torneos`) del simulador de roles demo.
  - También fallaba en la base, sin los cambios de este release.
- **Por qué no afecta permisos reales:**
  - El simulador (`DevRoleBanner`, «Simular Rol») existe solo con `import.meta.env.DEV` y no está en el bundle de Production.
  - Los permisos reales los aplica RLS en Supabase.
  - La regla «un jugador no ve *Nuevo campeonato*» la cubren `tournaments-admin.test.jsx` (unitaria) y `e2e/tournaments-admin.spec.js` (Supabase simulado), y ambas pasan.

## Regresiones del candidato

- Unitarias: **363/363**. Son las 360 aprobadas más 3 nuevas sobre mensajes de límite.
- Playwright (escritorio y móvil): **154 pasan**, 1 omitida y 1 fallo previo del simulador demo.
- Build OK. En el Preview, `/sv`, `/login?modo=registro` y `/guest/:t` responden 200 y una ruta inexistente responde 404.

## Publicación (solo con aprobación final)

1. **Respaldo.** Descargar el backup diario de Production desde Dashboard → Database → Backups, o hacer un dump del esquema y los datos:
   `supabase db dump --linked --workdir <dir enlazado a iijrkeshjpjmxdsclnmo> -f backup_schema.sql` y `… --data-only -f backup_data.sql`.
2. **Migración USD:** aplicar `supabase/migrations/20261207000000_international_revenue_usd.sql` en Production. Es la única pendiente según `migration list`.
3. **Tasa Banguat vigente:** antes de aplicarla, actualizar la fecha y la tasa del día en `supabase/fx/banguat_usd_2026-12-08.sql` con `TipoCambioDia` (el 08/12/2026 era 7.6518) y aplicar el archivo.
4. **Reconciliar master:** `git checkout master && git merge --ff-only feat/onboarding-ux-conversion && git push origin master`.
5. **Desplegar:** `vercel deploy --prod` desde un checkout limpio de `master`.
6. **Verificar después:**
   - `/`, `/sv`, `/gt` y `/login` responden 200; `/login` con `noindex`.
   - `/guest/x` responde 200; una ruta inexistente, 404.
   - El webhook LIVE de Recurrente responde 200.
   - Un checkout GTQ existente sigue funcionando.
   - Sin cobros LIVE.

## Rollback

- **App:** `vercel rollback dpl_FSxuzD7bRVu87JhxBMPLyX8t96Rb`, o promover ese deployment desde el dashboard.
- **Base de datos:** no hace falta revertir. La migración USD es aditiva: columnas con default `GTQ`, una tabla y vistas nuevas, y las mismas firmas de `apply_verified_payment` y `group_plan`. El código anterior funciona con ella aplicada. Si hubiera que deshacerla, se restaura el respaldo del paso 1.
