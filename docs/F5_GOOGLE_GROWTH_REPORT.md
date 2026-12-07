# F5 Manager — Informe de Crecimiento Orgánico y Medición Digital (Google Growth & SEO)

- **Sitio web:** https://f5manager.lat
- **Repositorio:** `/Users/Macbook/Projects/fut5-organizer` (`Gdeleon11/fut5-organizer`)
- **Rama auditada:** `feat/f5-promotional-codes-v1` (HEAD `1beb6bd`) vs. Producción (`0f83737`, deployment `dpl_53ZHDJZX33P1HuGoK5BkjvVWgzNk`)
- **Fecha de auditoría:** 6 de diciembre de 2026
- **Dirección estratégica:** InnovAI / Coordinación: Alfred
- **Mercados iniciales:** Guatemala (GT) y El Salvador (SV) — expansión a Centroamérica y Latinoamérica
- **Objetivo comercial Mes 1:** Q2,000 cobrados (presupuesto Google Ads: Q0; jugadores gratis; organizadores por suscripción BASIC desde Q10/mes o Q100/año)
- **Política de evidencia:** Ninguna tarea externa se declara completada sin verificación directa. No se modificó código de producción ni el motor de pagos.

---

## Resumen Ejecutivo

F5 Manager cuenta con un producto funcional en producción, pasarela de cobro verificada (Recurrente LIVE) y un blog existente con 6 artículos. Sin embargo, **el motor de adquisición orgánica y medición en Google se encuentra hoy prácticamente ciego** debido a cinco bloqueos críticos verificados con evidencia directa:

1. **Google Search Console sin propiedad verificada para `f5manager.lat`:** El DNS en Spaceship no tiene registro TXT `google-site-verification`, no existe meta tag de verificación en `index.html`, y el correo del propietario (`guilledeleon@gmail.com`) solo recibe alertas de GSC para `innovaigt.lat`.
2. **Solo 1 URL indexada en Google (`f5manager.lat`):** Aunque `sitemap.xml` lista 14 URLs, la app es una SPA en React donde **todas las rutas sirven el mismo `index.html` con `<link rel="canonical" href="https://f5manager.lat/" />`**. Google interpreta `/blog`, los 6 artículos, `/caracteristicas`, `/faq`, `/nosotros`, `/gt` y `/sv` como duplicados de la portada y no los indexa.
3. **Google Analytics 4 (GA4) no instalado:** No existe etiqueta `gtag.js` ni medición server-side de `purchase`. Solo opera un tracker propio de primera parte (`frontend/src/analytics.js` → Supabase `analytics_events`) sin `begin_checkout`, sin `purchase` y sin preservación de UTMs.
4. **Global Ready V1 (`1beb6bd`) aún no está desplegado en Producción y tiene brechas SEO:** `https://f5manager.lat/api/country` devuelve `404`. Además, en el código local todos los `hreflang` apuntan a la misma URL (`https://f5manager.lat/`) y no existen rutas regionales indexables (`/gt`, `/sv`) con contenido y canonical propios.
5. **Rendimiento móvil y AdSense comprometidos:** El bundle principal de JS pesa **1.3 MB** sin *code splitting*, se carga `leaflet.css` desde `unpkg.com` de forma bloqueante en todas las páginas, y AdSense (`ca-pub-6167628668615065`) tiene `ads.txt` válido pero enfrenta bloqueos de aprobación por baja indexación, contenido renderizado solo en cliente y páginas legales incompletas.

**Nota comercial clave:** Para cobrar Q2,000 en el mes 1 se necesitan, por ejemplo, **20 suscripciones anuales BASIC (Q100)**, o una mezcla realista de **12 anuales (Q1,200) + 10 semestrales (Q550) + 25 mensuales (Q250)**. Hoy `BILLING_PILOT_GROUP_IDS` sigue restringido a `Grupo Prueba` (`00e93596-77dd-49fc-9282-5f1c1d052cfe`), por lo que **abrir el pilot gate (`*`) es prerrequisito comercial** junto con las correcciones SEO y de medición.

---

## 1. Accesos y Propiedades Configuradas

### 1.1 Estado real verificado (sin asumir configuraciones)

| Servicio / Recurso | Estado actual | Evidencia verificada | Acción requerida del propietario |
|---|---|---|---|
| **DNS (`f5manager.lat`)** | Activo en **Spaceship** (`launch1.spaceship.net`, `launch2.spaceship.net`). `A = 76.76.21.21`, `www CNAME = cname.vercel-dns.com.` | `dig +short NS/A/CNAME/TXT f5manager.lat` → **0 registros TXT** | Añadir registro `TXT` de verificación de Google Search Console sin tocar `A` ni `CNAME`. |
| **Google Search Console (GSC)** | **No verificado / No confirmado para `f5manager.lat`** | Sin TXT DNS, sin meta tag en `index.html`, y Gmail (`guilledeleon@gmail.com`) solo muestra alertas de GSC para `innovaigt.lat`. | Iniciar sesión en [search.google.com/search-console](https://search.google.com/search-console), crear propiedad de **Dominio** `f5manager.lat`, copiar el token `google-site-verification=...` y agregarlo en Spaceship DNS. |
| **Google Analytics 4 (GA4)** | **No instalado** | Búsqueda exhaustiva en `frontend/` y `api/` y HTML en producción: 0 referencias a `gtag`, `G-`, `googletagmanager.com` o Measurement Protocol. | Verificar en [analytics.google.com](https://analytics.google.com) si ya existe una propiedad para F5 Manager; si no existe, crear una propiedad GA4 (zona horaria Guatemala, moneda GTQ), crear Web Data Stream `https://f5manager.lat` y obtener `G-XXXXXXXXXX` + `api_secret` de Measurement Protocol. |
| **Vínculo GA4 ↔ GSC** | **Pendiente** | Depende de crear/confirmar ambas propiedades. | Vincular en GA4 → *Administrar → Vínculos de productos → Vínculos de Search Console*. |
| **Google AdSense** | **Cuenta existente (`ca-pub-6167628668615065`), estado de revisión del sitio no visible vía CLI/Gmail** | `https://f5manager.lat/ads.txt` (HTTP 200) y `<script async src="...adsbygoogle.js?client=ca-pub-6167628668615065">` presentes en producción. Sin correos recientes de aprobación/rechazo en `guilledeleon@gmail.com`. | Consultar [google.com/adsense](https://www.google.com/adsense) → *Sitios → f5manager.lat* para confirmar si está en revisión, rechazado o requiere atención. |
| **Vercel CLI** | Autenticado (`gdeleon11`, equipo `guillermo-de-leons-projects`, plan Hobby) | `vercel whoami` | Aprobar cambios de código antes de cualquier despliegue a Production. |

### 1.2 Procedimiento seguro para verificación DNS de Search Console (Spaceship)

1. Abrir Google Search Console → **Agregar propiedad** → elegir **Dominio** → ingresar `f5manager.lat`.
2. Copiar el registro TXT entregado por Google (`google-site-verification=...`).
3. En Spaceship → *Domain Manager → `f5manager.lat` → Advanced DNS*:
   - **No modificar ni eliminar** el registro `A` (`@` → `76.76.21.21`) ni el `CNAME` (`www` → `cname.vercel-dns.com.`).
   - Agregar nuevo registro: Tipo `TXT`, Host `@`, Valor `google-site-verification=<TOKEN>`, TTL `300` (o automático).
4. Validar propagación desde terminal con `dig +short TXT f5manager.lat`.
5. Pulsar **Verificar** en GSC y enviar el sitemap `https://f5manager.lat/sitemap.xml`.

---

## 2. Estado de Indexación y Auditoría Técnica (Fase 1 y Fase 3)

### 2.1 Verificación HTTP en producción (`https://f5manager.lat`)

Prueba ejecutada el 6 de diciembre de 2026 contra producción:

| URL probada | HTTP | Content-Type | Tamaño | Hallazgo técnico |
|---|---|---|---|---|
| `https://f5manager.lat/` | 200 | `text/html; charset=utf-8` | 3,690 B | Sirve HTML del commit antiguo (`0f83737`), sin `hreflang`, con descripción antigua `"(chamuscas)"`. |
| `https://f5manager.lat/robots.txt` | 200 | `text/plain; charset=utf-8` | 521 B | Accesible. Declara `Sitemap: https://f5manager.lat/sitemap.xml`. |
| `https://f5manager.lat/sitemap.xml` | 200 | `application/xml` | 2,564 B | Válido XML, 14 URLs, `lastmod` estático `2026-07-28`. |
| `https://f5manager.lat/ads.txt` | 200 | `text/plain; charset=utf-8` | 59 B | `google.com, pub-6167628668615065, DIRECT, f08c47fec0942fa0`. |
| `https://f5manager.lat/blog` | 200 | `text/html; charset=utf-8` | 3,690 B | **Bloqueo crítico:** sirve exactamente el mismo `index.html` con `canonical="https://f5manager.lat/"`. |
| `https://f5manager.lat/blog/guia-organizar-partidos-futbol-5` | 200 | `text/html; charset=utf-8` | 3,690 B | **Bloqueo crítico:** `canonical` apunta a `/` y `<title>`/`<meta description>` no cambian por artículo. |
| `https://f5manager.lat/caracteristicas`, `/faq`, `/nosotros`, `/privacidad`, `/terminos`, `/contacto` | 200 | `text/html; charset=utf-8` | 3,690 B | Mismo problema de `canonical="/"` y metadatos duplicados en todas las rutas. |
| `https://f5manager.lat/gt` y `https://f5manager.lat/sv` | 200 | `text/html; charset=utf-8` | 3,690 B | **Soft-200 SPA fallback:** caen en `LandingPage` genérica; no existen rutas regionales en `App.jsx` ni en `sitemap.xml`. |
| `https://f5manager.lat/api/country` | **404** | `text/plain; charset=utf-8` | 79 B | Confirma que Global Ready V1 (`1beb6bd`) **no está en producción**. |

### 2.2 Indexación actual en Google (`site:f5manager.lat`)

- Resultado observado en búsqueda `site:f5manager.lat`: únicamente figura la portada `f5manager.lat`.
- **Palabras clave que ya generan impresiones:** No verificables todavía hasta completar la verificación de la propiedad de dominio en Google Search Console (sin acceso a la API/panel de GSC hoy).

### 2.3 Revisión de `robots.txt` y exclusión de páginas privadas

Archivo actual ([robots.txt](file:///Users/Macbook/Projects/fut5-organizer/frontend/public/robots.txt)):
- ✅ Bloquea: `/partidos`, `/equipo`, `/estadisticas`, `/cobros-caja`, `/perfil`, `/grupos`, `/reservas`, `/jugadores`, `/torneos`.
- ⚠️ **Faltan por bloquear:** `/apariencia`, `/radar`, `/api/`, `/proof/`, `/guest/`, `/reserve/`.
- ⚠️ **Revisar `Allow: /login`:** No aporta valor SEO; conviene quitar `Allow: /login` o añadir `<meta name="robots" content="noindex, nofollow">` en `AuthScreen.jsx`.
- ⚠️ **Causa raíz de desindexación de rutas privadas:** Además de `robots.txt`, toda ruta privada renderizada por la SPA debe inyectar `<meta name="robots" content="noindex, nofollow">` dinámicamente para evitar que aparezcan en Google como "Indexada aunque bloqueada por robots.txt".

### 2.4 Auditoría de Global Ready V1 (SEO Internacional — Fase 3)

Revisión del commit local `1beb6bd` ([index.html](file:///Users/Macbook/Projects/fut5-organizer/frontend/index.html), [locales/index.js](file:///Users/Macbook/Projects/fut5-organizer/frontend/src/locales/index.js), [LandingPage.jsx](file:///Users/Macbook/Projects/fut5-organizer/frontend/src/pages/LandingPage.jsx), [api/country.js](file:///Users/Macbook/Projects/fut5-organizer/api/country.js)):

| Requisito de SEO Internacional | Estado | Detalle y brecha encontrada |
|---|---|---|
| Landing internacional en español neutro | ✅ Parcial (solo en rama local) | `LandingPage.jsx` usa español neutro (`Menos mensajes. Más fútbol.`), pero aún no está en producción y `resolveCountrySync()` cae por defecto a `"GT"` en lugar de neutro cuando no hay país elegido. |
| Landing localizada para Guatemala | ❌ Sin URL dedicada | Solo existe un selector en cliente (`localStorage`) que cambia la palabra `chamusca` en la misma URL `/`. Googlebot no interactúa con botones de `localStorage`. |
| Landing localizada para El Salvador | ❌ Sin URL dedicada | Mismo problema: no existe `/sv` indexable con copy de `mascón`, canchas de San Salvador/Santa Tecla y metadatos propios. |
| URLs regionales accesibles e indexables | ❌ Faltan | Se requieren rutas explícitas en `App.jsx` y `sitemap.xml`: `/` (es / x-default neutro), `/gt` (`es-GT`), `/sv` (`es-SV`), con HTML/metadatos propios (prerenderizado en build o edge rewrite). |
| `hreflang` recíproco y `canonical` correcto | ❌ Incorrecto en `1beb6bd` | En `frontend/index.html` (líneas 13–21), los 9 `hreflang` apuntan todos a `https://f5manager.lat/`. Para que `hreflang` funcione y sea recíproco, cada URL (`/`, `/gt`, `/sv`) debe tener **auto-canonical** y listar los enlaces alternativos a las demás versiones regionales. |
| No depender solo de detección por IP | ✅ Correcto | Selector manual visible + `localStorage` + sin redirecciones automáticas por IP. |
| No publicar precios internacionales no cobrables | ✅ Correcto | Solo se muestran precios en GTQ vigentes; la propuesta USD está únicamente documentada en [F5_INTERNATIONAL_PRICING_PROPOSAL.md](file:///Users/Macbook/Projects/fut5-organizer/docs/F5_INTERNATIONAL_PRICING_PROPOSAL.md). |
| Metadatos y Open Graph | ⚠️ Parcial | Existen en `index.html`, pero son estáticos para todo el sitio. `buildMeta()` en `locales/index.js` no se invoca en ningún componente. |
| Datos estructurados (Schema.org) | ⚠️ Básico | `SoftwareApplication` en `index.html` es válido, pero falta `FAQPage` en `/` y `/faq`, `Article`/`BlogPosting` en `/blog/*`, y `Organization` + `BreadcrumbList`. |
| Enlaces internos | ⚠️ Mejorable | `PublicHeader` y `PublicFooter` enlazan las páginas principales, pero faltan enlaces internos desde los artículos del blog hacia `/`, `/caracteristicas`, `/gt`, `/sv` y entre artículos relacionados. |
| Rendimiento móvil y Core Web Vitals | ⚠️ Riesgo alto | **Nota:** La API pública de PageSpeed Insights devolvió `429 RESOURCE_EXHAUSTED` (cuota anónima agotada). Auditoría directa de assets en `frontend/dist/assets/`: bundle JS monolítico de **1.3 MB** (`index-8XprPRLB.js`), CSS de **289 KB**, y `<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />` bloqueando el renderizado en TODAS las páginas públicas (cuando Leaflet solo se usa en mapas internos). |

### 2.5 Páginas comerciales prioritarias para solicitar indexación (una vez corregido canonical y desplegado)

1. `https://f5manager.lat/` (español neutro / `x-default`)
2. `https://f5manager.lat/gt` (landing localizada Guatemala — chamuscas)
3. `https://f5manager.lat/sv` (landing localizada El Salvador — mascones)
4. `https://f5manager.lat/caracteristicas`
5. `https://f5manager.lat/faq`
6. `https://f5manager.lat/blog` + los 8 nuevos artículos de conversión

---

## 3. Evidencia de Medición y Arquitectura GA4 (Fase 2)

### 3.1 Inventario de medición existente en el repositorio

El sistema actual ([frontend/src/analytics.js](file:///Users/Macbook/Projects/fut5-organizer/frontend/src/analytics.js) y [api/analytics/events.js](file:///Users/Macbook/Projects/fut5-organizer/api/analytics/events.js)) envía eventos sin PII a Supabase (`analytics_events`, `trust_level = 'client_reported'`). Eventos actualmente instrumentados:

| Evento actual | Ubicación en código | Deduplicación actual | Brecha detectada |
|---|---|---|---|
| `landing_view` | `LandingPage.jsx:203` | `session` | No distingue `/`, `/gt`, `/sv` ni captura UTMs. |
| `signup_start` | `LandingPage.jsx:207` | `session` | Solo cubre hero CTA; faltan CTAs de blog y pricing. |
| `signup_complete` | `AuthScreen.jsx:149,152` | `milestone` | OK; reutilizable para `sign_up` en GA4. |
| `group_created` | `App.jsx:1083` | `group:<id>` | OK; reutilizable para `group_created` en GA4. |
| `first_match_created` | `App.jsx:1428` | `milestone` | OK; útil como paso hacia activación. |
| `invite_shared` | `OnboardingCards.jsx:49,56`, `ExportCard.jsx:10,31` | `session` | OK; reutilizable para invitación de jugadores. |
| `first_player_confirmed` | `App.jsx:1187` | `milestone` | OK; buena señal de activación del grupo. |
| `first_match_completed` | `App.jsx:1795` | `milestone` | OK; hito de retención. |
| `promo_redeemed` | `App.jsx:1092` | `promo:<id>` | **Bug detectado:** `promo_redeemed` no está en `ALLOWED_EVENTS` de `analytics.js` ni `api/analytics/events.js`, por lo que se descarta silenciosamente. |
| `begin_checkout` | **No existe** | — | Falta instrumentar al iniciar checkout en `GroupBillingPanel.jsx` / `POST /api/subscriptions/checkout`. |
| `purchase` | **No existe** | — | Debe enviarse **exclusivamente server-side** vía GA4 Measurement Protocol desde `api/subscriptions/webhook.js`. |

### 3.2 Mapa de eventos GA4 propuesto (reutilizando eventos existentes, 0 PII)

| Etapa del embudo | Evento GA4 | Fuente | Parámetros permitidos (sin PII) | Deduplicación y reglas |
|---|---|---|---|---|
| Visita a la landing | `page_view` + `landing_view` | Cliente (`gtag`) | `page_location`, `page_path`, `country_region`, `utm_*` (nativo GA4) | Automático por vista; `landing_view` 1x por sesión. |
| Registro de usuario | `sign_up` | Cliente (`AuthScreen.jsx`) | `method` (`email`/`google`), `has_invite` | 1x por `user_id` anónimo / milestone. |
| Creación de grupo | `group_created` | Cliente (`App.jsx`) | `source`, `country_region` | 1x por `group_id` (UUID opaco, nunca nombre del grupo). |
| Invitación de jugadores | `invite_shared` | Cliente (`OnboardingCards`, `ExportCard`) | `channel` (`whatsapp`/`clipboard`), `source` | 1x por sesión/canal. |
| Activación del grupo | `group_activated` (mapeado a `first_player_confirmed` o `first_match_created`) | Cliente (`App.jsx`) | `activation_step` (`first_match` / `first_player_confirmed`) | 1x por grupo (`dedupe: group:<id>`). |
| Inicio de checkout | `begin_checkout` | Cliente (`GroupBillingPanel.jsx`) | `currency` (`GTQ`), `value` (ej. `10`, `30`, `55`, `100`), `items: [{item_id: "basic_1m", item_name: "Organizador BASIC 1 mes", price, quantity: 1}]` | 1x por intento de checkout; nunca cuenta como venta. |
| **Compra confirmada** | **`purchase`** | **Servidor (`api/subscriptions/webhook.js`) vía GA4 Measurement Protocol** | `transaction_id` (`provider_payment_id`, ej. `in_...`), `value` (`amount_cents / 100`), `currency` (`GTQ`), `items` (`plan_tier`, `period_months`) | **Reglas estrictas:** solo disparar cuando (1) firma Svix válida, (2) re-consulta a Recurrente confirmada, (3) `cfg.mode === "live"` y `live_mode === true`, (4) `apply_verified_payment` insertó un pago nuevo (no duplicado), (5) `amount_cents > 0`. **Nunca** dispara por pruebas Sandbox, códigos promocionales (`F5-AMIGO30`), cortesías ni intentos fallidos. |

### 3.3 Preservación de atribución UTM y privacidad

- **UTMs:** Al aterrizar en `/`, `/gt`, `/sv` o `/blog/*`, guardar `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content` y el `ga_client_id` (leído de `_ga` cookie o `gtag('get', ID, 'client_id')`) en `sessionStorage` para no perder la atribución durante el flujo SPA → `/login` → OAuth/Supabase → `POST /api/subscriptions/checkout` (donde el `ga_client_id` opaco puede guardarse en `subscription_checkouts.metadata` para que el `purchase` server-side se atribuya exactamente a la sesión orgánica que trajo al organizador).
- **Cero PII:** No enviar email, teléfono, nombre real, apodo ni IP a GA4. Mantener la lista blanca de sanitización de `analytics.js` y activar *Google Signals* solo si se actualiza la Política de Privacidad.

---

## 4. Investigación de Palabras Clave por País (Fase 4)

### 4.1 Metodología y transparencia de datos

- **Herramientas usadas:** Resultados reales de búsqueda en Google (SERPs en vivo) para Guatemala, El Salvador y español neutro, más análisis de términos regionales validados en la región.
- **Volumen mensual exacto:** **No disponible sin acceso autenticado a Google Keyword Planner** (restricción: presupuesto Q0, sin contratar herramientas SEO de pago). **No se inventa ninguna cifra.** Una vez el propietario abra acceso de lectura a Keyword Planner o acumule 30 días de datos en Google Search Console, se completará la columna de volumen exacto.
- **Escala de dificultad SEO (metodología SERP 1–5):**
  - **1 (Muy baja):** Sin competidores dedicados en el Top 5; dominan foros, redes o artículos genéricos.
  - **2 (Baja):** 1–2 resultados relevantes, sin contenido localizado para el país.
  - **3 (Media):** Varias apps/blogs en español compitiendo, pero genéricos (España/Cono Sur).
  - **4 (Alta):** Apps con autoridad de dominio alta (`SportEasy`, `Copa Fácil`, `Spond`, `Play Store`).
  - **5 (Muy alta):** SERP saturada por marcas globales o tiendas de apps.

### 4.2 Mercado 1: Guatemala (GT)

| Palabra clave | Volumen mensual | Tendencia (observada) | Intención | Dificultad (1-5) | Oportunidad comercial | Página destino recomendada |
|---|---|---|---|---|---|---|
| **cómo organizar una chamusca** | N/D (sin KWP) | Estable / picos mie-sab | Informacional → Comercial | **1 (Muy baja)** | **Muy Alta** (0 apps posicionadas localmente) | `/blog/como-organizar-chamusca-guatemala-sin-caos` |
| **app para organizar chamuscas Guatemala** | N/D (sin KWP) | Creciente (digitalización WhatsApp) | Transaccional | **1 (Muy baja)** | **Muy Alta** | `/gt` |
| **organizador de fútbol 5 Guatemala** | N/D (sin KWP) | Estable | Transaccional | **2 (Baja)** | **Muy Alta** | `/gt` |
| **app para organizar partidos de fútbol** | N/D (sin KWP) | Alta constante | Transaccional | **3 (Media)** | **Alta** | `/` y `/gt` |
| **generador de equipos de fútbol** | N/D (sin KWP) | Alta constante | Comercial / Herramienta | **3 (Media)** | **Alta** | `/blog/generador-equipos-equilibrados-futbol-5` |
| **equipos equilibrados de fútbol** | N/D (sin KWP) | Estable | Informacional / Comercial | **2 (Baja)** | **Alta** | `/blog/generador-equipos-equilibrados-futbol-5` |
| **control de asistencia de fútbol** | N/D (sin KWP) | Estable | Comercial | **3 (Media)** | **Alta** | `/blog/control-asistencia-futbol-5-whatsapp` |
| **estadísticas de fútbol amateur** | N/D (sin KWP) | Creciente (gamificación) | Informacional / Comercial | **3 (Media)** | **Media-Alta** | `/blog/estadisticas-futbol-amateur-tarjetas-mvp` |
| **organizador de campeonatos fútbol 5** | N/D (sin KWP) | Picos semestrales (ligas oficina) | Transaccional | **4 (Alta)** (`Copa Fácil`, `Tournify`) | **Alta** | `/blog/organizador-campeonatos-futbol-5-amigos-oficina` |
| **cómo cobrar la cancha de fútbol 5 entre amigos** *(ampliación)* | N/D (sin KWP) | Estable | Informacional (dolor #1) | **1 (Muy baja)** | **Muy Alta** | `/blog/cobro-cuotas-cancha-multas-chamusca` |
| **canchas fútbol 5 Guatemala organizar partido** *(ampliación)* | N/D (sin KWP) | Alta (Futeca, Z10, Z15, Mixco, CES) | Informacional local | **2 (Baja)** | **Alta** | `/gt` + guía local GT |

**Preguntas frecuentes (PAA / búsqueda conversacional GT):**
- *¿Cómo organizar una chamusca sin que cancelen a última hora?*
- *¿Cómo dividir el pago de la cancha entre 10 si alguien falta?*
- *¿Cuál es la mejor app gratis para organizar fútbol 5 sin descargar nada?*

### 4.3 Mercado 2: El Salvador (SV)

| Palabra clave | Volumen mensual | Tendencia (observada) | Intención | Dificultad (1-5) | Oportunidad comercial | Página destino recomendada |
|---|---|---|---|---|---|---|
| **app para organizar mascones** | N/D (sin KWP) | Estable / nicho local fuerte | Transaccional | **1 (Muy baja)** | **Muy Alta** (SERP vacía de apps locales) | `/sv` |
| **cómo organizar un mascón en El Salvador** | N/D (sin KWP) | Estable | Informacional → Comercial | **1 (Muy baja)** | **Muy Alta** | `/blog/como-organizar-mascon-el-salvador-guia` |
| **organizador de fútbol 5 El Salvador** | N/D (sin KWP) | Estable | Transaccional | **1 (Muy baja)** | **Muy Alta** | `/sv` |
| **app para organizar partidos de fútbol** | N/D (sin KWP) | Alta constante | Transaccional | **3 (Media)** | **Alta** | `/` y `/sv` |
| **generador de equipos de fútbol** | N/D (sin KWP) | Alta constante | Comercial / Herramienta | **3 (Media)** | **Alta** | `/blog/generador-equipos-equilibrados-futbol-5` |
| **equipos equilibrados de fútbol** | N/D (sin KWP) | Estable | Informacional / Comercial | **2 (Baja)** | **Alta** | `/blog/generador-equipos-equilibrados-futbol-5` |
| **control de asistencia de fútbol** | N/D (sin KWP) | Estable | Comercial | **3 (Media)** | **Alta** | `/blog/control-asistencia-futbol-5-whatsapp` |
| **estadísticas de fútbol amateur** | N/D (sin KWP) | Creciente | Informacional / Comercial | **3 (Media)** | **Media-Alta** | `/blog/estadisticas-futbol-amateur-tarjetas-mvp` |
| **organizador de campeonatos fútbol 5** | N/D (sin KWP) | Picos corporativos / colonias | Transaccional | **4 (Alta)** | **Alta** | `/blog/organizador-campeonatos-futbol-5-amigos-oficina` |
| **app para dividir equipos de fútbol rápido** *(ampliación SV)* | N/D (sin KWP) | Estable | Comercial | **2 (Baja)** | **Alta** | `/sv` + artículo equipos |
| **fútbol 5 San Salvador Santa Tecla organizar** *(ampliación SV)* | N/D (sin KWP) | Alta urbana | Informacional local | **1 (Muy baja)** | **Alta** | `/sv` |

**Variantes regionales para expansión futura (Fase 2+):**
- Honduras: *potra* (`app para organizar potras`)
- Costa Rica: *mejenga* (`app para organizar mejengas` — competencia local activa con `mimejenga.com`)
- Panamá: *birria* (`app para organizar birrias de fútbol`)
- México: *cascarita / reta* (`app para organizar retas de fútbol 5`)

---

## 5. Benchmark SEO Competitivo (Fase 5)

Análisis de los 6 competidores directos solicitados más los rivales que aparecen actualmente en SERPs de Guatemala y El Salvador:

| Competidor | Dominio / Plataforma | Páginas posicionadas y palabras clave fuertes | Contenidos y argumentos comerciales | Brechas y oportunidad de diferenciación para F5 Manager |
|---|---|---|---|---|
| **PichangaPro** | `pichangapro.com` + Google Play | Home + páginas de features: *organizar pichangas*, *equipos equilibrados*, *cobranza pro*, *MVP / Squadcards*. | Enfoque fuerte en Cono Sur/Andino ("pichanga"): confirmación 1-tap por link WhatsApp sin descargar app, reglas de química, cobranza con comprobantes y cartas MVP. Plan gratis limitado + Pro. | **Oportunidad:** Su vocabulario es 100% "pichanga" (Perú/Chile); **no compite por "chamusca" (GT) ni "mascón" (SV)**. F5 puede ganar Centroamérica con SEO hiperlocal, precio transparente Q10/mes y módulo de campeonatos + caja completa. |
| **Squadcard** | App Stores (iOS/Android) + web | *Squadcard*, *player cards amateur football*, *balanced teams*, *ratings 1-10*. | Gamificación pura estilo FIFA Ultimate Team (Bronze/Silver/Gold), votaciones post-partido entre amigos y link sin descarga para invitados. Fuerte en inglés / mercados globales. | **Oportunidad:** Presencia débil en SEO en español centroamericano y enfoque limitado en finanzas/multas de grupo. F5 ya tiene **Mi FIFA Card + estadísticas + caja + multas + campeonatos** en español nativo. |
| **Mejenga** (`MiMejenga` / `Mejengas.com` / `MejengApp`) | `mimejenga.com`, `mejengas.com`, App Stores | *Organizar mejengas Costa Rica*, *canchas sintéticas CR*, *cartas FUT mejenga*. | Hiperlocalizado a Costa Rica: pagos con SINPE Móvil, directorio de +100 canchas en San José/Heredia/Alajuela y cartas tipo FUT. | **Oportunidad:** Prueba que **el enfoque hiperlocal funciona muy bien**, pero está 100% atado a Costa Rica y SINPE Móvil. Guatemala y El Salvador están completamente desatendidos: F5 puede replicar esa ventaja local primero en GT y SV. |
| **Fulbito** | `fulbito.futbol` | *Generador de equipos de fútbol*, *armar equipos equilibrados WhatsApp*, *sorteo de equipos fútbol 5*. | Utilidad ultra-rápida: pegar lista de WhatsApp, asignar nivel 1–5 y posición, y sacar 2 equipos parejos en segundos sin registro. | **Oportunidad:** Es una herramienta de un solo paso (no retiene al grupo ni gestiona historial, cuotas, asistencia recurrente ni torneos). F5 puede captar ese tráfico con contenido sobre equilibrio de equipos y convertirlo a gestión semanal completa. |
| **Pachanga Community** | `pachangaapp.com` + App Store / Google Play | *Organizar pachangas*, *equipos equilibrados 6 atributos*, *ghost profiles*, *app fútbol sin anuncios*. | Privacidad (sin anuncios, grupos cerrados), "perfiles fantasma" para amigos sin app, ratings en 6 atributos y votación MVP. | **Oportunidad:** Fuerte dependencia de descarga de app nativa y vocabulario español peninsular ("pachanga"). F5 es **100% web móvil sin instalación obligatoria** y cubre caja/cuotas y campeonatos informales. |
| **Pichanga.app** | `pichanga.app` | *Pichanga app*, *partidos cercanos*, *organizar torneos fútbol amateur*. | Híbrido entre comunidad abierta (encontrar partidos cercanos), reserva de cupos y gestión de torneos con tablas en vivo. | **Oportunidad:** Al mezclar partidos con desconocidos pierde foco en el grupo recurrente de amigos/oficina. F5 se posiciona como el sistema operativo del **grupo fijo semanal** ("Menos mensajes. Más fútbol."). |

**Rivales secundarios detectados en SERPs de GT y SV:** `Copa Fácil` y `Tournify` (dominan *organizador de campeonatos*), `SportEasy` y `Spond` (dominan *control de asistencia*), `alPartido`, `Footinho` y `Pivio` (aparecen en búsquedas de El Salvador). Ninguno tiene landings dedicadas a Guatemala o El Salvador ni blog SEO dirigido a organizadores centroamericanos.

---

## 6. Calendario Editorial de 30 Días (Fase 6)

**Estrategia:** Reutilizar el blog existente (`/blog` y `frontend/src/blogData.js`, que hoy tiene 6 artículos de junio–julio 2026) publicando **2 artículos por semana (martes y viernes)** durante 4 semanas = **8 artículos** diseñados para capturar intención informacional/comercial en GT, SV y español neutro, y dirigir tráfico calificado a creación de grupo.

*Prerrequisito técnico antes del Día 1:* Corregir canonical dinámico por ruta, metadatos `<title>`/`<meta description>` por post, renderizado Markdown (`**negritas**`, `[enlaces](url)`) en `BlogPostPage.jsx` y Schema `BlogPosting`.

| Semana | Día | Fecha sugerida | Artículo (URL propuesta) | Mercado foco | Intención | Distribución Q0 |
|---|---|---|---|---|---|---|
| **Semana 1** | Día 2 (Mar) | 8 Dic 2026 | `/blog/como-organizar-chamusca-guatemala-sin-caos` | **Guatemala** | Informacional → Comercial | Solicitar indexación GSC + compartir en grupos WhatsApp GT |
| **Semana 1** | Día 5 (Vie) | 11 Dic 2026 | `/blog/como-organizar-mascon-el-salvador-guia` | **El Salvador** | Informacional → Comercial | Solicitar indexación GSC + enlace desde `/sv` |
| **Semana 2** | Día 9 (Mar) | 15 Dic 2026 | `/blog/generador-equipos-equilibrados-futbol-5` | **GT / SV / LatAm** | Comercial / Herramienta | Enlazar desde `/`, `/caracteristicas` y post existente de algoritmo |
| **Semana 2** | Día 12 (Vie) | 18 Dic 2026 | `/blog/control-asistencia-futbol-5-whatsapp` | **GT / SV / LatAm** | Comercial (dolor WhatsApp) | Enlazar desde `/`, `/gt`, `/sv` y `/faq` |
| **Semana 3** | Día 16 (Mar) | 22 Dic 2026 | `/blog/cobro-cuotas-cancha-multas-chamusca` | **GT / SV** | Informacional (dolor financiero) | Enlazar desde post de caja existente y `/caracteristicas` |
| **Semana 3** | Día 19 (Vie) | 25 Dic 2026 | `/blog/estadisticas-futbol-amateur-tarjetas-mvp` | **GT / SV / LatAm** | Informacional / Retención | Enlazar desde post existente de FIFA Cards y `/` |
| **Semana 4** | Día 23 (Mar) | 29 Dic 2026 | `/blog/organizador-campeonatos-futbol-5-amigos-oficina` | **GT / SV / LatAm** | Transaccional (torneos) | Enlazar desde `/caracteristicas` y `/gt` |
| **Semana 4** | Día 26 (Vie) | 1 Ene 2027 | `/blog/mejor-app-organizar-partidos-futbol-5-sin-descargar` | **GT / SV / LatAm** | Comparativa / Alta conversión | Enlazar desde todos los artículos anteriores (pilar BOFU) |

---

## 7. Ocho Artículos Preparados para el Mes 1 (Fase 6)

Todos los textos respetan estrictamente la realidad del producto F5 Manager: sin promesas falsas, sin afirmar envío automático de WhatsApp ni procesamiento bancario en línea, y con precios reales vigentes (jugadores gratis; organizador BASIC desde Q10/mes o Q100/año).

---

### Artículo 1 — Guatemala (Chamusca)

- **Palabra clave principal:** `cómo organizar una chamusca`
- **Palabras secundarias:** `organizar chamusca Guatemala`, `app para chamuscas`, `fútbol 5 entre amigos Guatemala`
- **Título SEO:** `Cómo organizar una chamusca en Guatemala sin caos en WhatsApp` *(61 car.)*
- **Meta descripción:** `Aprende a organizar tu chamusca semanal en Guatemala: confirmaciones claras, equipos parejos y control de cuotas sin perseguir respuestas en WhatsApp.` *(151 car.)*
- **URL propuesta:** `/blog/como-organizar-chamusca-guatemala-sin-caos`
- **Enlaces internos:** `/gt`, `/caracteristicas`, `/blog/control-asistencia-futbol-5-whatsapp`, `/blog/cobro-cuotas-cancha-multas-chamusca`

#### Contenido del artículo

Organizar una chamusca semanal en Guatemala —ya sea en zona 10, zona 15, Mixco, Carretera a El Salvador o en tu colonia— suele empezar con entusiasmo y terminar en agotamiento para el organizador. El patrón se repite cada semana: mandas el mensaje el lunes, el miércoles solo han respondido seis, el jueves dos cancelan a última hora y el viernes terminas poniendo dinero de tu bolsa para completar el alquiler de la cancha.

El problema casi nunca es falta de ganas de jugar; es depender de un chat grupal para gestionar logística, cupos, equipos y dinero al mismo tiempo.

##### 1. Define un día fijo y una hora límite de confirmación
Los grupos que sobreviven meses y años tienen una regla simple: el partido se juega siempre el mismo día y a la misma hora, y la lista cierra 24 horas antes. Si alguien confirma tarde, entra en lista de espera.

##### 2. Saca la convocatoria del caos de WhatsApp
En lugar de copiar y pegar listas numeradas del 1 al 10 que siempre alguien borra sin querer, usa un enlace único de convocatoria. En [F5 Manager para Guatemala](/gt), creas el partido una vez (o configuras una recurrencia semanal) y compartes el enlace en tu grupo de WhatsApp para que cada jugador confirme por su cuenta.

##### 3. Evita discusiones al armar los equipos
Nada arruina más una chamusca que un 12 a 2 porque los tres mejores quedaron en el mismo equipo. Lleva un registro de posiciones (portero, defensa, medio, delantero) y valoración de tu grupo para generar equipos equilibrados antes de llegar a la cancha. Conoce más en nuestra [guía para armar equipos equilibrados de fútbol 5](/blog/generador-equipos-equilibrados-futbol-5).

##### 4. Deja claras las cuotas desde el inicio
Divide el costo total de la cancha entre los confirmados y registra quién ya pagó y su comprobante. Así nadie queda con la duda de cuánto falta ni tienes que cobrar incómodamente después del partido. Puedes profundizar en cómo llevar esto con transparencia en nuestra [guía de cobro de cuotas y multas](/blog/cobro-cuotas-cancha-multas-chamusca).

##### 5. Cierra cada fecha con marcador, goles y MVP
Cuando el partido queda registrado con resultado, goleadores y votación de MVP, el grupo se compromete mucho más con la siguiente fecha.

> **CTA:** ¿Cansado de perseguir respuestas cada semana? **Crea tu grupo en F5 Manager** (tus jugadores participan gratis siempre; plan Organizador BASIC desde Q10/mes) y organiza tu próxima chamusca en minutos → [Crear mi grupo gratis](/login)

---

### Artículo 2 — El Salvador (Mascón)

- **Palabra clave principal:** `app para organizar mascones`
- **Palabras secundarias:** `cómo organizar un mascón El Salvador`, `organizador fútbol 5 El Salvador`, `fútbol 5 San Salvador`
- **Título SEO:** `App para organizar mascones en El Salvador sin enredos` *(54 car.)*
- **Meta descripción:** `Organiza tu mascón de fútbol 5 en El Salvador desde el navegador: lista de confirmados, equipos parejos, estadísticas y control de cuotas en un solo lugar.` *(155 car.)*
- **URL propuesta:** `/blog/como-organizar-mascon-el-salvador-guia`
- **Enlaces internos:** `/sv`, `/caracteristicas`, `/blog/control-asistencia-futbol-5-whatsapp`, `/blog/mejor-app-organizar-partidos-futbol-5-sin-descargar`

#### Contenido del artículo

Si armas el mascón de los miércoles o sábados con tus amigos o compañeros de trabajo en San Salvador, Santa Tecla, Antiguo Cuscatlán o Santa Ana, sabes que el partido más difícil no dura 60 minutos en la sintética: dura toda la semana en el grupo de WhatsApp.

Entre memes, confirmaciones ambiguas ("ahí veo si llego"), bajas dos horas antes y el clásico "¿cuánto nos tocaba de la cancha?", organizar un mascón se vuelve un trabajo extra no pagado.

##### Qué necesita realmente un organizador de mascones
No necesitas una red social complicada ni obligar a diez amigos a descargar una app pesada que nadie abre. Lo que resuelve el problema real es una herramienta web liviana que funcione directo desde el navegador del celular:

- **Convocatoria con cupos claros:** Fecha, hora, cancha y lista visible de confirmados y lista de espera.
- **Invitación fácil por WhatsApp:** Compartes un enlace en el grupo y cada jugador confirma su asistencia.
- **Equipos parejos por posición y nivel:** Para que el mascón se defina en el último minuto y no en los primeros diez.
- **Control de cuotas y caja del grupo:** Registro ordenado de quién pagó, quién debe y sus comprobantes.
- **Resultados, goles y tarjetas de jugador:** El pique sano de la semana siguiente empieza apenas termina el partido.

##### Cómo pasar tu grupo actual a un flujo ordenado en 5 minutos
1. Crea tu cuenta y el nombre de tu grupo en [F5 Manager El Salvador](/sv).
2. Configura tu próximo mascón (o deja lista la recurrencia semanal).
3. Comparte el enlace de invitación por WhatsApp para que se sumen tus jugadores (para ellos siempre es gratis).
4. Revisa confirmados, arma los dos equipos equilibrados y comparte la alineación antes de llegar a la cancha.

Si quieres comparar opciones web sin descargas, revisa también nuestra [comparativa de apps para organizar fútbol 5 sin instalar nada](/blog/mejor-app-organizar-partidos-futbol-5-sin-descargar).

> **CTA:** Menos mensajes. Más fútbol. **Organiza tu próximo mascón en F5 Manager** sin descargar aplicaciones y con tus jugadores siempre gratis → [Crear mi grupo ahora](/login)

---

### Artículo 3 — Generador de equipos equilibrados

- **Palabra clave principal:** `generador de equipos de fútbol`
- **Palabras secundarias:** `equipos equilibrados de fútbol`, `armar equipos parejos fútbol 5`, `sortear equipos fútbol 5`
- **Título SEO:** `Generador de equipos de fútbol 5: cómo armar equipos parejos` *(60 car.)*
- **Meta descripción:** `Deja de armar equipos al azar o a dedo. Descubre cómo funciona un generador de equipos equilibrados por posición y nivel para partidos de fútbol 5.` *(149 car.)*
- **URL propuesta:** `/blog/generador-equipos-equilibrados-futbol-5`
- **Enlaces internos:** `/`, `/caracteristicas`, `/blog/algoritmo-ia-balancear-equipos`, `/blog/estadisticas-futbol-amateur-tarjetas-mvp`

#### Contenido del artículo

Uno de los motivos más frecuentes por los que un grupo de fútbol 5 pierde motivación es el desbalance constante. Cuando un equipo gana tres semanas seguidas por cinco goles de diferencia, los que pierden se frustran y los que ganan se aburren.

Armar los equipos con moneda al aire o "capitanes eligiendo" no solo consume 10 minutos valiosos del alquiler de la cancha, sino que genera incomodidad social cuando alguien queda siempre de último.

##### Por qué fallan los sorteos aleatorios simples
Un sorteo puramente aleatorio ignora tres factores decisivos en fútbol 5:
1. **Porteros:** Si dos arqueros caen en el mismo equipo y el rival no tiene ninguno, el partido ya está inclinado.
2. **Posiciones:** Juntar cuatro jugadores ofensivos sin marca en un bando contra cuatro defensores en el otro rompe la dinámica del juego.
3. **Nivel y estado reciente:** No todos tienen la misma resistencia ni definición.

##### Cómo equilibrar equipos de forma justa
Un buen generador de equipos equilibrados evalúa tanto la **posición principal** como la **valoración disponible** de cada jugador confirmado. El objetivo no es prometer una igualdad matemática perfecta —en el fútbol siempre hay días buenos y malos—, sino minimizar la brecha entre ambos quintetos para que el partido sea competitivo.

En [F5 Manager](/caracteristicas), una vez que los jugadores confirman asistencia al partido, el organizador genera los equipos equilibrados en un clic y puede compartir la alineación directamente en el grupo de WhatsApp antes de salir hacia la cancha. Además, conforme se registran partidos, goles, asistencias y votos de MVP, las valoraciones se enriquecen con datos reales del grupo.

Si quieres conocer el enfoque técnico detrás del balanceo, puedes leer también nuestro artículo sobre [el algoritmo para balancear equipos de fútbol amateur](/blog/algoritmo-ia-balancear-equipos).

> **CTA:** Termina con las discusiones antes del pitazo inicial. **Arma equipos equilibrados para tu grupo en F5 Manager** → [Crear mi grupo](/login)

---

### Artículo 4 — Control de asistencia y adiós al caos de WhatsApp

- **Palabra clave principal:** `control de asistencia de fútbol`
- **Palabras secundarias:** `confirmar asistencia partidos fútbol 5`, `lista de fútbol WhatsApp`, `organizar convocatoria fútbol`
- **Título SEO:** `Control de asistencia de fútbol 5 sin perseguir en WhatsApp` *(59 car.)*
- **Meta descripción:** `Aprende a llevar el control de asistencia de tu grupo de fútbol 5 con confirmaciones claras, cupos y lista de espera sin depender de encuestas de WhatsApp.` *(155 car.)*
- **URL propuesta:** `/blog/control-asistencia-futbol-5-whatsapp`
- **Enlaces internos:** `/`, `/gt`, `/sv`, `/blog/guia-organizar-partidos-futbol-5`

#### Contenido del artículo

Las encuestas de WhatsApp fueron un alivio temporal frente a la lista copiada y pegada, pero cualquiera que administre un grupo semanal conoce sus límites: la encuesta queda enterrada tras 40 mensajes, no limita automáticamente el cupo a 10 jugadores, no distingue titulares de suplentes en lista de espera y no guarda historial de quién falta o cancela siempre a última hora.

##### Los 4 síntomas de que necesitas un control de asistencia dedicado
- Llegas al día del partido sin certeza de si son 9, 10 u 11 jugadores.
- Tienes que escribir mensajes privados uno por uno para confirmar si van.
- Cuando alguien se baja, nadie sabe quién seguía en orden en la lista de espera.
- No tienes historial para saber quién cumple y quién falla constantemente.

##### Cómo estructurar un sistema de asistencia que funcione
1. **Convocatoria centralizada por partido:** Cada encuentro tiene fecha, hora, sede y un cupo máximo definido (por ejemplo, 10 o 12 jugadores).
2. **Confirmación individual con un toque:** El jugador entra al enlace compartido en WhatsApp y marca su estado sin perderse en el chat.
3. **Lista de espera ordenada:** Si el cupo se llena, los siguientes quedan en espera y saben exactamente su lugar.
4. **Recurrencia semanal:** En lugar de crear todo desde cero cada lunes, programas tu horizonte semanal y el grupo siempre ve las próximas fechas.

En [F5 Manager](/), el organizador mantiene el control completo de convocatorias y asistencia desde el navegador, mientras los jugadores confirman gratis desde su teléfono.

> **CTA:** Deja de perseguir confirmaciones entre cien mensajes. **Activa el control de asistencia de tu grupo en F5 Manager** → [Crear mi grupo gratis](/login)

---

### Artículo 5 — Cobro de cuotas, caja y multas sin conflictos

- **Palabra clave principal:** `cobro de cuotas cancha fútbol 5`
- **Palabras secundarias:** `control de pagos fútbol amateur`, `caja de grupo de fútbol`, `multas chamusca`
- **Título SEO:** `Cómo cobrar cuotas y multas de tu grupo de fútbol sin roces` *(59 car.)*
- **Meta descripción:** `Evita pagar la cancha de tu bolsillo. Aplica un sistema transparente de cuotas, comprobantes y multas para tu grupo semanal de fútbol 5.` *(137 car.)*
- **URL propuesta:** `/blog/cobro-cuotas-cancha-multas-chamusca`
- **Enlaces internos:** `/caracteristicas`, `/blog/gestion-caja-multas-futbol-amateur`, `/blog/como-organizar-chamusca-guatemala-sin-caos`

#### Contenido del artículo

Pocas cosas desgastan más a un organizador que terminar subsidiando el partido de los demás. Cuando no existe un registro visible de cuotas, ocurren dos problemas: algunos jugadores genuinamente olvidan si ya transfirieron y el organizador se siente incómodo cobrando por privado semana tras semana.

##### Reglas simples para finanzas sanas en fútbol 5
1. **Cuota clara antes del partido:** Define el costo total de la cancha dividido entre los jugadores confirmados.
2. **Comprobante registrado en un solo lugar:** Evita buscar capturas de transferencias perdidas en el historial de WhatsApp.
3. **Política de baja tardía:** Quien cancela después de la hora límite sin conseguir reemplazo cubre su cuota para no perjudicar al resto.
4. **Fondo común (caja) visible:** Los pequeños excedentes y multas por atraso pueden financiar balones, chalecos o el convivio de fin de temporada.

##### Transparencia sin complicarte con bancos
Es importante diferenciar entre **control administrativo** y procesamiento bancario. En [F5 Manager](/caracteristicas), el módulo de **Caja y cuotas** no procesa dinero ni retiene comisiones de tu grupo: te permite registrar cuánto corresponde por partido, subir y validar comprobantes de pago, controlar multas y mostrar un saldo claro para todos.

Complementa esta rutina leyendo nuestra [guía de administración de caja y multas](/blog/gestion-caja-multas-futbol-amateur).

> **CTA:** Nunca más pongas dinero de tu bolsa por desorden. **Lleva el control de cuotas y caja de tu grupo en F5 Manager** → [Crear mi grupo](/login)

---

### Artículo 6 — Estadísticas de fútbol amateur y tarjetas MVP

- **Palabra clave principal:** `estadísticas de fútbol amateur`
- **Palabras secundarias:** `tabla de goleadores fútbol 5`, `votación MVP fútbol amigos`, `tarjetas tipo FIFA fútbol 5`
- **Título SEO:** `Estadísticas de fútbol amateur: cómo motivar a tu grupo` *(55 car.)*
- **Meta descripción:** `Descubre cómo llevar goles, asistencias, tabla de rendimiento y votación de MVP en tu grupo de fútbol 5 para disparar el compromiso cada semana.` *(145 car.)*
- **URL propuesta:** `/blog/estadisticas-futbol-amateur-tarjetas-mvp`
- **Enlaces internos:** `/caracteristicas`, `/blog/sistema-calificacion-jugadores-fifa-cards`, `/blog/generador-equipos-equilibrados-futbol-5`

#### Contenido del artículo

¿Por qué algunos grupos de fútbol 5 se disuelven al tercer mes mientras otros llevan cinco años jugando sin faltar una semana? Más allá de la amistad, la diferencia está en la **narrativa del grupo**: cuando los partidos tienen memoria, cada gol, asistencia y atajada importa.

##### Qué métricas vale la pena registrar en fútbol 5
No hace falta complicarse con métricas profesionales imposibles de medir en una cancha sintética. Las cinco estadísticas que generan más conversación y compromiso son:
- **Partidos jugados y porcentaje de asistencia** (premia la constancia).
- **Goles y asistencias** (reconoce tanto al goleador como al que genera juego).
- **Victorias, empates y derrotas** (historial de rendimiento colectivo).
- **Votación de MVP del partido** (reconocimiento votado por los propios compañeros).
- **Tarjeta de jugador compartible** (resumen visual listo para mandar al grupo).

##### Del marcador final al resumen compartible
En [F5 Manager](/caracteristicas), al cerrar un partido puedes registrar goles, asistencias y votaciones de MVP, actualizar automáticamente las tablas del grupo y generar tarjetas estilo **Mi FIFA** y resúmenes post-partido listos para compartir por WhatsApp. Además, ese historial ayuda a mejorar el balanceo de los siguientes encuentros.

Si quieres conocer cómo se estructuran los atributos de las tarjetas, revisa [nuestro artículo sobre el sistema de calificación FIFA Cards](/blog/sistema-calificacion-jugadores-fifa-cards).

> **CTA:** Convierte tu partido semanal en una temporada inolvidable. **Lleva estadísticas, MVP y tarjetas de tu grupo en F5 Manager** → [Crear mi grupo](/login)

---

### Artículo 7 — Organizador de campeonatos de fútbol 5

- **Palabra clave principal:** `organizador de campeonatos`
- **Palabras secundarias:** `organizador de campeonatos fútbol 5`, `torneo fútbol 5 oficina`, `fixture fútbol 5`
- **Título SEO:** `Organizador de campeonatos de fútbol 5 para amigos y oficina` *(60 car.)*
- **Meta descripción:** `Organiza un campeonato de fútbol 5 entre amigos o compañeros de trabajo: formatos recomendados, calendario, tabla de posiciones y registro de resultados.` *(153 car.)*
- **URL propuesta:** `/blog/organizador-campeonatos-futbol-5-amigos-oficina`
- **Enlaces internos:** `/caracteristicas`, `/blog/reglamento-oficial-futbol-5-chamuscas`, `/blog/estadisticas-futbol-amateur-tarjetas-mvp`

#### Contenido del artículo

Cuando tu grupo habitual crece a 15 o 20 jugadores —o cuando en la oficina proponen armar un torneo relámpago de fin de mes— pasar de partidos sueltos a un campeonato informal eleva al máximo la emoción. El reto es evitar que el calendario y la tabla de posiciones se vuelvan un caos en hojas de Excel desactualizadas.

##### Formatos que mejor funcionan en fútbol 5 amateur
- **Triangular o cuadrangular de una noche:** Partidos cortos de 12–15 minutos, todos contra todos y final entre los dos mejores. Ideal cuando tienes 15 o 20 jugadores en una misma reserva de 2 horas.
- **Liga corta de 4 a 6 semanas:** Equipos fijos sumando puntos (3 por victoria, 1 por empate) con tabla de posiciones y goleadores actualizada fecha a fecha.

##### Checklist antes de arrancar tu campeonato
1. Define el formato y criterio de desempate (diferencia de goles, goles a favor, duelo directo).
2. Acuerda un reglamento breve de faltas y cambios (puedes usar como base nuestro [reglamento de fútbol 5 para chamuscas](/blog/reglamento-oficial-futbol-5-chamuscas)).
3. Centraliza calendario, resultados y tabla en un solo enlace consultable desde el celular.

En [F5 Manager](/caracteristicas) puedes gestionar campeonatos informales dentro de tu grupo con calendario, tabla de posiciones, registro de resultados y coronación del campeón, sin necesidad de cambiar de plataforma.

> **CTA:** ¿Listo para armar el torneo de tu grupo o tu oficina? **Organiza tu campeonato de fútbol 5 en F5 Manager** → [Crear mi grupo](/login)

---

### Artículo 8 — Pilar de conversión (BOFU)

- **Palabra clave principal:** `app para organizar partidos de fútbol`
- **Palabras secundarias:** `mejor app fútbol 5`, `organizar partidos sin descargar app`, `organizador fútbol 5 gratis`
- **Título SEO:** `Cómo elegir la mejor app para organizar partidos de fútbol 5` *(60 car.)*
- **Meta descripción:** `Compara qué debe tener una buena app para organizar partidos de fútbol 5: sin descargas obligatorias, equipos parejos, cuotas, estadísticas y precio claro.` *(156 car.)*
- **URL propuesta:** `/blog/mejor-app-organizar-partidos-futbol-5-sin-descargar`
- **Enlaces internos:** `/`, `/gt`, `/sv`, `/caracteristicas`, `/faq`

#### Contenido del artículo

Al buscar una app para organizar partidos de fútbol, la mayoría de organizadores se topan con el mismo problema: descargan una aplicación que se ve bien, crean el primer partido y la mitad del grupo nunca la instala porque "no tengo espacio en el teléfono" o "qué pereza crear otra cuenta más".

Antes de elegir herramienta para tu grupo semanal, evalúa estos cinco criterios prácticos:

##### 1. Acceso directo desde el navegador móvil
Una aplicación web progresiva (PWA) evita la fricción de App Store y Play Store. Tus amigos abren el enlace desde WhatsApp y entran directo.

##### 2. Jugadores gratis siempre
Si una plataforma intenta cobrarle a cada jugador por confirmar asistencia, el grupo la abandona en la primera semana. El modelo sano es que **los jugadores participen gratis** y solo el organizador pague una suscripción accesible si administra un grupo.

##### 3. Ciclo completo del partido en un solo lugar
Muchas herramientas solo hacen una cosa (solo sortear equipos o solo llevar torneos). Lo más práctico es reunir en un mismo sitio:
- Convocatorias, cupos y lista de espera.
- Generador de equipos equilibrados.
- Control de cuotas, caja y comprobantes.
- Resultados, estadísticas, votación de MVP y campeonatos informales.

##### 4. Transparencia en el precio y sin ataduras
Revisa que el costo mensual sea claro y fácil de dividir o asumir. En **F5 Manager**, todos los jugadores participan **gratis**, y el plan **Organizador BASIC** cuesta **Q10/mes** (o Q100 al año: pagas 10 meses y disfrutas 12), con cancelación de renovación cuando quieras.

##### 5. Adaptada al fútbol amateur de nuestra región
Ya sea que le digas partido, [chamusca en Guatemala](/gt) o [mascón en El Salvador](/sv), necesitas una herramienta pensada para cómo realmente organizamos el fútbol entre amigos en Latinoamérica. Si tienes dudas sobre cómo funciona, consulta nuestras [preguntas frecuentes](/faq).

> **CTA:** Prueba un flujo más simple desde tu próximo partido. **Crea tu grupo en F5 Manager** — jugadores gratis siempre, Organizador BASIC desde Q10/mes → [Empezar ahora](/login)

---

## 8. Estado de Google AdSense (Fase 7)

### 8.1 Verificación técnica actual

| Elemento | Estado verificado | Evidencia |
|---|---|---|
| `ads.txt` en raíz | ✅ Presente y válido | `https://f5manager.lat/ads.txt` → HTTP 200, `google.com, pub-6167628668615065, DIRECT, f08c47fec0942fa0`. |
| Etiqueta AdSense en `<head>` | ⚠️ Presente globalmente | `index.html:70` carga `adsbygoogle.js?client=ca-pub-6167628668615065` en TODAS las rutas (incluidas pantallas privadas/login). |
| Componente `AdBanner.jsx` | ✅ Política bien diseñada | Restringe renderizado a `["landing", "blog", "blog-post", "nosotros", "caracteristicas", "faq"]` y respeta `adFree` para PLUS. |
| Beneficios BASIC y PLUS | ✅ Intactos | No modificados (`PLUS_LIVE_ENABLED = false` en producción). |
| Estado de solicitud en panel AdSense | ⚠️ **Pendiente de revisión del propietario** | No se encontraron correos de aprobación/rechazo en `guilledeleon@gmail.com`. Debe revisarse directamente en [google.com/adsense](https://www.google.com/adsense). |

### 8.2 Bloqueos de aprobación identificados (y cómo resolverlos sin activar formatos intrusivos)

1. **Bloqueo #1 — Baja indexación por canonical duplicado:** Google solo ve 1 página indexada (`/`). AdSense suele rechazar sitios por *"Contenido de poco valor"* cuando no puede indexar el blog y las páginas informativas. **Solución:** Corregir canonical y metadatos dinámicos por ruta + prerenderizar páginas públicas.
2. **Bloqueo #2 — Calidad editorial y bugs visuales en el blog actual:**
   - Solo hay 6 artículos cortos. Publicar los 8 artículos nuevos lleva el blog a 14 artículos útiles.
   - `BlogPostPage.jsx` no interpreta `**negritas**` ni enlaces Markdown, y el artículo `algoritmo-ia-balancear-equipos` muestra sintaxis LaTeX cruda (`$v_i = (A_i, M_i, D_i, G_i)$`) visible para el lector y los revisores de AdSense.
3. **Bloqueo #3 — Páginas legales y contacto incompletos (`LegalPages.jsx`):**
   - El formulario de `/contacto` solo ejecuta `alert()` y no envía el mensaje a ningún backend.
   - `/terminos` no menciona las suscripciones pagadas (BASIC/PLUS), renovación ni cancelación.
   - `/privacidad` no menciona Google Analytics 4 ni el manejo de cookies analíticas.
4. **Bloqueo #4 — Carga global del script de AdSense en pantallas sin contenido editorial:**
   - Si *Auto Ads* estuviera activo en la cuenta, tener `adsbygoogle.js` en `index.html` podría inyectar anuncios en `/login` o pantallas de la app privada (violación de política *"Pantallas sin contenido de editor"*). **Solución:** Desactivar Auto Ads para rutas privadas en el panel de AdSense (o cargar el script únicamente en rutas públicas autorizadas) y nunca usar viñetas/intersticiales intrusivos.

---

## 9. Cambios Realizados y Pendientes

### 9.1 Cambios realizados en esta entrega
- Auditoría completa del repositorio (`feat/f5-promotional-codes-v1`), producción (`https://f5manager.lat`), DNS (`Spaceship`), `robots.txt`, `sitemap.xml`, `ads.txt`, `analytics.js`, `webhook.js`, `LegalPages.jsx`, `BlogPostPage.jsx` y `AdBanner.jsx`.
- Verificación de estado de correos de Google Search Console y AdSense en `guilledeleon@gmail.com`.
- Investigación de palabras clave separada para Guatemala y El Salvador, y benchmark SEO de los 6 competidores directos.
- Redacción completa del calendario editorial de 30 días y los 8 artículos listos para publicación.
- Generación de este informe en [docs/F5_GOOGLE_GROWTH_REPORT.md](file:///Users/Macbook/Projects/fut5-organizer/docs/F5_GOOGLE_GROWTH_REPORT.md).
- **Cero cambios en producción, cero cambios en motor de pagos y cero afectación a datos de usuarios.**

### 9.2 Cambios técnicos pendientes (requieren aprobación del propietario antes de editar código / desplegar)

1. **SEO Técnico SPA & Internacional:**
   - Agregar rutas explícitas `/gt` y `/sv` en `App.jsx` con contenido localizado (GT: *chamusca*, SV: *mascón*).
   - Actualizar `<title>`, `<meta name="description">`, Open Graph, `<link rel="canonical">` (auto-referenciado por ruta), `hreflang` recíproco (`/`, `/gt`, `/sv`) y Schema.org (`FAQPage`, `BlogPosting`) por ruta — idealmente con prerenderizado estático de las páginas públicas en `vite build` para que Googlebot reciba HTML completo sin depender de JS.
   - Actualizar `robots.txt` (bloquear `/apariencia`, `/radar`, `/api/`, `/proof/`, `/guest/`, `/reserve/`; quitar `Allow: /login`) y añadir `noindex` a rutas privadas y `/login`.
   - Actualizar `sitemap.xml` con `/gt`, `/sv`, los 8 artículos nuevos y `lastmod` vigente.
2. **Medición GA4 + Embudo:**
   - Integrar `gtag.js` (cargado por variable de entorno `VITE_GA4_MEASUREMENT_ID`), preservando UTMs y cero PII.
   - Corregir `promo_redeemed` en `ALLOWED_EVENTS` de `analytics.js` y `api/analytics/events.js`.
   - Instrumentar `begin_checkout` en `GroupBillingPanel.jsx` y pasar `ga_client_id` opaco al checkout.
   - Implementar envío server-side de `purchase` vía GA4 Measurement Protocol en `api/subscriptions/webhook.js` (sin alterar la lógica de cobro ni de acreditación; estrictamente después de `apply_verified_payment` exitoso en modo `live`).
3. **Blog, AdSense y Rendimiento Móvil:**
   - Mejorar `BlogPostPage.jsx` para renderizar `**negritas**`, enlaces Markdown y limpiar el LaTeX crudo del artículo 2.
   - Cargar los 8 artículos nuevos en `blogData.js` según el calendario de 30 días.
   - Aplicar `React.lazy` / `Suspense` a las rutas autenticadas y mover `leaflet.css` para que solo cargue en vistas con mapa (reducirá drásticamente el bundle inicial de 1.3 MB y mejorará FCP/LCP).
   - Completar `LegalPages.jsx` (contacto funcional o enlace `mailto:` real + cláusulas de suscripción en Términos + GA4 en Privacidad).

---

## 10. Próximas Acciones Priorizadas (Hoja de Ruta hacia Q2,000 en Mes 1)

| Prioridad | Acción | Responsable | Impacto esperado |
|---|---|---|---|
| **P0 (Hoy)** | Verificar propiedad de dominio `f5manager.lat` en **Google Search Console** vía TXT en Spaceship DNS y confirmar/crear propiedad **GA4** (`G-XXXXXXXXXX` + `api_secret`), vinculando GA4 ↔ GSC. | Propietario | Habilita visibilidad real de indexación, impresiones y conversión. |
| **P0 (Hoy)** | Revisar estado actual de `f5manager.lat` en el panel de **Google AdSense** (`ca-pub-6167628668615065`). | Propietario | Confirma si está en revisión o tiene motivo específico de rechazo. |
| **P0 (Semana 1)** | Aprobar e implementar el paquete de **SEO Técnico + `/gt` y `/sv` + GA4 (incluyendo `purchase` server-side) + code splitting** en Preview/Staging, verificar con QA y promover a Production. | Agente (con aprobación) | Desbloquea la indexación de +20 páginas públicas y medición fiable de ingresos. |
| **P0 (Semana 1)** | Evaluar apertura comercial del *pilot gate* (`BILLING_PILOT_GROUP_IDS=*` y `VITE_BILLING_PILOT_GROUP_IDS=*`) tras validar Revenue V1.1. | Propietario | Sin abrir el *pilot gate*, los nuevos organizadores orgánicos no podrán pagar BASIC. |
| **P1 (Semanas 1–4)** | Publicar los **8 artículos** según el calendario editorial (2/semana), enviar `sitemap.xml` actualizado y solicitar indexación en GSC de `/`, `/gt`, `/sv` y cada post nuevo. | Agente + Propietario | Captura búsquedas de nula competencia (*chamusca*, *mascón*, *cobro cuotas*) en GT y SV. |
| **P1 (Semana 2)** | Corregir `LegalPages.jsx` y `BlogPostPage.jsx` y re-solicitar revisión en AdSense (si fue rechazada) sin formatos intrusivos. | Agente (con aprobación) | Desbloquea aprobación de AdSense respetando BASIC y PLUS. |
| **P2 (Día 30)** | Revisar primeros datos reales de GSC (impresiones/clics por país) y GA4 (tasa de conversión `landing_view → group_created → begin_checkout → purchase`) para doblar apuesta en las keywords ganadoras. | InnovAI / Alfred | Optimización basada en ingresos reales cobrados. |


---

## 11. Cierre de Implementación en Preview/Staging (6 de Diciembre, 2026)

### 11.1 Verificación directa de Production (resolución de contradicción)

Verificado directamente contra Vercel CLI, bundle vivo de producción (`index-dR9iaDUw.js`) y Supabase Production (`https://iijrkeshjpjmxdsclnmo.supabase.co`):

| Ítem verificado | Resultado real en Production | Evidencia directa |
|---|---|---|
| **Deployment activo** | `dpl_DB9kv5RVy5VEsYPd86b711RJQUYz` (`fut5-organizer-ep2pbr85s`) | `vercel inspect f5manager.lat` — creado `2026-11-30 10:38:59 -0600` |
| **Commit asociado** | **`5112190`** (`fix(revenue): harden F5-AMIGO30 redemption`) | Coincide con `F5_REVENUE_LIVE_ROLLOUT.md` (líneas 102–127) y presencia de `validate_promo_code` en bundle |
| **Estado efectivo del pilot gate** | **ABIERTO (`"*"`)** | En `index-dR9iaDUw.js`: `const Yy="*".trim()` — **no existe restricción comercial** para nuevos organizadores |
| **Contratación BASIC** | **Disponible** para todos los organizadores (`PLUS_LIVE_ENABLED = false`) | Verificado sin modificar el motor de pagos |
| **Disponibilidad de `F5-AMIGO30`** | **ACTIVO y DISPONIBLE** | `POST /rest/v1/rpc/validate_promo_code` (solo lectura) → `HTTP 200 {"code":"F5-AMIGO30","valid":true,"free_days":30,"plan_tier":"basic"}` |
| **Estado de Global Ready V1 (`1beb6bd`)** | **Solo en Preview** (no desplegado en Production) | `https://f5manager.lat/api/country` → `HTTP 404` |

### 11.2 Evidencia de Google (completado en navegador autenticado del propietario)

| Plataforma | Estado final verificado | Evidencia directa |
|---|---|---|
| **Google Search Console** | ✅ **Verificada** (`sc-domain:f5manager.lat`) | Propiedad verificada automáticamente vía DNS. Sitemap `https://f5manager.lat/sitemap.xml` enviado (estado inicial tras envío: `No se ha podido obtener`; pendiente de nuevo rastreo). Inspección de `https://f5manager.lat/`: **Indexada** (`La URL está en Google`), último rastreo `30 nov 2026`, móvil OK, HTTPS OK, canonical `https://f5manager.lat/`. |
| **Google Analytics 4** | ✅ **Creada, configurada y vinculada con GSC** | Propiedad **`F5 Manager`** (`567646402`) bajo cuenta `InnovaIA` (`362980314`), zona horaria Guatemala (GMT-06:00), moneda GTQ. Flujo web **`F5 Manager Web`** (`16493405365`, `https://f5manager.lat`), **Measurement ID: `G-TL1N2B0DVE`**. Secreto Measurement Protocol `f5-webhook-live` creado y guardado exclusivamente como variable privada `--sensitive` en Vercel Preview (`GA4_API_SECRET`), junto a `GA4_MEASUREMENT_ID` y `VITE_GA4_MEASUREMENT_ID`. **Vínculo GA4 ↔ Search Console:** `VINCULACIÓN CREADA` (`6 dic 2026`). |
| **Google AdSense** | ⚠️ **`Requiere atención`** (`pub-6167628668615065`, última actualización `11 ago 2026`) | Diagnóstico definitivo del panel: (1) `Anuncios publicados por Google en pantallas sin contenido de publicadores` — **corregido en código** eliminando `adsbygoogle.js` global de `index.html` y cargándolo bajo demanda solo en `AdBanner.jsx` en páginas públicas; (2) `Contenido de bajo valor` — **atendido** con prerenderizado estático de 24 rutas + 8 artículos nuevos + formulario real en `/contacto`; (3) `ads.txt` figuraba `No encontrado` en agosto 2026 aunque hoy devuelve `HTTP 200` válido. Sin activar formatos publicitarios ni modificar BASIC/PLUS. |

### 11.3 Preview funcional y validación HTML / SEO / HTTP 404

- **Preview URL:** `https://fut5-organizer-7qzgnl915-guillermo-de-leons-projects.vercel.app`
- **Pruebas unitarias:** **326 / 326 PASSED** (29 archivos, incluyendo nueva suite [ga4-measurement.test.js](file:///Users/Macbook/Projects/fut5-organizer/frontend/src/__tests__/ga4-measurement.test.js)).
- **Prerenderizado estático:** 24 páginas HTML estáticas + `404.html` + `sitemap.xml` generados automáticamente en `npm run build` mediante [prerender-seo.mjs](file:///Users/Macbook/Projects/fut5-organizer/frontend/scripts/prerender-seo.mjs).

| Ruta en Preview | HTTP | `<title>` | `<link rel="canonical">` |
|---|---|---|---|
| `/` | **200** | `F5 Manager — Organiza tus partidos de Fútbol 5 entre amigos` | `https://f5manager.lat/` (+ 5 `hreflang` recíprocos) |
| `/gt` | **200** | `F5 Manager Guatemala — App para organizar chamuscas de Fútbol 5` | `https://f5manager.lat/gt` (+ 5 `hreflang` recíprocos) |
| `/sv` | **200** | `F5 Manager El Salvador — App para organizar mascones de Fútbol 5` | `https://f5manager.lat/sv` (+ 5 `hreflang` recíprocos) |
| `/blog` | **200** | `Blog y Guías de Fútbol 5 — F5 Manager` | `https://f5manager.lat/blog` |
| `/blog/como-organizar-chamusca-guatemala-sin-caos` | **200** | `Cómo organizar una chamusca en Guatemala sin caos en WhatsApp` | `https://f5manager.lat/blog/como-organizar-chamusca-guatemala-sin-caos` |
| `/blog/como-organizar-mascon-el-salvador-guia` | **200** | `App para organizar mascones en El Salvador sin enredos` | `https://f5manager.lat/blog/como-organizar-mascon-el-salvador-guia` |
| `/contacto` | **200** | `Contacto y Soporte — F5 Manager` | `https://f5manager.lat/contacto` (formulario real vía `/api/founder-leads`) |
| `/robots.txt`, `/sitemap.xml`, `/ads.txt`, `/api/country` | **200** | — | — |
| `/ruta-inexistente-404` | **404** | `Página no encontrada (404) — F5 Manager` | `robots: noindex, nofollow` |
| `/blog/no-existe-404` | **404** | `Página no encontrada (404) — F5 Manager` | `robots: noindex, nofollow` |

### 11.4 Comparación de rendimiento (Antes vs. Después)

| Métrica de build / carga inicial pública | Antes (Production `5112190`) | Después (Preview) | Mejora |
|---|---|---|---|
| JS monolítico de entrada (`index-*.js`) | **1,300 KB** (monolito completo) | **262.61 KB** (`80.76 KB` gzip) | **-79.8%** en entry chunk |
| Chunks pesados (`Recharts` 276 KB, `Leaflet` 150 KB, +20 páginas privadas) | Cargados en la landing pública | **Diferidos vía `React.lazy` + `manualChunks`** (0 KB en landing/blog) | **>60% menos JS inicial** en páginas SEO |
| CSS bloqueante externo (`unpkg.com/leaflet@1.9.4/dist/leaflet.css`) | Presente en `<head>` de TODAS las páginas | **Eliminado del `<head>`**; importado solo dentro de `MapPicker.jsx` | 0 peticiones externas bloqueantes en landing/blog |
| HTML inicial recibido por Googlebot | `<div id="root"></div>` vacío (3.6 KB idéntico en toda ruta) | **HTML semántico prerenderizado único por ruta** (24 rutas + `404.html`) | Indexación inmediata sin depender de JS |


---

## 12. Cierre de Production GO (7 de Diciembre, 2026)

### 12.1 Deployment activo y punto de rollback preservado

| Concepto | Valor verificado |
|---|---|
| **Deployment activo en Production** | **`dpl_FSxuzD7bRVu87JhxBMPLyX8t96Rb`** (`https://fut5-organizer-mkoq7vf4z-guillermo-de-leons-projects.vercel.app`) |
| **Dominio alias** | `https://f5manager.lat` |
| **Commit publicado** | **`94ed132`** (`fix(routing,ga4): keep /gt and /sv public without redirecting to /partidos and exclude Grupo Prueba from GA4 revenue`) |
| **Fecha de despliegue** | `2026-12-07 07:58:38 -0600` (despliegue único vía `scripts/release/deploy-production.sh 94ed132`) |
| **Punto de rollback preservado** | **`dpl_DB9kv5RVy5VEsYPd86b711RJQUYz`** (commit **`5112190`**) |
| **Pruebas unitarias en release** | **327 / 327 PASSED** (29 archivos) |
| **Variables GA4 en Production** | `VITE_GA4_MEASUREMENT_ID`, `GA4_MEASUREMENT_ID`, `GA4_API_SECRET` (`--sensitive`, exclusivamente en servidor) |

### 12.2 Verificación en vivo sobre `https://f5manager.lat`

- **Rutas HTTP 200 con `<title>`, `<link rel="canonical">` propios y `ads_head=0`:** `/`, `/gt` (`5 hreflang`), `/sv` (`5 hreflang`), `/blog`, `/blog/como-organizar-chamusca-guatemala-sin-caos`, `/blog/como-organizar-mascon-el-salvador-guia`, `/caracteristicas`, `/faq`, `/nosotros`, `/privacidad`, `/terminos`, `/contacto`, `/robots.txt`, `/sitemap.xml` (`15 xhtml:link`), `/ads.txt`, `/api/country`.
- **HTTP 404 real:** `/ruta-inexistente-404` → `HTTP 404`, `/blog/no-existe-404` → `HTTP 404` (`noindex, nofollow`).
- **Bundle y rendimiento:** `ENTRY_JS = /assets/index-D26MKQ_p.js` (**263.1 KB** vs. 1,300 KB previo; **-79.8%**).
- **Comercial y promociones intactas:** `VITE_BILLING_PILOT_GROUP_IDS = "*"` (BASIC abierto), precios vigentes en GTQ (`Q10/mes`, `Q50/mes`, `Q100/año`), sin precios USD, `F5-AMIGO30` activo y sin consumir (`HTTP 200 {"code":"F5-AMIGO30","valid":true,"free_days":30,"plan_tier":"basic"}`), motor de pagos y datos de usuarios intactos.
- **Smoke test en navegador (`https://f5manager.lat`):**
  - `/gt?utm_source=google&utm_medium=organic&utm_campaign=prod_go_verify` permaneció en `/gt` (sin redirección), mostró H1 localizado de Guatemala y disparó `gtag/js` (`200`) + `POST /g/collect` (`204`, `G-TL1N2B0DVE`, cero PII).
  - Selector regional → El Salvador (`/sv`) navegó y permaneció en `/sv` con H1 localizado de El Salvador.
  - `/login` renderizó registro/inicio de sesión con `0` scripts de `adsbygoogle.js` y sin banners publicitarios.
  - **GA4 Tiempo real (`567646402`):** confirmó tráfico real de Production (`/gt` y `/sv`).

### 12.3 Estado final de Google tras publicar en Production

1. **Google Search Console (`sc-domain:f5manager.lat`):**
   - **Sitemap definitivo (`https://f5manager.lat/sitemap.xml`):** `Estado: Correcto`, `Última lectura: 7 dic 2026`, **`Páginas descubiertas: 24`**.
   - **Indexación solicitada (`Se ha solicitado la indexación`):**
     - `https://f5manager.lat/gt`
     - `https://f5manager.lat/sv`
     - `https://f5manager.lat/blog`
     - `https://f5manager.lat/blog/como-organizar-chamusca-guatemala-sin-caos`
     - `https://f5manager.lat/blog/como-organizar-mascon-el-salvador-guia`
     - `https://f5manager.lat/caracteristicas`
2. **Google Analytics 4 (`F5 Manager` `567646402` / `G-TL1N2B0DVE`):**
   - Activo en Production, vinculado con Search Console (`VINCULACIÓN CREADA`), `purchase` server-side exclusivo para pagos LIVE acreditados excluyendo Sandbox, duplicados, promociones gratuitas y `Grupo Prueba` (`00e93596-77dd-49fc-9282-5f1c1d052cfe`).
3. **Google AdSense (`pub-6167628668615065`):**
   - Nueva revisión solicitada sin activar anuncios automáticos ni formatos intrusivos.
   - **Estado actual:** `Preparando el sitio` (*"Su sitio pronto estará listo para mostrar anuncios"*).

### 12.4 Pendientes reales post-cierre (operativos, sin urgencia técnica)

1. **Esperar revisión de Google AdSense** (`Preparando el sitio`) y confirmar resolución de `ads.txt` tras el nuevo rastreo.
2. **Monitorear indexación en Search Console** (7–14 días) y solicitar indexación de los 6 artículos restantes del calendario si Google no los indexa automáticamente vía sitemap.
3. **Observación menor en `/login`:** `GET /login` directo devolvió HTTP `404` antes de renderizar la pantalla SPA de login (no impide iniciar sesión ni registrarse y evita indexación de `/login`; si se desea `HTTP 200` limpio en `/login`, puede ajustarse en un ciclo futuro de mantenimiento).
4. **Revisar a los 30 días** impresiones/clics por país en GSC y embudo `page_view → sign_up → group_created → begin_checkout → purchase` en GA4.
