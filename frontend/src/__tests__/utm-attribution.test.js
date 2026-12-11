/**
 * UTMs survive the signup → billing journey even when it continues in another
 * tab (email confirmation, OAuth), and reach the checkout attribution payload.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { captureUtmParams, getCheckoutAttributionPayload, getStoredUtmParams } from "../ga4.js";

function memStorage() {
  const mem = new Map();
  return { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { value: memStorage(), configurable: true });
  Object.defineProperty(window, "sessionStorage", { value: memStorage(), configurable: true });
  window.history.replaceState({}, "", "/");
});

describe("UTM attribution during contracting", () => {
  it("captures UTMs from the landing URL", () => {
    window.history.replaceState({}, "", "/sv?utm_source=facebook&utm_medium=cpc&utm_campaign=sv_launch");
    expect(captureUtmParams()).toEqual({ utm_source: "facebook", utm_medium: "cpc", utm_campaign: "sv_launch" });
  });

  it("restores UTMs in a new tab (empty sessionStorage) after signup confirmation", () => {
    window.history.replaceState({}, "", "/sv?utm_source=facebook&utm_campaign=sv_launch");
    captureUtmParams();
    // new tab: fresh sessionStorage, no UTMs in the URL
    Object.defineProperty(window, "sessionStorage", { value: memStorage(), configurable: true });
    window.history.replaceState({}, "", "/grupos");
    expect(getStoredUtmParams()).toEqual({ utm_source: "facebook", utm_campaign: "sv_launch" });
    expect(getCheckoutAttributionPayload()).toMatchObject({ utmSource: "facebook", utmCampaign: "sv_launch" });
  });

  it("expired persisted UTMs (>30 days) are dropped", () => {
    window.localStorage.setItem("f5_utm_attribution_v1", JSON.stringify({ at: Date.now() - 31 * 24 * 3600 * 1000, utms: { utm_source: "old" } }));
    expect(getStoredUtmParams()).toEqual({});
    expect(window.localStorage.getItem("f5_utm_attribution_v1")).toBeNull();
  });

  it("respects denied analytics consent", () => {
    window.history.replaceState({}, "", "/?utm_source=x");
    captureUtmParams();
    window.localStorage.setItem("f5_analytics_consent", "denied");
    const attrOnlyAnalyticsDenied = getCheckoutAttributionPayload();
    expect(attrOnlyAnalyticsDenied?.utmSource).toBeUndefined();
    expect(attrOnlyAnalyticsDenied?.gaClientId).toBeUndefined();
    window.localStorage.setItem("f5_marketing_consent", "denied");
    expect(getCheckoutAttributionPayload()).toBeNull();
  });
});
