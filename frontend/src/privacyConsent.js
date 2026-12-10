/**
 * F5 Manager — Consentimiento granular (Analítica GA4 + Publicidad Meta Pixel/CAPI).
 *
 * - Analítica (f5_analytics_consent) y Publicidad (f5_marketing_consent) son independientes.
 * - Meta Pixel y CAPI permanecen bloqueados hasta obtener consentimiento afirmativo ("granted").
 * - Rechazar o no decidir nunca bloquea el registro, uso deportivo ni pago.
 */
import { initGa4 } from "./ga4.js";
import { initMetaPixel, revokeMetaConsent, trackMetaPageView } from "./metaPixel.js";

const ANALYTICS_KEY = "f5_analytics_consent";
const MARKETING_KEY = "f5_marketing_consent";
const DECIDED_KEY = "f5_consent_decided";

export const CONSENT_CHANGED_EVENT = "f5:consent-changed";
export const OPEN_PREFERENCES_EVENT = "f5:open-consent-preferences";

function safeGet(key) {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

function emit(name) {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  try {
    window.dispatchEvent(new CustomEvent(name));
  } catch {
    // ignore
  }
}

export function getConsentState() {
  const rawAnalytics = safeGet(ANALYTICS_KEY);
  const rawMarketing = safeGet(MARKETING_KEY);
  const decided = safeGet(DECIDED_KEY) === "1" || rawMarketing === "granted" || rawMarketing === "denied";
  return {
    decided,
    analytics: rawAnalytics !== "denied",
    marketing: rawMarketing === "granted",
    analyticsExplicit: rawAnalytics === "granted" ? "granted" : rawAnalytics === "denied" ? "denied" : "unset",
    marketingExplicit: rawMarketing === "granted" ? "granted" : rawMarketing === "denied" ? "denied" : "unset",
  };
}

export function saveConsentPreferences({ analytics, marketing } = {}) {
  const analyticsVal = analytics === false ? "denied" : "granted";
  const marketingVal = marketing === true ? "granted" : "denied";

  safeSet(ANALYTICS_KEY, analyticsVal);
  safeSet(MARKETING_KEY, marketingVal);
  safeSet(DECIDED_KEY, "1");

  if (analyticsVal === "granted") {
    initGa4();
  }

  if (marketingVal === "granted") {
    initMetaPixel();
    if (typeof window !== "undefined") {
      trackMetaPageView(window.location.pathname || "/");
    }
  } else {
    revokeMetaConsent();
  }

  emit(CONSENT_CHANGED_EVENT);
  return getConsentState();
}

export function acceptAllConsent() {
  return saveConsentPreferences({ analytics: true, marketing: true });
}

export function rejectNonEssentialConsent() {
  return saveConsentPreferences({ analytics: false, marketing: false });
}

export function openConsentPreferences() {
  emit(OPEN_PREFERENCES_EVENT);
}
