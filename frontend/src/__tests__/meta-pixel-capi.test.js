import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { sendVerifiedPurchaseToMetaCapi } from "../../../api/_lib/metaCapi.js";
import { createMetaCapiHandler } from "../../../api/analytics/meta.js";
import {
  _resetMetaPixelForTests,
  _setMetaPixelIdForTests,
  captureMetaAttribution,
  getMetaAttribution,
  initMetaPixel,
  sendMetaEvent,
  trackMetaInitiateCheckout,
  trackMetaPageView,
} from "../metaPixel.js";
import { getCheckoutAttributionPayload } from "../ga4.js";
import { resetAnalyticsState, setEnabled, track } from "../analytics.js";

function memStorage() {
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("Meta CAPI — server-side verified Purchase", () => {
  const baseArgs = {
    env: {
      META_PIXEL_ID: "1159591033615780",
      META_CAPI_ACCESS_TOKEN: "EAAB_SECRET_TOKEN_XYZ",
      META_TEST_EVENT_CODE: "TEST99999",
    },
    mode: "live",
    isDuplicate: false,
    transactionId: "in_live_12345",
    amountCents: 10000,
    currency: "GTQ",
    planTier: "basic",
    periodMonths: 12,
    groupId: "11111111-2222-3333-4444-555555555555",
    metadata: {
      meta_consent: "granted",
      meta_fbc: "fb.1.1700000000000.IwAR123abc",
      meta_fbp: "fb.1.1700000000000.9876543210",
      meta_client_ip: "190.56.10.20",
      meta_client_ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      utm_source: "facebook",
      utm_medium: "cpc",
      utm_campaign: "gt_launch",
    },
  };

  it("sends Purchase for verified LIVE non-duplicate payment with amount, currency, unique event_id, and attribution", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const res = await sendVerifiedPurchaseToMetaCapi({ ...baseArgs, fetchImpl: fetchMock });
    expect(res.sent).toBe(true);
    expect(res.eventId).toBe("purchase_in_live_12345");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v26.0/1159591033615780/events");
    // Token must NOT appear in URL
    expect(url).not.toContain("EAAB_SECRET_TOKEN_XYZ");

    const body = JSON.parse(init.body);
    expect(body.access_token).toBe("EAAB_SECRET_TOKEN_XYZ");
    expect(body.test_event_code).toBe("TEST99999");
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      event_name: "Purchase",
      action_source: "website",
      event_id: "purchase_in_live_12345",
      user_data: {
        client_ip_address: "190.56.10.20",
        client_user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        fbc: "fb.1.1700000000000.IwAR123abc",
        fbp: "fb.1.1700000000000.9876543210",
      },
      custom_data: {
        currency: "GTQ",
        value: 100,
        content_type: "product",
        content_ids: ["basic_12m"],
        num_items: 1,
        order_id: "in_live_12345",
        utm_source: "facebook",
        utm_medium: "cpc",
        utm_campaign: "gt_launch",
      },
    });
  });

  it("excludes Sandbox/test payments from Purchase", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToMetaCapi({ ...baseArgs, mode: "test", fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("non_live_environment");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes duplicate webhook retries", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToMetaCapi({ ...baseArgs, isDuplicate: true, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("duplicate_payment");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks server-side Purchase when marketing consent was denied or absent at checkout", async () => {
    const fetchMock = vi.fn();
    const deniedRes = await sendVerifiedPurchaseToMetaCapi({
      ...baseArgs,
      metadata: { ...baseArgs.metadata, meta_consent: "denied" },
      fetchImpl: fetchMock,
    });
    expect(deniedRes.sent).toBe(false);
    expect(deniedRes.reason).toBe("marketing_consent_denied");

    const { meta_consent: _omit, ...withoutConsent } = baseArgs.metadata;
    const absentRes = await sendVerifiedPurchaseToMetaCapi({
      ...baseArgs,
      metadata: withoutConsent,
      fetchImpl: fetchMock,
    });
    expect(absentRes.sent).toBe(false);
    expect(absentRes.reason).toBe("marketing_consent_denied");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes free coupons / zero-amount payments", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToMetaCapi({ ...baseArgs, amountCents: 0, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("non_positive_amount");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks Purchase from server when marketing consent was denied (meta_consent=denied)", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToMetaCapi({
      ...baseArgs,
      metadata: { meta_consent: "denied" },
      fetchImpl: fetchMock,
    });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("marketing_consent_denied");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes internal test group even on live payments", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToMetaCapi({
      ...baseArgs,
      groupId: "00e93596-77dd-49fc-9282-5f1c1d052cfe",
      fetchImpl: fetchMock,
    });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("excluded_internal_group");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never sends test_event_code in Vercel Production even if META_TEST_EVENT_CODE is set", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    await sendVerifiedPurchaseToMetaCapi({
      ...baseArgs,
      env: { ...baseArgs.env, VERCEL_ENV: "production" },
      fetchImpl: fetchMock,
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.test_event_code).toBeUndefined();
  });

  it("fails open and never throws on network errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("Meta API timeout"));
    const res = await sendVerifiedPurchaseToMetaCapi({ ...baseArgs, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("network_or_runtime_error");
  });
});

describe("POST /api/analytics/meta — CAPI relay endpoint", () => {
  const ENV = {
    META_PIXEL_ID: "1159591033615780",
    META_CAPI_ACCESS_TOKEN: "EAAB_SERVER_ONLY",
  };

  it("rejects non-POST methods with 405", async () => {
    const handler = createMetaCapiHandler({ env: ENV, fetchImpl: vi.fn() });
    const res = makeRes();
    await handler({ method: "GET", headers: {} }, res);
    expect(res.statusCode).toBe(405);
  });

  it("rejects Purchase from browser client (400)", async () => {
    const fetchMock = vi.fn();
    const handler = createMetaCapiHandler({ env: ENV, fetchImpl: fetchMock });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: { event_name: "Purchase", event_id: "fake_1", custom_data: { value: 999 } },
      },
      res,
    );
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards allowed funnel event with same event_id, server IP/UA, and strips PII", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const handler = createMetaCapiHandler({ env: ENV, fetchImpl: fetchMock });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {
          "x-forwarded-for": "190.10.20.30, 10.0.0.1",
          "user-agent": "Mozilla/5.0 TestBrowser",
        },
        body: {
          event_name: "CompleteRegistration",
          event_id: "reg_user_abc",
          event_source_url: "https://f5manager.lat/login?token=secret",
          fbc: "fb.1.1700000000000.IwAR999",
          fbp: "fb.1.1700000000000.1234567890",
          custom_data: {
            status: true,
            utm_source: "instagram",
            email: "user@example.com",
            team_name: "Los Crack",
          },
        },
      },
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const payload = JSON.parse(fetchMock.mock.calls[0][1].body).data[0];
    expect(payload.event_name).toBe("CompleteRegistration");
    expect(payload.event_id).toBe("reg_user_abc");
    expect(payload.event_source_url).toBe("https://f5manager.lat/login");
    expect(payload.user_data).toEqual({
      client_ip_address: "190.10.20.30",
      client_user_agent: "Mozilla/5.0 TestBrowser",
      fbc: "fb.1.1700000000000.IwAR999",
      fbp: "fb.1.1700000000000.1234567890",
    });
    expect(payload.custom_data).toEqual({
      status: true,
      utm_source: "instagram",
    });
  });

  it("fails open cleanly when META_CAPI_ACCESS_TOKEN is missing", async () => {
    const fetchMock = vi.fn();
    const handler = createMetaCapiHandler({ env: { META_PIXEL_ID: "1159591033615780" }, fetchImpl: fetchMock });
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: {},
        body: { event_name: "PageView", event_id: "pv_123" },
      },
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.skipped).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects disallowed Origin (403) and invalid InitiateCheckout (400)", async () => {
    const fetchMock = vi.fn();
    const handler = createMetaCapiHandler({ env: ENV, fetchImpl: fetchMock });

    const resOrigin = makeRes();
    await handler(
      {
        method: "POST",
        headers: { origin: "https://evil-spoof.example" },
        body: { event_name: "PageView", event_id: "pv_evil" },
      },
      resOrigin,
    );
    expect(resOrigin.statusCode).toBe(403);

    const resCheckout = makeRes();
    await handler(
      {
        method: "POST",
        headers: { origin: "https://f5manager.lat" },
        body: { event_name: "InitiateCheckout", event_id: "ic_bad", custom_data: { currency: "EUR", value: -10 } },
      },
      resCheckout,
    );
    expect(resCheckout.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("enforces IP rate limit (429) against abuse", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const handler = createMetaCapiHandler({
      env: ENV,
      fetchImpl: fetchMock,
      rateLimit: { windowSeconds: 60, maxPerIp: 2 },
    });

    const req = {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.99" },
      body: { event_name: "PageView", event_id: "pv_rate" },
    };
    expect((await (async () => { const r = makeRes(); await handler(req, r); return r; })()).statusCode).toBe(200);
    expect((await (async () => { const r = makeRes(); await handler(req, r); return r; })()).statusCode).toBe(200);
    const r3 = makeRes();
    await handler(req, r3);
    expect(r3.statusCode).toBe(429);
    expect(r3.headers["Retry-After"]).toBeDefined();
  });
});

describe("Browser Meta Pixel + Attribution + Deduplication", () => {
  beforeEach(() => {
    _resetMetaPixelForTests();
    resetAnalyticsState();
    setEnabled(true);
    Object.defineProperty(window, "localStorage", { value: memStorage(), configurable: true });
    Object.defineProperty(window, "sessionStorage", { value: memStorage(), configurable: true });
    const cookieJar = new Map();
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get: () => Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join("; "),
      set: (raw) => {
        const str = String(raw || "");
        const parts = str.split(";").map((p) => p.trim());
        const first = parts[0] || "";
        const idx = first.indexOf("=");
        if (idx === -1) return;
        const k = first.slice(0, idx).trim();
        const v = first.slice(idx + 1).trim();
        if (parts.some((p) => /^max-age=0$/i.test(p))) {
          cookieJar.delete(k);
        } else {
          cookieJar.set(k, v);
        }
      },
    });
    window.history.replaceState({}, "", "/");
    delete window.fbq;
    delete window._fbq;
    _setMetaPixelIdForTests("1159591033615780");
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
  });

  afterEach(() => {
    _resetMetaPixelForTests();
    vi.restoreAllMocks();
  });

  it("activates Meta Pixel, CAPI, and _fbc/_fbp by default (opt-out model for GT/SV/LATAM) and shares identical fbc/fbp/event_id on first PageView", () => {
    window.history.replaceState({}, "", "/gt?fbclid=IwAR_default_active&utm_source=meta&utm_medium=cpc");
    const fbqCalls = [];
    window.fbq = vi.fn((...args) => fbqCalls.push(args));

    expect(initMetaPixel()).toBe(true);
    const attr = captureMetaAttribution();
    expect(attr.fbc).toMatch(/^fb\.1\.\d+\.IwAR_default_active$/);
    expect(attr.fbp).toMatch(/^fb\.1\.\d+\.\d{10}$/);
    expect(document.cookie).toContain("_fbc=");
    expect(document.cookie).toContain("_fbp=");

    expect(trackMetaPageView("/gt")).toBe(true);
    const pvFbq = fbqCalls.find((c) => c[0] === "track" && c[1] === "PageView");
    const metaFetch = global.fetch.mock.calls.find(([u]) => u === "/api/analytics/meta");
    expect(pvFbq).toBeTruthy();
    expect(metaFetch).toBeTruthy();
    const capiBody = JSON.parse(metaFetch[1].body);
    expect(capiBody.event_id).toBe(pvFbq[3].eventID);
    expect(capiBody.fbc).toBe(attr.fbc);
    expect(capiBody.fbp).toBe(attr.fbp);

    // Preserves fbc + fbp + UTMs across SPA navigation to /login (when query params are removed)
    window.history.replaceState({}, "", "/login?modo=registro");
    const checkoutAttr = getCheckoutAttributionPayload();
    expect(checkoutAttr).toMatchObject({
      utmSource: "meta",
      utmMedium: "cpc",
      fbc: attr.fbc,
      fbp: attr.fbp,
    });
  });

  it("captures fbclid -> fbc and _fbp cookie, and includes them in checkout attribution when marketing consent is granted", () => {
    window.localStorage.setItem("f5_marketing_consent", "granted");
    window.history.replaceState({}, "", "/gt?fbclid=IwAR_test_click_123&utm_source=meta");
    document.cookie = "_fbp=fb.1.1700000000000.555666777";
    const attr = captureMetaAttribution();
    expect(attr.fbc).toMatch(/^fb\.1\.\d+\.IwAR_test_click_123$/);
    expect(getMetaAttribution()).toMatchObject({
      fbc: attr.fbc,
      fbp: "fb.1.1700000000000.555666777",
    });

    const checkoutAttr = getCheckoutAttributionPayload();
    expect(checkoutAttr).toMatchObject({
      fbc: attr.fbc,
      fbp: "fb.1.1700000000000.555666777",
    });
  });

  it("respects denied marketing consent independently of GA4 consent", () => {
    window.history.replaceState({}, "", "/?utm_source=meta&fbclid=IwAR_blocked");
    window.localStorage.setItem("f5_marketing_consent", "denied");

    expect(initMetaPixel()).toBe(false);
    expect(captureMetaAttribution()).toEqual({});
    expect(trackMetaPageView("/")).toBe(false);
    expect(window.fbq).toBeUndefined();
    expect(global.fetch).not.toHaveBeenCalled();

    // GA4 UTMs still work when only marketing consent is denied, while fbc/fbp are omitted
    const checkoutAttr = getCheckoutAttributionPayload();
    expect(checkoutAttr).toMatchObject({ utmSource: "meta" });
    expect(checkoutAttr.fbc).toBeUndefined();
    expect(checkoutAttr.fbp).toBeUndefined();
  });

  it("respects independent analytics denial while still allowing granted marketing consent", () => {
    window.localStorage.setItem("f5_analytics_consent", "denied");
    window.localStorage.setItem("f5_marketing_consent", "granted");
    window.history.replaceState({}, "", "/?fbclid=IwAR_indep_ok");
    const attr = captureMetaAttribution();
    expect(attr.fbc).toMatch(/^fb\.1\.\d+\.IwAR_indep_ok$/);
    expect(initMetaPixel()).toBe(true);
    expect(trackMetaPageView("/")).toBe(true);
    const checkoutAttr = getCheckoutAttributionPayload();
    expect(checkoutAttr).toMatchObject({ fbc: attr.fbc });
    expect(checkoutAttr.utmSource).toBeUndefined();
  });

  it("disables automatic pushState and deduplicates consecutive PageViews while sharing eventID with CAPI", () => {
    window.localStorage.setItem("f5_marketing_consent", "granted");
    const fbqCalls = [];
    window.fbq = vi.fn((...args) => fbqCalls.push(args));

    expect(trackMetaPageView("/")).toBe(true);
    expect(trackMetaPageView("/")).toBe(false); // duplicate path ignored
    expect(trackMetaPageView("/gt")).toBe(true); // real navigation fires
    expect(window.fbq.disablePushState).toBe(true);

    const trackCalls = fbqCalls.filter((c) => c[0] === "track" && c[1] === "PageView");
    expect(trackCalls).toHaveLength(2);

    const metaFetchCalls = global.fetch.mock.calls.filter(([u]) => u === "/api/analytics/meta");
    expect(metaFetchCalls).toHaveLength(2);

    const body1 = JSON.parse(metaFetchCalls[0][1].body);
    const body2 = JSON.parse(metaFetchCalls[1][1].body);
    expect(body1.event_id).toBe(trackCalls[0][3].eventID);
    expect(body2.event_id).toBe(trackCalls[1][3].eventID);
    expect(body1.event_id).not.toBe(body2.event_id);
  });

  it("does NOT fire CompleteRegistration on pending signup_start, only on confirmed signup_complete", () => {
    window.localStorage.setItem("f5_marketing_consent", "granted");
    const fbqCalls = [];
    window.fbq = vi.fn((...args) => fbqCalls.push(args));

    track("signup_start", { step: "email_requested" }, { dedupe: "session" });
    expect(fbqCalls.filter((c) => c[1] === "CompleteRegistration")).toHaveLength(0);

    track("signup_complete", { mode: "email_confirmed" }, { dedupe: "user:u123" });
    const regCalls = fbqCalls.filter((c) => c[0] === "track" && c[1] === "CompleteRegistration");
    expect(regCalls).toHaveLength(1);
    expect(regCalls[0][3].eventID).toBe("reg_user:u123");

    const metaCall = global.fetch.mock.calls.find(([u]) => u === "/api/analytics/meta");
    expect(JSON.parse(metaCall[1].body)).toMatchObject({
      event_name: "CompleteRegistration",
      event_id: "reg_user:u123",
    });
  });

  it("fires CreateGroup via trackCustom and InitiateCheckout with matching event_id", () => {
    window.localStorage.setItem("f5_marketing_consent", "granted");
    const fbqCalls = [];
    window.fbq = vi.fn((...args) => fbqCalls.push(args));

    track("group_created", { source: "app" }, { dedupe: "group:g999" });
    const grpCalls = fbqCalls.filter((c) => c[0] === "trackCustom" && c[1] === "CreateGroup");
    expect(grpCalls).toHaveLength(1);
    expect(grpCalls[0][3].eventID).toBe("grp_group:g999");

    trackMetaInitiateCheckout({ checkoutId: "chk_abc", currency: "USD", value: 4.5, planTier: "basic", periodMonths: 3 });
    const icCalls = fbqCalls.filter((c) => c[0] === "track" && c[1] === "InitiateCheckout");
    expect(icCalls).toHaveLength(1);
    expect(icCalls[0][2]).toMatchObject({ currency: "USD", value: 4.5, content_ids: ["basic_3m"] });
    expect(icCalls[0][3].eventID).toBe("ic_chk_abc");
  });

  it("never allows Purchase to be fired from browser sendMetaEvent", () => {
    window.fbq = vi.fn();
    expect(sendMetaEvent("Purchase", { currency: "GTQ", value: 100 })).toBe(false);
    expect(window.fbq).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
