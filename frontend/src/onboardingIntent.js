/*
 * Recorrido de alta: "player" (jugador, gratis) u "organizer" (organiza un grupo).
 * Solo orienta textos y el orden del onboarding; no cambia permisos, autenticación
 * ni facturación. Una invitación (?group=) siempre implica recorrido de jugador.
 */
import { invitedGroupId } from "./authMessages.js";

export const INTENT_STORAGE_KEY = "f5_onboarding_intent";
export const INTENTS = ["player", "organizer"];

function normalize(value) {
  const v = String(value || "").toLowerCase();
  if (v === "player" || v === "jugador") return "player";
  if (v === "organizer" || v === "organizador") return "organizer";
  return null;
}

export function getOnboardingIntent() {
  if (typeof window === "undefined") return null;
  if (invitedGroupId()) return "player";
  const fromUrl = normalize(new URLSearchParams(window.location.search).get("perfil"));
  if (fromUrl) return fromUrl;
  try {
    return normalize(window.localStorage.getItem(INTENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function setOnboardingIntent(intent) {
  const v = normalize(intent);
  if (!v || typeof window === "undefined") return;
  try { window.localStorage.setItem(INTENT_STORAGE_KEY, v); } catch {}
}
