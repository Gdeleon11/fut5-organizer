import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import PrivacyConsentBanner from "../components/PrivacyConsentBanner.jsx";
import { getConsentState, openConsentPreferences } from "../privacyConsent.js";
import { _resetMetaPixelForTests, _setMetaPixelIdForTests, hasMarketingConsent } from "../metaPixel.js";
import { hasAnalyticsConsent } from "../ga4.js";

function memStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

describe("PrivacyConsentBanner & independent preferences", () => {
  beforeEach(() => {
    _resetMetaPixelForTests();
    _setMetaPixelIdForTests("1159591033615780");
    Object.defineProperty(window, "localStorage", { value: memStorage(), configurable: true });
    Object.defineProperty(window, "sessionStorage", { value: memStorage(), configurable: true });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
  });

  afterEach(() => {
    _resetMetaPixelForTests();
    vi.restoreAllMocks();
  });

  it("enables analytics and Meta measurement by default (opt-out) and hides banner on Aceptar", () => {
    expect(hasMarketingConsent()).toBe(true);
    expect(hasAnalyticsConsent()).toBe(true);
    render(<PrivacyConsentBanner />);

    expect(screen.getByRole("button", { name: "Aceptar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Solo necesarias" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Preferencias/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aceptar" }));
    expect(hasMarketingConsent()).toBe(true);
    expect(hasAnalyticsConsent()).toBe(true);
    expect(getConsentState().decided).toBe(true);
    expect(screen.queryByRole("button", { name: "Aceptar" })).toBeNull();
  });

  it("denies both analytics and marketing when clicking Solo necesarias", () => {
    render(<PrivacyConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Solo necesarias" }));

    expect(hasMarketingConsent()).toBe(false);
    expect(hasAnalyticsConsent()).toBe(false);
    expect(getConsentState()).toMatchObject({ decided: true, analytics: false, marketing: false });
  });

  it("allows modifying preferences independently later via openConsentPreferences()", () => {
    render(<PrivacyConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Solo necesarias" }));
    expect(hasMarketingConsent()).toBe(false);
    expect(hasAnalyticsConsent()).toBe(false);

    act(() => {
      openConsentPreferences();
    });

    const analyticsToggle = screen.getByLabelText(/Analítica \(GA4\)/i);
    const marketingToggle = screen.getByLabelText(/Publicidad \(Meta\)/i);
    expect(analyticsToggle.checked).toBe(false);
    expect(marketingToggle.checked).toBe(false);

    // Enable only Analytics, keep Meta disabled
    fireEvent.click(analyticsToggle);
    fireEvent.click(screen.getByRole("button", { name: "Guardar preferencias" }));

    expect(hasAnalyticsConsent()).toBe(true);
    expect(hasMarketingConsent()).toBe(false);

    // Later enable only Meta, disable Analytics
    act(() => {
      openConsentPreferences();
    });
    fireEvent.click(screen.getByLabelText(/Analítica \(GA4\)/i));
    fireEvent.click(screen.getByLabelText(/Publicidad \(Meta\)/i));
    fireEvent.click(screen.getByRole("button", { name: "Guardar preferencias" }));

    expect(hasAnalyticsConsent()).toBe(false);
    expect(hasMarketingConsent()).toBe(true);
  });
});
