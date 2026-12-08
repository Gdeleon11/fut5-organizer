# F5 Manager — International Revenue V1 (BASIC en USD, El Salvador)

**Fecha:** 2026-12-07 · **Rama:** `feat/f5-international-revenue-v1` · **Base:** `94ed132` / `f0328e2`
**Production (sin cambios, rollback intacto):** `dpl_FSxuzD7bRVu87JhxBMPLyX8t96Rb`
**Preview:** `fut5-organizer-i9x817vil-guillermo-de-leons-projects.vercel.app` (alias Sandbox `fut5-revenue-sandbox.vercel.app`) → Supabase Staging `ylynjvssjlmhzgmhkrsd`, Recurrente Sandbox.

## 1. Catálogos (servidor = única fuente de verdad)

| Período | GTQ (Guatemala, sin cambios) | USD (internacional) |
|---|---|---|
| Mensual | Q10 | $1.50 |
| Trimestral | Q30 | $4.50 |
| Semestral | Q55 | $8 |
| Anual | Q100 | $15 |

Jugadores gratis. PLUS sin precio USD y deshabilitado en LIVE (`PLUS_LIVE_ENABLED = false`); en la UI aparece como **"No disponible"**, sin precio.
Mercado: el organizador elige país (Guatemala · GTQ / El Salvador · USD / Otro país · USD) y marca una confirmación explícita antes de que se habiliten los botones de pago. El país solo se precarga desde una visita a `/sv` o `/gt` o desde el selector manual de la landing, **nunca desde la IP**. El servidor rechaza combinaciones país/moneda inconsistentes (`market_currency_mismatch`). Las solicitudes antiguas sin país siguen siendo GTQ. USD solo con tarjeta.
Las suscripciones existentes conservan su moneda, su precio y sus condiciones: con tiempo pagado vigente no se puede contratar en otra moneda (`currency_locked`), y el cambio de período usa la moneda de la suscripción.

## 2. Recurrente — verificación

| Punto | Resultado | Fuente |
|---|---|---|
| USD en checkout | ✅ `currency: GTQ \| USD` por ítem | docs.recurrente.com, create-checkout |
| USD recurrente 1/3/6/12 meses | ✅ Sandbox aceptó los 4 (`charge_type: recurring`, `billing_interval_count` 1/3/6/12) | Sandbox API |
| Mínimos | $1 / Q5 por checkout: todos los precios lo superan | docs |
| Moneda e importe verificados por servidor | ✅ webhook: intent + checkout + checkout local deben coincidir en moneda e importe | tests + Sandbox |
| Activación | ✅ 3/3 checkouts USD pagados → `payment_applied` → grupo activo en USD | Sandbox → Preview → Staging |
| Renovación | ✅ Test Clocks: Mensual, Semestral y Anual renovaron en USD (`is_renewal=true`, vigencia extendida) | Sandbox |
| Cancelación | ✅ `cancel_at_period_end` → webhook `subscription.update` → sincronizado; sigue activo hasta el fin del período | Sandbox |
| Webhooks e idempotencia | ✅ firma Svix, deduplicación por svix-id y por `provider_payment_id`; 9/9 eventos procesados sin errores ni duplicados | Staging |
| Promoción gratuita → pagada | ✅ grupo con cortesía BASIC (como F5-AMIGO30) contrató Anual USD; el período pagado reemplazó la cortesía | Sandbox |
| Liquidación | ✅ balance USD separado del GTQ (Sandbox: USD 4,900 = 6 cobros) | Sandbox `balances` |
| Comisiones | Tarifa publicada: **4.5% + $0.25** (USD) y 4.5% + Q2 (GTQ). Sandbox reporta fee 0, así que no se pudo verificar | ayuda.recurrente.com |

**Impacto de la comisión en USD (tarifa publicada):** Mensual $1.50 → ≈ $0.32 (21%); Trimestral $4.50 → ≈ $0.45 (10%); Semestral $8 → ≈ $0.61 (8%); Anual $15 → ≈ $0.93 (6%).
**Pendiente con Recurrente (cuenta comercial LIVE):** si el balance USD se retira en USD o se convierte a GTQ, el tipo de cambio aplicado y si hace falta una cuenta bancaria en USD. La documentación no lo aclara. Hay que confirmarlo antes del primer cobro LIVE en USD.

## 3. Contabilidad y medición

- `revenue_ledger` y `revenue_mrr` se preservan: mismas columnas en el mismo orden, más `currency` al final. `revenue_mrr` agrupa por `(environment, currency)`, así que GTQ y USD nunca se suman.
- `fx_rates` (tasa GTQ por USD, fecha y fuente) + vista `revenue_consolidated_gtq`: total mensual en GTQ equivalente con la tasa empleada (`fx_gtq_per_unit`, `fx_effective_date`, `fx_source`). Si falta una tasa, `missing_fx_rate = true`. Las tasas solo sirven para reportes, nunca para cobrar.
- En Staging se usó una tasa referencial QA de 7.70 (no oficial). **En Production el operador carga la tasa oficial** (p. ej. Banguat del día de cierre).
- GA4 `purchase` (servidor): moneda e importe reales del checkout (`USD 4.5`, no convertidos). Solo LIVE y pagos nuevos; excluye duplicados, Sandbox, el Grupo Prueba y montos 0 (promociones). `begin_checkout` (cliente) también usa la moneda real.

## 4. Correcciones comerciales

- `/login`: en Production devuelve **404**, porque el rewrite a `/index.html` no aplica con `cleanUrls`. Ahora se prerenderiza `dist/login/index.html`: **HTTP 200 + `noindex, nofollow`**, fuera del sitemap. Verificado en Preview.
  ⚠️ El mismo problema afecta a las otras rutas de la app (`/partidos`, `/grupos`, …), que en Production devuelven 404 pero cargan la SPA. Queda fuera del alcance de este cambio.
- Registro desde `/gt` y `/sv`: el CTA guarda el país de la visita y precarga el selector de facturación (con confirmación obligatoria). Cubierto por pruebas unitarias. **El flujo de UI de punta a punta en Preview no quedó registrado** (ver §5).
- UTMs: además de `sessionStorage`, ahora se guardan 30 días en `localStorage`, así que sobreviven a la confirmación de correo u OAuth en otra pestaña y llegan a la metadata del checkout. Respeta el consentimiento analítico.
- Los cuatro precios BASIC (GTQ y USD) se comprueban en las pruebas de servidor, de panel y de landing.
- F5-AMIGO30: el código no se tocó y la migración no modifica `promo_codes`. No se canjeó en ningún entorno. Sigue activo en Staging; Production no se consultó.

## 5. Pruebas

- Vitest: **354/354** (antes 327; +27 nuevas: catálogo USD, checkouts USD 1/3/6/12, mercado/moneda, `currency_locked`, solo tarjeta, cortesía→pago, webhook USD y cruces de moneda, cambio de período en USD, GA4 USD, UTMs entre pestañas, landing `/sv` y `/gt`, PLUS no disponible).
- Build OK (24 páginas SEO, 404 real, `/login` noindex).
- Smoke en Preview: `/login` 200 noindex, `/gt` y `/sv` 200 index, ruta desconocida 404, checkout sin sesión 401, webhook falsificado 401.
- Sandbox real: 3 pagos con tarjeta de prueba (Mensual, Semestral, Anual con cortesía) + 3 renovaciones por Test Clock + 1 cancelación. Todo verificado en Staging.
- **No verificado:** el flujo completo por UI (registro desde `/sv` → grupo → Trimestral $4.50). Se intentó desde el navegador Comet, pero no llegó a Preview/Staging: no hubo usuario, grupo ni checkout nuevo.

## 6. Production (no desplegado)

Orden propuesto, con aprobación:
1. Push de la rama y aplicar `20261207000000_international_revenue_usd.sql` en Production (aditiva e idempotente; probada dos veces en Staging).
2. `scripts/release/deploy-production.sh <sha>`.
3. Cargar la tasa oficial en `fx_rates`.

Rollback: promover `dpl_FSxuzD7bRVu87JhxBMPLyX8t96Rb`. La migración es compatible con el código anterior: columnas nuevas con valores por defecto y vistas con columnas agregadas al final.

## GO / NO-GO

**NO-GO para Production hoy**, por:
1. Falta el E2E por UI en Preview (registro desde `/sv` → pago $4.50).
2. Falta confirmar con Recurrente la liquidación USD en la cuenta LIVE (retiro en USD o conversión, y tipo de cambio).

**GO técnico del motor USD:** catálogo, verificación de servidor, activación, renovación, cancelación, idempotencia, contabilidad separada y GA4 quedaron verificados en Sandbox. Cuando se cierren los dos puntos, el cambio está listo para desplegar con aprobación.

---

## Cierre final — 2026-12-08

| Punto | Resultado |
|---|---|
| Recurrente LIVE (solo lectura) | `whoami` → cuenta live `ac_kc8x2iqr`. `balances list` → saldos GTQ y **USD** habilitados (ambos en 0). `bank-accounts list` → cuenta Promerica **USD** activa y preferida + cuenta Promerica GTQ. Los USD se retiran en USD sin conversión (retiro estándar gratuito según la ayuda de Recurrente; conversión USD→GTQ solo si se pide, 3 % a tasa Banguat). Sin transferencias ni cobros. |
| Tasa oficial | Banguat `TipoCambioDia` 08/12/2026: **7.6518 GTQ/USD**. Script idempotente `supabase/fx/banguat_usd_2026-12-08.sql`, aplicado en Staging; en Production se aplica después de la migración. |
| Rutas | Bug encontrado en Production: con `cleanUrls`, los rewrites a `/index.html` no resolvían y **todas las rutas de la app daban HTTP 404**, incluidas las invitaciones `/guest/:token`, `/reserve/:token` y `/proof/:token`. Corregido en `bfebc10` (destino `/`). Preview `fut5-organizer-kimzthavi…`: `/`, `/login`, `/partidos`, `/partidos/:id`, `/grupos`, `/guest/:t`, `/reserve/:t`, `/proof/:t`, `/perfil`, `/admin`, `/sv`, `/gt` y `/blog` → 200; ruta inexistente → 404 (se conserva el 404 real de Growth V1). |
| F5-AMIGO30 en Production | `is_active=true`, `used_count=0/1`, vence 2027-12-31, BASIC 30 días (consulta de solo lectura). |
| Flujo trimestral por la UI | **Pendiente.** No hay usuario, grupo ni checkout nuevo en Staging. El Preview está protegido por Vercel SSO (302 a vercel.com/sso-api), así que el navegador usado debe tener la sesión de Vercel iniciada. |
| Tests | 354/354. |
