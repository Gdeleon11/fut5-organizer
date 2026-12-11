/**
 * F5 Manager — Meta Pixel + CAPI browser client.
 *
 * - Carga fbevents.js solo si VITE_META_PIXEL_ID está definido (numérico 10-22 dígitos).
 * - Desactiva pushState automático de fbevents.js para evitar PageViews duplicados en SPA.
 * - Preserva atribución fbclid → _fbc y _fbp (cookies first-party + storage) salvo opt-out explícito (f5_marketing_consent === "denied").
 * - Envía eventos al navegador (fbq) y al relay CAPI (/api/analytics/meta) con el mismo event_id, fbc y fbp.
 * - Nunca envía PII ni información deportiva. Purchase solo se emite desde el webhook LIVE.
 */
import { getStoredUtmParams } from "./ga4.js";

const DEFAULT_PIXEL_ID = String(import.meta.env.VITE_META_PIXEL_ID || "").trim();
const META_ENDPOINT = "/api/analytics/meta";
const META_ATTR_SESSION_KEY = "f5_meta_attribution";
const META_ATTR_PERSIST_KEY = "f5_meta_attribution_v1";
const META_ATTR_TTL_MS = 30 * 24 * 3600 * 1000;

const PIXEL_ID_RE = /^\d{10,22}$/;
const FBCLID_RE = /^[A-Za-z0-9._-]{1,220}$/;
const FBC_RE = /^fb\.\d+\.\d+\.[A-Za-z0-9._-]{1,220}$/;
const FBP_RE = /^fb\.\d+\.\d+\.\d{1,32}$/;
const EVENT_ID_RE = /^[a-zA-Z0-9_.:-]{1,120}$/;

const STANDARD_EVENTS = new Set(["PageView", "CompleteRegistration", "InitiateCheckout"]);
const CUSTOM_EVENTS = new Set(["CreateGroup"]);
const ALLOWED_META_EVENTS = new Set([...STANDARD_EVENTS, ...CUSTOM_EVENTS]);

let pixelIdOverride = null;
let initialized = false;
let lastPageViewPath = null;

function activePixelId() {
  return pixelIdOverride !== null ? pixelIdOverride : DEFAULT_PIXEL_ID;
}

export function hasMarketingConsent() {
  if (typeof window === "undefined") return false;
  try {
    if (window.localStorage.getItem("f5_ad_consent") === "denied") return false;
    return window.localStorage.getItem("f5_marketing_consent") !== "denied";
  } catch {
    return true;
  }
}

export function revokeMetaConsent() {
  initialized = false;
  lastPageViewPath = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(META_ATTR_SESSION_KEY);
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(META_ATTR_PERSIST_KEY);
  } catch {
    // ignore
  }
  expireFirstPartyCookie("_fbc");
  expireFirstPartyCookie("_fbp");
  if (typeof window.fbq === "function") {
    try {
      window.fbq("consent", "revoke");
    } catch {
      // ignore
    }
  }
}
export function isMetaPixelConfigured() {
  return PIXEL_ID_RE.test(activePixelId());
}

export function _setMetaPixelIdForTests(id) {
  pixelIdOverride = id === undefined ? null : String(id || "").trim();
}

export function _resetMetaPixelForTests() {
  pixelIdOverride = null;
  initialized = false;
  lastPageViewPath = null;
}

function generateEventId(prefix = "ev") {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readCookie(name) {
  if (typeof document === "undefined") return "";
  try {
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
    }
  } catch {
    // ignore cookie errors
  }
  return "";
}

const COOKIE_MAX_AGE_SEC = 90 * 24 * 3600;

function writeFirstPartyCookie(name, value, maxAgeSeconds = COOKIE_MAX_AGE_SEC) {
  if (typeof document === "undefined" || !name || !value) return;
  try {
    const secure = typeof window !== "undefined" && window.location?.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${secure}`;
  } catch {
    // ignore cookie errors
  }
}

function expireFirstPartyCookie(name) {
  if (typeof document === "undefined" || !name) return;
  try {
    document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
}

function generateFbp() {
  let randNum = 0;
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      randNum = 1000000000 + (arr[0] % 9000000000);
    }
  } catch {
    // fallback below
  }
  if (!randNum) {
    randNum = Math.floor(1000000000 + Math.random() * 9000000000);
  }
  return `fb.1.${Date.now()}.${randNum}`;
}

function readPersistedMetaAttr() {
  const out = {};
  try {
    const sess = window.sessionStorage.getItem(META_ATTR_SESSION_KEY);
    if (sess) {
      const parsed = JSON.parse(sess);
      if (parsed?.fbc && FBC_RE.test(parsed.fbc)) out.fbc = parsed.fbc;
      if (parsed?.fbp && FBP_RE.test(parsed.fbp)) out.fbp = parsed.fbp;
    }
  } catch {
    // ignore
  }
  try {
    const raw = window.localStorage.getItem(META_ATTR_PERSIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() - Number(parsed.at) < META_ATTR_TTL_MS) {
        if (!out.fbc && parsed?.fbc && FBC_RE.test(parsed.fbc)) out.fbc = parsed.fbc;
        if (!out.fbp && parsed?.fbp && FBP_RE.test(parsed.fbp)) out.fbp = parsed.fbp;
      } else {
        window.localStorage.removeItem(META_ATTR_PERSIST_KEY);
      }
    }
  } catch {
    // ignore
  }
  return out;
}

function persistMetaAttr(partial) {
  const merged = { ...readPersistedMetaAttr(), ...partial };
  const clean = {
    ...(merged.fbc && FBC_RE.test(merged.fbc) ? { fbc: merged.fbc } : {}),
    ...(merged.fbp && FBP_RE.test(merged.fbp) ? { fbp: merged.fbp } : {}),
  };
  if (Object.keys(clean).length === 0) return;
  try {
    window.sessionStorage.setItem(META_ATTR_SESSION_KEY, JSON.stringify(clean));
  } catch {
    // ignore
  }
  try {
    window.localStorage.setItem(META_ATTR_PERSIST_KEY, JSON.stringify({ at: Date.now(), ...clean }));
  } catch {
    // ignore
  }
}

function ensureFbp() {
  if (typeof window === "undefined" || !hasMarketingConsent()) return "";
  const cookieFbp = readCookie("_fbp");
  if (FBP_RE.test(cookieFbp)) {
    persistMetaAttr({ fbp: cookieFbp });
    return cookieFbp;
  }
  const persisted = readPersistedMetaAttr().fbp;
  if (persisted && FBP_RE.test(persisted)) {
    writeFirstPartyCookie("_fbp", persisted);
    return persisted;
  }
  const created = generateFbp();
  writeFirstPartyCookie("_fbp", created);
  persistMetaAttr({ fbp: created });
  return created;
}

/** Captura fbclid de la URL actual y conserva _fbc y _fbp (cookies + storage) salvo opt-out. */
export function captureMetaAttribution() {
  if (typeof window === "undefined" || !hasMarketingConsent()) return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const fbclid = (params.get("fbclid") || "").trim();
    if (fbclid && FBCLID_RE.test(fbclid)) {
      const cookieFbc = readCookie("_fbc");
      const existing = FBC_RE.test(cookieFbc) ? cookieFbc : readPersistedMetaAttr().fbc || "";
      const fbc = existing && existing.endsWith(`.${fbclid}`) ? existing : `fb.1.${Date.now()}.${fbclid}`;
      writeFirstPartyCookie("_fbc", fbc);
      persistMetaAttr({ fbc });
    }
  } catch {
    // ignore
  }
  ensureFbp();
  return getMetaAttribution();
}

export function getMetaAttribution() {
  if (typeof window === "undefined" || !hasMarketingConsent()) return {};
  const cookieFbc = readCookie("_fbc");
  const persisted = readPersistedMetaAttr();
  const fbc = FBC_RE.test(cookieFbc) ? cookieFbc : persisted.fbc || "";
  const fbp = ensureFbp();
  return {
    ...(fbc ? { fbc } : {}),
    ...(fbp ? { fbp } : {}),
  };
}

export function initMetaPixel() {
  if (typeof window === "undefined") return false;
  captureMetaAttribution();
  if (initialized || !isMetaPixelConfigured() || !hasMarketingConsent()) return false;

  const pixelId = activePixelId();
  const hadExistingFbq = typeof window.fbq === "function";

  if (!hadExistingFbq) {
    const n = function fbqStub() {
      if (n.callMethod) {
        n.callMethod.apply(n, arguments);
      } else {
        n.queue.push(arguments);
      }
    };
    if (!window._fbq) window._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    window.fbq = n;
  } else {
    try {
      window.fbq("consent", "grant");
    } catch {
      // ignore
    }
  }
  // Controlar PageView manualmente desde useRouteSeo para evitar duplicados en SPA
  window.fbq.disablePushState = true;
  window.fbq("init", pixelId);

  if (!document.querySelector('script[src*="connect.facebook.net/en_US/fbevents.js"]')) {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }

  initialized = true;
  return true;
}

function buildSafeCustomData(customData = {}) {
  const utms = getStoredUtmParams();
  const merged = { ...utms, ...customData };
  const clean = {};
  const allowed = new Set([
    "currency",
    "value",
    "content_type",
    "content_ids",
    "num_items",
    "status",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
  ]);
  for (const [k, v] of Object.entries(merged)) {
    if (!allowed.has(k) || v === null || v === undefined) continue;
    if (k === "content_ids" && Array.isArray(v)) {
      const ids = v.slice(0, 5).map((x) => String(x || "").trim().slice(0, 48)).filter(Boolean);
      if (ids.length) clean.content_ids = ids;
    } else if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) {
      clean[k] = v;
    } else if (typeof v === "string" && v.trim()) {
      clean[k] = v.trim().slice(0, 80);
    }
  }
  return clean;
}

/**
 * Envía un evento a Meta Pixel (navegador) y a Meta CAPI (/api/analytics/meta)
 * compartiendo el mismo event_id para deduplicación.
 */
export function sendMetaEvent(eventName, customData = {}, options = {}) {
  if (typeof window === "undefined") return false;
  if (!ALLOWED_META_EVENTS.has(eventName)) return false;
  if (!isMetaPixelConfigured() || !hasMarketingConsent()) return false;
  if (!initialized) initMetaPixel();

  const rawEid = typeof options.eventId === "string" ? options.eventId.trim().replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120) : "";
  const eventId = EVENT_ID_RE.test(rawEid) ? rawEid : generateEventId("meta");
  const safeCustomData = buildSafeCustomData(customData);

  if (typeof window.fbq === "function") {
    const method = STANDARD_EVENTS.has(eventName) ? "track" : "trackCustom";
    window.fbq(method, eventName, safeCustomData, { eventID: eventId });
  }

  if (typeof fetch === "function") {
    const attr = getMetaAttribution();
    const sourcePath = options.sourcePath || window.location.pathname || "/";
    const eventSourceUrl = `${window.location.origin}${sourcePath}`;
    fetch(META_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event_name: eventName,
        event_id: eventId,
        event_source_url: eventSourceUrl,
        ...(attr.fbc ? { fbc: attr.fbc } : {}),
        ...(attr.fbp ? { fbp: attr.fbp } : {}),
        ...(Object.keys(safeCustomData).length > 0 ? { custom_data: safeCustomData } : {}),
      }),
      keepalive: true,
    }).catch(() => {
      // Fail-open: nunca bloquear la UX por fallos de CAPI.
    });
  }

  return true;
}

/** Registra PageView solo en navegación real, sin duplicados consecutivos. */
export function trackMetaPageView(path) {
  if (typeof window === "undefined") return false;
  if (!isMetaPixelConfigured() || !hasMarketingConsent()) return false;
  const cleanPath = String(path || window.location.pathname || "/").replace(/\/+$/, "") || "/";
  if (lastPageViewPath === cleanPath) return false;
  lastPageViewPath = cleanPath;
  return sendMetaEvent("PageView", {}, { eventId: generateEventId("pv"), sourcePath: cleanPath });
}

export function trackMetaInitiateCheckout({ checkoutId, currency, value, planTier = "basic", periodMonths = 1 } = {}) {
  const safeId = typeof checkoutId === "string" ? checkoutId.trim().replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 80) : "";
  const eventId = safeId ? `ic_${safeId}` : generateEventId("ic");
  return sendMetaEvent(
    "InitiateCheckout",
    {
      ...(currency ? { currency: String(currency).toUpperCase() } : {}),
      ...(Number.isFinite(Number(value)) ? { value: Number(value) } : {}),
      content_type: "product",
      content_ids: [`${String(planTier).toLowerCase()}_${Number(periodMonths) || 1}m`],
      num_items: 1,
    },
    { eventId },
  );
}
