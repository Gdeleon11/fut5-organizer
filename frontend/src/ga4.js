/**
 * F5 Manager — Google Analytics 4 (GA4) client module.
 *
 * - Carga gtag.js solo si VITE_GA4_MEASUREMENT_ID está definido (formato G-XXXX).
 * - Preserva atribución UTM (utm_source/medium/campaign/term/content) en sessionStorage.
 * - Expone getGaClientId() opaco para enlazar purchase server-side vía Measurement Protocol.
 * - Nunca envía PII (correo, teléfono, nombre real).
 * - Respeta consentimiento analítico (f5_analytics_consent !== "denied").
 */

import { getMetaAttribution } from "./metaPixel.js";

const MEASUREMENT_ID = String(import.meta.env.VITE_GA4_MEASUREMENT_ID || "").trim();
const UTM_STORAGE_KEY = "f5_utm_attribution";
// Respaldo entre pestañas (confirmación de correo, OAuth en otra pestaña):
// la última campaña con UTMs se conserva 30 días hasta la contratación.
const UTM_PERSIST_KEY = "f5_utm_attribution_v1";
const UTM_PERSIST_TTL_MS = 30 * 24 * 3600 * 1000;

function persistUtms(found) {
  try {
    window.localStorage.setItem(UTM_PERSIST_KEY, JSON.stringify({ at: Date.now(), utms: found }));
  } catch {
    /* modo privado: solo sessionStorage */
  }
}

function readPersistedUtms() {
  try {
    const raw = window.localStorage.getItem(UTM_PERSIST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.utms || typeof parsed.utms !== "object" || !(Date.now() - Number(parsed.at) < UTM_PERSIST_TTL_MS)) {
      window.localStorage.removeItem(UTM_PERSIST_KEY);
      return null;
    }
    const clean = {};
    for (const key of UTM_KEYS) {
      const v = parsed.utms[key];
      if (typeof v === "string" && v.trim()) clean[key] = v.trim().slice(0, 64);
    }
    return Object.keys(clean).length ? clean : null;
  } catch {
    return null;
  }
}
const CLIENT_ID_STORAGE_KEY = "f5_ga_cid";
const CONSENT_STORAGE_KEY = "f5_analytics_consent";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /\+?\d[\d\s\-()]{6,}\d/;
const PII_KEY_RE = /(email|correo|mail|phone|tel|whatsapp|nombre|name|apellido|address|direccion|nit|dni|passport)/i;

let initialized = false;

export function hasAnalyticsConsent() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY) !== "denied";
  } catch {
    return true;
  }
}

export function isGa4Configured() {
  return /^G-[A-Z0-9]{4,20}$/i.test(MEASUREMENT_ID);
}

/** Captura UTMs de la URL actual y los conserva en sessionStorage durante la sesión. */
export function captureUtmParams() {
  if (typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const found = {};
    for (const key of UTM_KEYS) {
      const val = params.get(key);
      if (val && val.trim()) {
        found[key] = val.trim().slice(0, 64);
      }
    }
    if (Object.keys(found).length > 0) {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(found));
      persistUtms(found);
      return found;
    }
    const existing = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (existing) return JSON.parse(existing);
    const persisted = readPersistedUtms();
    if (persisted) {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(persisted));
      return persisted;
    }
    return {};
  } catch {
    return {};
  }
}

export function getStoredUtmParams() {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return captureUtmParams();
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Lee el client_id de la cookie _ga (GA1.1.xxx.yyy → xxx.yyy) o usa un ID anónimo estable. */
export function getGaClientId() {
  if (typeof window === "undefined") return null;
  if (!hasAnalyticsConsent()) return null;
  try {
    const match = document.cookie.match(/(?:^|;\s*)_ga=GA\d+\.\d+\.(\d+\.\d+)/);
    if (match?.[1]) return match[1];
  } catch {
    // ignore cookie read errors
  }
  try {
    const stored = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (stored && /^\d+\.\d+$/.test(stored)) return stored;
    const rand = Math.floor(100000000 + Math.random() * 900000000);
    const ts = Math.floor(Date.now() / 1000);
    const cid = `${rand}.${ts}`;
    window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, cid);
    return cid;
  } catch {
    return null;
  }
}

function sanitizeGa4Params(params = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(params)) {
    if (PII_KEY_RE.test(k)) continue;
    if (v === null || v === undefined) continue;
    if (k === "items" && Array.isArray(v)) {
      clean.items = v.slice(0, 10).map((item) => ({
        item_id: String(item.item_id || "").slice(0, 64),
        item_name: String(item.item_name || "").slice(0, 80),
        price: Number.isFinite(Number(item.price)) ? Number(item.price) : 0,
        quantity: Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 1,
      }));
      continue;
    }
    if (typeof v === "boolean" || typeof v === "number") {
      if (typeof v === "number" && !Number.isFinite(v)) continue;
      clean[k] = v;
    } else if (typeof v === "string") {
      const trimmed = v.trim().slice(0, 100);
      if (!trimmed || EMAIL_RE.test(trimmed) || PHONE_RE.test(trimmed)) continue;
      clean[k] = trimmed;
    }
  }
  return clean;
}

export function initGa4() {
  if (typeof window === "undefined") return false;
  captureUtmParams();
  if (initialized || !isGa4Configured() || !hasAnalyticsConsent()) return false;

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }
  window.gtag("js", new Date());
  window.gtag("config", MEASUREMENT_ID, {
    send_page_view: false, // controlado manualmente en SPA para evitar duplicados
    anonymize_ip: true,
    allow_google_signals: false,
  });

  if (!document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}"]`)) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
    document.head.appendChild(s);
  }

  initialized = true;
  return true;
}

export function sendGa4Event(eventName, params = {}) {
  if (typeof window === "undefined") return false;
  if (!isGa4Configured() || !hasAnalyticsConsent()) return false;
  if (!initialized) initGa4();
  if (typeof window.gtag !== "function") return false;

  const utms = getStoredUtmParams();
  const payload = sanitizeGa4Params({
    ...utms,
    ...params,
  });
  window.gtag("event", eventName, payload);
  return true;
}

export function trackGa4PageView(path, title = "") {
  if (typeof window === "undefined") return false;
  const pagePath = path || window.location.pathname || "/";
  return sendGa4Event("page_view", {
    page_path: pagePath,
    page_location: `${window.location.origin}${pagePath}`,
    ...(title ? { page_title: String(title).slice(0, 100) } : {}),
  });
}

export function getCheckoutAttributionPayload() {
  const analyticsOk = hasAnalyticsConsent();
  const metaAttr = getMetaAttribution();
  const gaClientId = analyticsOk && isGa4Configured() ? getGaClientId() : null;
  const utms = analyticsOk ? getStoredUtmParams() : {};
  if (!gaClientId && Object.keys(utms).length === 0 && !metaAttr.fbc && !metaAttr.fbp) return null;
  return {
    ...(gaClientId ? { gaClientId } : {}),
    ...(utms.utm_source ? { utmSource: utms.utm_source } : {}),
    ...(utms.utm_medium ? { utmMedium: utms.utm_medium } : {}),
    ...(utms.utm_campaign ? { utmCampaign: utms.utm_campaign } : {}),
    ...(metaAttr.fbc ? { fbc: metaAttr.fbc } : {}),
    ...(metaAttr.fbp ? { fbp: metaAttr.fbp } : {}),
  };
}
