/**
 * Onboarding UX: el recorrido jugador / organizador solo orienta la interfaz.
 * Una invitación (?group=) siempre lleva al recorrido de jugador.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getOnboardingIntent, INTENT_STORAGE_KEY, setOnboardingIntent } from "../onboardingIntent.js";
import { authErrorMessage } from "../authMessages.js";

function memStorage() {
  const mem = new Map();
  return { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { value: memStorage(), configurable: true });
  window.history.replaceState({}, "", "/login");
});

describe("onboarding intent", () => {
  it("has no intent until one is chosen", () => {
    expect(getOnboardingIntent()).toBeNull();
  });

  it("remembers the chosen intent across the email-confirmation round trip", () => {
    setOnboardingIntent("player");
    expect(window.localStorage.getItem(INTENT_STORAGE_KEY)).toBe("player");
    window.history.replaceState({}, "", "/grupos");
    expect(getOnboardingIntent()).toBe("player");
  });

  it("accepts ?perfil=organizador|jugador from campaign links", () => {
    window.history.replaceState({}, "", "/login?modo=registro&perfil=organizador&utm_source=fb");
    expect(getOnboardingIntent()).toBe("organizer");
    window.history.replaceState({}, "", "/login?perfil=jugador");
    expect(getOnboardingIntent()).toBe("player");
  });

  it("an invitation link always means the player journey", () => {
    setOnboardingIntent("organizer");
    window.history.replaceState({}, "", "/login?group=22222222-2222-4222-8222-222222222222&perfil=organizador");
    expect(getOnboardingIntent()).toBe("player");
  });

  it("ignores unknown values", () => {
    setOnboardingIntent("admin");
    expect(window.localStorage.getItem(INTENT_STORAGE_KEY)).toBeNull();
    window.history.replaceState({}, "", "/login?perfil=hacker");
    expect(getOnboardingIntent()).toBeNull();
  });
});

describe("auth messages in neutral Spanish", () => {
  it("does not use voseo", () => {
    const samples = [
      "Email not confirmed", "User already registered", "rate limit", "invalid email",
      "weak password", "refresh token", "Failed to fetch", "", "Some unexpected upstream failure",
    ].map((m) => authErrorMessage(m ? new Error(m) : null));
    for (const text of samples) {
      expect(text).not.toMatch(/\b(Probá|Revisá|Esperá|Elegí|Volvé|reenviá|intentá|Revisalo)\b/);
    }
  });
});

describe("rate-limit messages name the real cause", () => {
  it("email sending limit is not reported as the user's repeated attempts", () => {
    expect(authErrorMessage(new Error("email rate limit exceeded"))).toMatch(/Ya enviamos varios correos/);
  });
  it("per-email resend throttle asks to wait", () => {
    expect(authErrorMessage(new Error("For security purposes, you can only request this after 52 seconds."))).toMatch(/espera un minuto antes de pedir otro correo/);
  });
  it("login attempt throttling keeps the attempts message", () => {
    expect(authErrorMessage(new Error("Request rate limit reached"))).toMatch(/muchos intentos seguidos/);
  });
});
