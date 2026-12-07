import { describe, expect, it, vi } from "vitest";
import { sendVerifiedPurchaseToGa4 } from "../../../api/_lib/ga4Measurement.js";
import { getAllPrerenderRoutes, REGIONAL_HREFLANGS, resolveRouteMeta } from "../seo/routesMeta.js";
import { BLOG_POSTS } from "../blogData.js";

describe("GA4 Measurement Protocol — verified purchase only", () => {
  const baseArgs = {
    env: { GA4_MEASUREMENT_ID: "G-TEST123456", GA4_API_SECRET: "secret_xyz" },
    mode: "live",
    isDuplicate: false,
    transactionId: "in_abc123",
    amountCents: 10000,
    currency: "GTQ",
    planTier: "basic",
    periodMonths: 12,
    groupId: "11111111-2222-3333-4444-555555555555",
    metadata: { ga_client_id: "123456789.1700000000", utm_source: "google", utm_medium: "organic" },
  };

  it("sends purchase event for verified live non-duplicate payment with exact currency, value, and transaction_id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    const res = await sendVerifiedPurchaseToGa4({ ...baseArgs, fetchImpl: fetchMock });
    expect(res.sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("measurement_id=G-TEST123456");
    expect(url).toContain("api_secret=secret_xyz");
    const body = JSON.parse(init.body);
    expect(body.client_id).toBe("123456789.1700000000");
    expect(body.events[0].name).toBe("purchase");
    expect(body.events[0].params.transaction_id).toBe("in_abc123");
    expect(body.events[0].params.currency).toBe("GTQ");
    expect(body.events[0].params.value).toBe(100);
    expect(body.events[0].params.campaign_source).toBe("google");
    expect(body.events[0].params.campaign_medium).toBe("organic");
  });

  it("USD purchase (El Salvador) reports the real currency and amount, not a GTQ conversion", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    await sendVerifiedPurchaseToGa4({ ...baseArgs, amountCents: 450, currency: "USD", periodMonths: 3, fetchImpl: fetchMock });
    const params = JSON.parse(fetchMock.mock.calls[0][1].body).events[0].params;
    expect(params).toMatchObject({ currency: "USD", value: 4.5 });
    expect(params.items[0]).toMatchObject({ item_id: "basic_3m", price: 4.5 });
  });

  it("never duplicates purchase on webhook retry (isDuplicate=true)", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToGa4({ ...baseArgs, isDuplicate: true, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("duplicate_payment");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes Sandbox/test payments from revenue", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToGa4({ ...baseArgs, mode: "test", fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("non_live_environment");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes free promos or zero-amount credits from revenue", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToGa4({ ...baseArgs, amountCents: 0, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("non_positive_amount");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("excludes owner internal test group (Grupo Prueba) even on live payments", async () => {
    const fetchMock = vi.fn();
    const res = await sendVerifiedPurchaseToGa4({
      ...baseArgs,
      groupId: "00e93596-77dd-49fc-9282-5f1c1d052cfe",
      fetchImpl: fetchMock,
    });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("excluded_internal_group");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails open and never throws when GA4 network fails", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("GA4 timeout"));
    const res = await sendVerifiedPurchaseToGa4({ ...baseArgs, fetchImpl: fetchMock });
    expect(res.sent).toBe(false);
    expect(res.reason).toBe("network_or_runtime_error");
  });
});

describe("SEO routes metadata, reciprocal hreflang, and 14 blog posts", () => {
  it("defines distinct self-referencing canonicals and reciprocal hreflang for /, /gt, /sv", () => {
    const intl = resolveRouteMeta("/");
    const gt = resolveRouteMeta("/gt");
    const sv = resolveRouteMeta("/sv");

    expect(intl.canonical).toBe("https://f5manager.lat/");
    expect(gt.canonical).toBe("https://f5manager.lat/gt");
    expect(sv.canonical).toBe("https://f5manager.lat/sv");
    expect(gt.title).toContain("Guatemala");
    expect(sv.title).toContain("El Salvador");
    expect(intl.hreflangs).toEqual(REGIONAL_HREFLANGS);
    expect(gt.hreflangs).toEqual(REGIONAL_HREFLANGS);
    expect(sv.hreflangs).toEqual(REGIONAL_HREFLANGS);
  });

  it("marks private routes and unknown blog posts as noindex", () => {
    expect(resolveRouteMeta("/partidos").robots).toBe("noindex, nofollow");
    expect(resolveRouteMeta("/login").robots).toBe("noindex, nofollow");
    expect(resolveRouteMeta("/blog/no-existe-123").is404).toBe(true);
    expect(resolveRouteMeta("/blog/no-existe-123").robots).toBe("noindex, nofollow");
  });

  it("includes all 14 blog posts (6 existing + 8 new) with clean content and no raw LaTeX", () => {
    expect(BLOG_POSTS.length).toBe(14);
    for (const post of BLOG_POSTS) {
      expect(post.content).not.toContain("$v_i");
      expect(post.content).not.toContain("\\sum");
    }
    const allRoutes = getAllPrerenderRoutes();
    expect(allRoutes.length).toBeGreaterThanOrEqual(24);
  });
});
