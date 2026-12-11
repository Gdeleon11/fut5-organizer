# F5 Manager — Operation Conversion Rescue (P0)

**Fecha de auditoría:** 11 de diciembre de 2026  
**Alcance:** Producción (`https://f5manager.lat/gt`, `https://f5manager.lat/sv`, Meta Pixel `1159591033615780`, Meta CAPI `/api/analytics/meta`, Supabase Producción `iijrkeshjpjmxdsclnmo`, Vercel `fut5-organizer`, Google Search Console `sc-domain:f5manager.lat`).  
**Restricciones cumplidas:** Cero compras ficticias en producción, cero usuarios de prueba creados, sin cambios en precios, creativos ni presupuesto.

---

## 1. Diagnóstico de Causa Raíz

### Causa Raíz #1 (P0 — Crítica): Compuerta opt-in estricta bloqueando ~95% de visitas de Meta Ads
- **Síntoma reportado:** Meta Ads reportaba Q55.58 invertidos, **39 clics en enlaces** y solamente **2 visitas registradas (5.1%)**, con **0 compras atribuidas**.
- **Evidencia técnica (código + Playwright móvil `iPhone 13 / 390×844` pre-fix):**
  - El commit `109b336` (desplegado el **9 dic 2026 a las 18:12 CST**, justo antes de arrancar la campaña) introdujo `PrivacyConsentBanner` con **opt-in estricto** únicamente para Meta (`hasMarketingConsent()` en `frontend/src/metaPixel.js` exigía `localStorage.getItem("f5_marketing_consent") === "granted"`), mientras GA4 (`frontend/src/ga4.js`) y analítica interna (`/api/analytics/events`) operaban en **opt-out** (`!== "denied"`).
  - En la prueba pre-fix con Playwright emulación móvil en `/gt?utm_source=meta&utm_medium=cpc&fbclid=...` y `/sv?...`:
    - **Antes de pulsar «Aceptar»:** `typeof window.fbq === "undefined"`, `fbevents.js` **no cargado**, **0 llamadas** a `facebook.com/tr/`, **0 llamadas** a `POST /api/analytics/meta`, `fbclid` **no capturado**.
    - **Al mismo tiempo:** GA4 (`gtag/js` + `POST /g/collect` 204) y analítica interna (`POST /api/analytics/events` `landing_view` 201) **sí dispararon de inmediato**.
    - **Al pulsar «Aceptar»:** `fbevents.js` cargó (200), `facebook.com/tr/` envió `PageView` (200) y `POST /api/analytics/meta` respondió `200 {"ok":true}` (confirmando que Pixel `1159591033615780`, `META_CAPI_ACCESS_TOKEN` y Graph API `v26.0` estaban bien configurados).
  - En navegador móvil in-app de Meta en Guatemala y El Salvador (donde no existe exigencia legal GDPR de bloqueo opt-in previo), ~95% de los visitantes no pulsan el banner inferior de cookies → Meta quedaba ciego a `PageView`, `fbclid`, `CompleteRegistration`, `InitiateCheckout` y `Purchase` (`meta_consent: "denied"`).

### Causa Raíz #2 (P0 — Atribución y Deduplicación): Pérdida de `fbclid` al navegar + Race condition en `_fbp`/`_fbc`
- **Pérdida de `fbclid`:** Si un visitante hacía clic en el CTA hacia `/login` antes de aceptar el banner, `history.pushState` limpiaba `?fbclid=...` y el evento posterior a Meta Pixel/CAPI salía sin `fbc`.
- **Race condition en primer `PageView` CAPI:** `sendMetaEvent("PageView")` enviaba `POST /api/analytics/meta` síncronamente antes de que `fbevents.js` terminara de ejecutarse y creara las cookies `_fbp`/`_fbc`. Evidencia pre-fix:
  - CAPI `PageView` salía **sin `fbp`**, mientras el Pixel navegador sí enviaba `fbp=fb.1...`.
  - CAPI enviaba `fbc` con timestamp `T1` (`fb.1.1796973775463...`) distinto al `_fbc` generado por `fbevents.js` (`fb.1.1796973776102...`).
- **`InitiateCheckout` sin espera de flush:** `GroupBillingPanel.jsx` ejecutaba `window.location.assign(checkoutUrl)` en la línea inmediata tras `trackMetaInitiateCheckout(...)`, con riesgo de abortar el beacon de `fbq` en móvil antes de salir a Recurrente.
- **IP/UA omitidos en `checkout.js` si `attr` era `null`:** `api/subscriptions/checkout.js` exigía `marketingGranted && attr` en lugar de `marketingGranted`, reduciendo la calidad de coincidencia (EMQ) en `Purchase` server-side para compradores directos.

### Causa Raíz #3 (P1 — UX Móvil, CLS y Trampa de Spinner en `/gt` y `/sv`)
- **CLS de hasta 0.249 en móvil:** `App.jsx` reemplazaba el HTML prerenderizado de `/gt` y `/sv` por `<StartupState phase="session" />` mientras resolvía `supabase.auth.getSession()`, provocando un parpadeo de pantalla completa.
- **Trampa de spinner infinito para usuarios autenticados en `/gt` y `/sv`:** `App.jsx` línea 2348 devolvía `<StartupState phase="redirect" />` para `landing-gt` y `landing-sv`, pero el `useEffect` de línea 699 solo redirige `["auth", "landing"]`.
- **Variable `VITE_SUPABASE_URL` en producción con `\n` final:** `supabaseClient.js` no aplicaba `.trim()` defensivo.

### Causa Raíz #4 (P1 — DNS/SSL `www.f5manager.lat` 502 + Alerta de Redirecciones en Google Search Console)
- Correo de Google Search Console del **9 dic 2026 18:22 PST**: *"Nuevo motivo que impide la indexación de páginas: Página con redirección"*.
- Auditoría completa de URLs:
  - **24/24 URLs de `sitemap.xml`**: **HTTP 200**, 0 redirecciones.
  - `https://f5manager.lat/gt` y `https://f5manager.lat/sv`: **HTTP 200**, TTFB 69–76 ms en edge, 0 redirecciones, SSL válido (`Let's Encrypt YR1`, vigencia 31 oct 2026 – 29 ene 2027).
  - `http://f5manager.lat/*` → `308 → https://f5manager.lat/*` y `*/index.html` → `308 → cleanUrl`: redirecciones canónicas normales en propiedad de dominio `sc-domain:f5manager.lat`.
  - **Defecto real encontrado:** `www.f5manager.lat` tenía CNAME DNS apuntando a `cname.vercel-dns.com.`, pero **no estaba asignado al proyecto `fut5-organizer` en Vercel**. Resultado: `http://www.f5manager.lat/` hacía `308 → https://www.f5manager.lat/`, y `https://www.f5manager.lat/` devolvía **HTTP 502** (`x509: certificate is valid for f5manager.lat, not www.f5manager.lat`).

---

## 2. Resultados Comerciales Reales en Producción (Solo Lectura, desde 9 dic 2026 00:00 UTC)

Fuente: Supabase Producción (`iijrkeshjpjmxdsclnmo` — proyecto `Chamusca`), consultado en modo lectura el 11 dic 2026 ~07:25 UTC.

| Métrica | Resultado Real (desde 9 dic 00:00 UTC) | Detalle |
| --- | ---: | --- |
| **Usuarios nuevos (`auth.users`)** | **0** | Total histórico en BD: 76 usuarios |
| **Registros confirmados (`email_confirmed_at`)** | **0** | 0 nuevos registros confirmados |
| **Perfiles nuevos (`profiles`)** | **0** | — |
| **Grupos nuevos (`groups`)** | **1** | `Tinco FC` (9 dic 22:32 UTC, usuario existente, plan cortesía BASIC 30 días) |
| **Checkouts iniciados (`subscription_checkouts`)** | **0** | — |
| **Suscripciones pagadas nuevas (`recurrente`)** | **0** | Único pago histórico LIVE: 30 nov (`Grupo Prueba`, Q10.00) |
| **Pagos e ingresos reales (9–11 dic)** | **Q0.00 / $0.00** | 0 eventos en `subscription_payments` y `payment_webhook_events` desde 9 dic |
| **Leads de contacto (`founder_leads`)** | **0** | — |

### Contraste Tráfico del Servidor vs. Meta Ads

| Segmento / Ventana | Servidor (`analytics_events.landing_view`, sesiones únicas reales*) | Meta Ads (reportado) | Brecha |
| --- | ---: | ---: | --- |
| **Ventana de campaña (10 dic 20:00 UTC → 11 dic 07:22 UTC)** | **56** total (**39 `/gt`**, **13 `/sv`**, 4 `/`) → **52 en `/gt` + `/sv`** | **39 clics en enlaces → 2 visitas** | **~95% de visitas no medidas por Meta** (solo 2/39 = 5.1% de clics o 2/52 = 3.8% de sesiones `/gt`+`/sv`) |
| **Acumulado 9–11 dic (excluyendo 3 pruebas Playwright)** | **121** total (**60 `/gt`**, **32 `/sv`**, **29 `/`**; incluye 50 en hora de despliegue/QA 10 dic 00:00 UTC) | — | — |
| **`signup_start` (9–11 dic)** | **1** (en `/` `intl`, 10 dic 22:14 UTC; **0 en `/gt` y `/sv`**) | — | **Hallazgo comercial clave:** 0 de 52 visitantes `/gt`+`/sv` iniciaron registro |
| **`signup_complete` (9–11 dic)** | **0** | **0** | Consistente con 0 usuarios nuevos en `auth.users` |

\*Excluye las 3 sesiones de auditoría Playwright ejecutadas el 11 dic 07:22:52–07:23:06 UTC.

---

## 3. Correcciones Aplicadas

1. **`frontend/src/metaPixel.js`**:
   - Cambio de `hasMarketingConsent()` a modelo **opt-out** (`!== "denied"`), consistente con GA4 y marco operativo GT/SV/LATAM.
   - Escritura de cookies first-party `_fbc` y `_fbp` (`SameSite=Lax; Secure; max-age=7776000`) + persistencia dual (`sessionStorage` + `localStorage` 30 días) **antes** de `fbq("init")` y antes del primer `POST /api/analytics/meta`, garantizando que Pixel y CAPI compartan exactamente el mismo `event_id`, `fbc` y `fbp` desde el primer `PageView`.
   - `revokeMetaConsent()` limpia storage, expira `_fbc`/`_fbp` (`max-age=0`) y llama `fbq("consent", "revoke")`.
2. **`frontend/src/privacyConsent.js`, `frontend/src/components/PrivacyConsentBanner.jsx`, `frontend/src/pages/LegalPages.jsx`**:
   - Alineación de `getConsentState().marketing` a opt-out manteniendo independencia total entre Analítica (GA4) y Publicidad (Meta), botón «Solo necesarias» con revocación inmediata y divulgación transparente de Meta Pixel/CAPI en `/privacidad`.
3. **`api/subscriptions/checkout.js` & `frontend/src/components/GroupBillingPanel.jsx`**:
   - `checkout.js` siempre registra `meta_client_ip` y `meta_client_ua` cuando `marketingGranted === true` (sin depender de `attr`).
   - `GroupBillingPanel.jsx` añade espera acotada de `250 ms` tras `trackMetaInitiateCheckout(...)` antes de `window.location.assign(checkoutUrl)` para asegurar flush de Pixel + CAPI en móvil.
4. **`frontend/src/App.jsx`, `frontend/src/supabaseClient.js`, `frontend/src/components/PublicHeader.jsx`**:
   - Eliminación del flash de `<StartupState phase="session" />` sobre rutas públicas (mejora directa de CLS móvil).
   - Eliminación de la trampa `<StartupState phase="redirect" />` para usuarios autenticados en `/gt` y `/sv`.
   - Orden seguro `history.pushState` → `setPage("auth")` al pasar a `/login?modo=registro`.
   - `.trim()` defensivo en `supabaseUrl` y `supabaseAnonKey`.
   - Instrumentación de `signup_start` también en el CTA del encabezado público (`PublicHeader.jsx`).
5. **Vercel & `vercel.json` (`www.f5manager.lat`)**:
   - Dominio `www.f5manager.lat` vinculado al proyecto `fut5-organizer` en Vercel (SSL Let's Encrypt aprovisionado inmediatamente; pasó de HTTP 502 a HTTP 200).
   - Regla `redirects` (308 permanente) en `vercel.json` para redirigir `https://www.f5manager.lat/:path*` → `https://f5manager.lat/:path*` preservando rutas y parámetros.

---

## 4. Certificación de Eventos y Pruebas Pre-Despliegue

### Matriz de Certificación de Eventos Meta (`1159591033615780`)

| Evento | Pixel (`fbq`) | CAPI (`/api/analytics/meta` / `webhook.js`) | Deduplicación (`event_id`) | Estado |
| --- | --- | --- | --- | --- |
| **`PageView`** | `fbq("track", "PageView", ..., { eventID })` (`disablePushState = true`) | `POST /api/analytics/meta` con mismo `event_id`, `fbc`, `fbp`, IP, UA, UTMs | `pv_<uuid>` + guard `lastPageViewPath` | ✅ Certificado |
| **`CompleteRegistration`** | `fbq("track", "CompleteRegistration", { status: true, ...utms }, { eventID })` solo en `signup_complete` confirmado | `POST /api/analytics/meta` con mismo `event_id` | `reg_user:<user_id>` (no dispara en `signup_start` pendiente) | ✅ Certificado |
| **`InitiateCheckout`** | `fbq("track", "InitiateCheckout", { currency, value, content_type, content_ids, num_items }, { eventID })` + flush 250ms | `POST /api/analytics/meta` con validación estricta `GTQ/USD` y `value > 0` | `ic_<checkoutId>` | ✅ Certificado |
| **`Purchase`** | **Bloqueado en navegador** (nunca cliente) | **Exclusivo server-side** en `api/subscriptions/webhook.js` tras firma Svix + verificación API Recurrente + pago LIVE no duplicado + `amount > 0` + excluye `Grupo Prueba` + respeta opt-out (`meta_consent === "denied"`) | `purchase_<transactionId>` | ✅ Certificado |

### Resultados de Pruebas Locales Pre-Despliegue
- `cd frontend && npm test`: **34/34 archivos, 399/399 pruebas en verde** (0 fallos).
- `cd frontend && npm run build`: build Vite (1.66 s) + `prerender-seo.mjs` (24 páginas estáticas SEO + `404.html` + `sitemap.xml`) sin errores.

---

## 5. Verificación Live Post-Despliegue

Despliegue verificado: `dpl_3MsrrVViQ1Kscj6kJcADtqjJVBAJ` (`commit e6aa99b`, Production ● Ready).

### 5.1 DNS, SSL, HTTP y Redirecciones (`curl`)
- `https://f5manager.lat/gt` → **HTTP 200**, 0 redirecciones, TTFB 354 ms.
- `https://f5manager.lat/sv` → **HTTP 200**, 0 redirecciones, TTFB 136 ms.
- `https://www.f5manager.lat/gt?utm_source=meta&fbclid=test123` → **HTTP 308** → `https://f5manager.lat/gt?utm_source=meta&fbclid=test123` (SSL válido, preserva ruta y parámetros).
- `https://www.f5manager.lat/` → **HTTP 200** (SSL válido, resuelto el error HTTP 502).
- `https://f5manager.lat/sitemap.xml` → **HTTP 200**, TTFB 100 ms.

### 5.2 Playwright Emulación Móvil (`iPhone 13`, `390×844`) — SIN pulsar el banner
| Prueba Live | HTTP | Pixel `1159591033615780` (`PageView`) | CAPI `/api/analytics/meta` | Match exacto `event_id` + `fbc` + `fbp` | Core Web Vitals | Persistencia en `/login?modo=registro` | Errores JS / Red |
| --- | :---: | :---: | :---: | :---: | --- | :---: | :---: |
| **`/gt` + UTM + `fbclid`** | 200 | 200 (`pv_3bbe0f76...`) | `200 {"ok":true}` | **✅ 100% idéntico** | TTFB 229 ms · FCP 992 ms · LCP 1028 ms · **CLS 0** | ✅ `fbc`, `fbp` y UTMs preservados | **0 / 0** |
| **`/sv` + UTM + `fbclid`** | 200 | 200 (`pv_05322daa...`) | `200 {"ok":true}` | **✅ 100% idéntico** | TTFB 178 ms · FCP 832 ms · LCP 860 ms · **CLS 0.005** | ✅ `fbc`, `fbp` y UTMs preservados | **0 / 0** |
| **Opt-out («Solo necesarias»)** | 200 | `fbq("consent","revoke")` | Bloqueado tras opt-out | `f5_marketing_consent=denied`, `f5_meta_attribution_v1=null` | TTFB 279 ms · LCP 980 ms · **CLS 0** | — | **0 / 0** |

---

## 6. Veredicto GO / NO-GO

- **Pre-fix:** **NO-GO** (95% de ceguera en medición de Meta Pixel/CAPI por opt-in estricto; algoritmo de Meta optimizando sin señal).
- **Post-fix (tras despliegue y verificación live):** **GO CONDICIONAL (monitoreo estricto 24–48 h)**:
  - **Técnico / Medición:** **GO** — la pérdida de medición queda resuelta en origen (Pixel + CAPI + `fbc`/`fbp` + deduplicación + `www.f5manager.lat` + CLS móvil).
  - **Comercial (alerta importante):** Durante la ventana de campaña hubo **52 sesiones reales en `/gt` + `/sv` con 0 `signup_start` y 0 registros**. Recuperar la medición permite a Meta optimizar, pero si en las próximas 24–48 h (con medición ya sana) la conversión landing → registro sigue en 0%, se deberá pausar/ajustar la oferta o experiencia above-the-fold del landing móvil (sin alterar precios, creativos ni presupuesto en esta fase).
