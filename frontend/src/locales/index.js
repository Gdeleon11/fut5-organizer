/**
 * F5 Manager — Diccionario centralizado de localización comercial (v1).
 *
 * Idioma de la interfaz operativa: español neutro.
 * Expresiones comerciales localizadas por país (solo landing, contenido
 * comercial y campañas): GT=chamusca, SV=mascón, HN=potra, CR=mejenga,
 * PA=birria, MX=cascarita, Otros=partido.
 *
 * Detección de país: cabeceras de entorno de Vercel
 * (`x-vercel-ip-country` / `vercel-geo-country`), sin GPS y sin almacenar
 * direcciones IP. Selector manual con preferencia recordada en localStorage.
 * La detección automática nunca bloquea el acceso a otras regiones.
 */

/* ------------------------------------------------------------------ */
/* 1. Expresiones comerciales por país                                */
/* ------------------------------------------------------------------ */

export const COUNTRY_EXPRESSIONS = {
  GT: "chamusca",
  SV: "mascón",
  HN: "potra",
  CR: "mejenga",
  PA: "birria",
  MX: "cascarita",
};

export const DEFAULT_EXPRESSION = "partido";

export const COUNTRY_LABELS = {
  GT: "Guatemala",
  SV: "El Salvador",
  HN: "Honduras",
  CR: "Costa Rica",
  PA: "Panamá",
  MX: "México",
  OTHER: "Otro país",
};

/* ------------------------------------------------------------------ */
/* 2. País desde el entorno de Vercel (cabeceras de edge)             */
/* ------------------------------------------------------------------ */

/* Lee el país desde la cabecera que inyecta el edge de Vercel
 * (`vercel-geo-country`). No usa geolocalización GPS ni almacena
 * direcciones IP. Se consulta a través del endpoint /api/country. */
const COUNTRY_API = "/api/country";
let _detectedCountry = null;

export async function detectCountryFromHeaders() {
  if (typeof window === "undefined") return null;
  if (_detectedCountry) return _detectedCountry;
  try {
    const res = await fetch(COUNTRY_API, { cache: "no-store" });
    const data = await res.json();
    if (data && data.country) {
      _detectedCountry = String(data.country).toUpperCase();
      return _detectedCountry;
    }
  } catch {
    /* fallback silencioso */
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 3. Preferencia de país del usuario (localStorage)                  */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "f5_country";

export function getStoredCountry() {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v || null;
  } catch {
    return null;
  }
}

export function setStoredCountry(code) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* private mode: la preferencia solo dura la sesión */
  }
}

/* Resuelve el país efectivo: preferencia manual > detección Vercel > default (GT). */
export async function resolveCountry() {
  const stored = getStoredCountry();
  if (stored) return stored;
  const detected = await detectCountryFromHeaders();
  if (detected) return detected;
  return "GT";
}

/* Versión síncrona para uso inmediato (usa preferencia almacenada o GT por defecto). */
export function resolveCountrySync() {
  const stored = getStoredCountry();
  if (stored) return stored;
  return "GT";
}

/* ------------------------------------------------------------------ */
/* 4. Expresión comercial para el país resuelto                       */
/* ------------------------------------------------------------------ */

export function getCountryExpression(country) {
  const code = String(country || resolveCountrySync()).toUpperCase();
  return COUNTRY_EXPRESSIONS[code] || DEFAULT_EXPRESSION;
}

export function getCountryLabel(country) {
  const code = String(country || resolveCountrySync()).toUpperCase();
  return COUNTRY_LABELS[code] || COUNTRY_LABELS.OTHER;
}

/* ------------------------------------------------------------------ */
/* 5. Lista de países disponibles para el selector manual             */
/* ------------------------------------------------------------------ */

export const AVAILABLE_COUNTRIES = [
  { code: "GT", label: "Guatemala", expression: "chamusca" },
  { code: "SV", label: "El Salvador", expression: "mascón" },
  { code: "HN", label: "Honduras", expression: "potra" },
  { code: "CR", label: "Costa Rica", expression: "mejenga" },
  { code: "PA", label: "Panamá", expression: "birria" },
  { code: "MX", label: "México", expression: "cascarita" },
  { code: "OTHER", label: "Otro país", expression: "partido" },
];

/* ------------------------------------------------------------------ */
/* 6. Términos universales de la interfaz operativa (español neutro)  */
/* ------------------------------------------------------------------ */

export const UI = {
  appName: "F5 Manager",
  tagline: "Menos mensajes. Más fútbol.",
  match: "Partido",
  matches: "Partidos",
  group: "Grupo de fútbol",
  groups: "Grupos de fútbol",
  organizer: "Organizador",
  organizers: "Organizadores",
  players: "Jugadores",
  player: "Jugador",
  summon: "Convocatoria",
  summonVerb: "Convoca",
  createGroup: "Crear mi grupo",
  groupNamePlaceholder: "Ej. Grupo de los miércoles",
  defaultGroupName: "Mi grupo",
  defaultMatchTitle: "Partido",
  joinNotice: (name) => `Te uniste a «${name || "el grupo"}». El organizador tiene que activarte para que puedas confirmar partidos.`,
  inviteInvalid: "Ese enlace de invitación no es válido o el grupo ya no existe. Pídele al organizador un enlace nuevo, o crea tu propio grupo.",
  groupCreated: (name) => `Grupo creado. Ya eres organizador de «${name || "tu grupo"}».`,
  formErrorGroupName: "Escribe el nombre del grupo de fútbol.",
  landingHeroEyebrow: "Fútbol 5 entre amigos, organizado de verdad.",
  landingHeroTitle: "Menos mensajes. Más fútbol.",
  landingHeroSubtitle:
    "Convoca a tu grupo, confirma quién juega, arma equipos equilibrados y lleva resultados, cuotas y estadísticas desde un solo lugar. Sin perseguir respuestas entre cien mensajes de WhatsApp.",
  landingStep1Text: "Regístrate gratis y ponle nombre a tu grupo de fútbol.",
  landingBlock6Title: "Caja y cuotas",
  landingBlock6Text:
    "Organiza quién debe y registra pagos y comprobantes; no es procesamiento de pagos en línea.",
  landingBlockFeatures395: "Funcionalidades pensadas para organizadores de grupos semanales.",
  footerDescription:
    "La solución inteligente para organizadores de fútbol 5, ligas aficionadas y partidos en Latinoamérica.",
  recurringConfigSubtitle:
    "Configura tu grupo de fútbol semanal una sola vez (horizonte de 4 semanas).",
  adminPermCreateGroup: "Cambiar de grupo y crear un grupo nuevo",
  roleGroup: "Grupo",
};

/* ------------------------------------------------------------------ */
/* 7. Meta / SEO                                                      */
/* ------------------------------------------------------------------ */

export function buildMeta({ country = resolveCountrySync(), path = "/" } = {}) {
  const expression = getCountryExpression(country);
  const title = `F5 Manager — Organiza tus ${expression === "partido" ? "partidos" : expression + "s"} de Fútbol 5`;
  const description = `F5 Manager te ayuda a organizar ${expression === "partido" ? "partidos de fútbol 5" : expression + " de fútbol 5"}: convocatorias, confirmaciones, equipos equilibrados, control de cuotas, campeonatos y estadísticas.`;
  return {
    title,
    description,
    canonical: `https://f5manager.lat${path}`,
    alternateLocale: country,
    alternateExpression: expression,
  };
}
