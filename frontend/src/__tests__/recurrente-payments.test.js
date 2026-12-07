/**
 * Recurrente payment engine — LOCAL SIMULATED tests (no network).
 * Recurrente and Supabase are replaced by an in-memory fake; these tests prove
 * the server logic, not a real TEST transaction.
 */
import crypto from "node:crypto";
import { describe, expect, it, beforeEach } from "vitest";
import { createCheckoutHandler } from "../../../api/subscriptions/checkout.js";
import { createWebhookHandler } from "../../../api/subscriptions/webhook.js";
import { createCancelHandler } from "../../../api/subscriptions/cancel.js";
import { createScheduleHandler } from "../../../api/subscriptions/schedule.js";
import { CATALOGS, PLANS, _resetEnvCacheForTests, currencyForMarket, priceFor, signSvixPayload, verifySvixSignature } from "../../../api/_lib/recurrente.js";
import { CATALOGS as UI_CATALOGS, PRICES } from "../billing/pricing.js";

const WHSEC = `whsec_${Buffer.from("test-signing-secret-32-bytes-long!").toString("base64")}`;
const GROUP_A = "aaaaaaaa-0000-4000-8000-000000000001";
const GROUP_B = "bbbbbbbb-0000-4000-8000-000000000002";
const ADMIN_A = "11111111-0000-4000-8000-000000000001";
const PLAYER_A = "22222222-0000-4000-8000-000000000002";
const ADMIN_B = "33333333-0000-4000-8000-000000000003";

const TEST_ENV = {
  RECURRENTE_ENV: "test",
  RECURRENTE_SECRET_KEY: "sk_test_fake",
  RECURRENTE_WEBHOOK_SECRET: WHSEC,
  VERCEL_ENV: "preview",
  SUPABASE_URL: "https://staging.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role",
};

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

function json(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

/** In-memory Recurrente + Supabase. */
function createFake({ environment = "sandbox" } = {}) {
  const db = {
    members: [
      { group_id: GROUP_A, profile_id: ADMIN_A, role: "admin", is_active: true },
      { group_id: GROUP_A, profile_id: PLAYER_A, role: "player", is_active: true },
      { group_id: GROUP_B, profile_id: ADMIN_B, role: "admin", is_active: true },
    ],
    subs: [],
    checkouts: [],
    events: new Map(),
    rpc: [],
    appliedPayments: new Set(),
  };
  const rec = { checkouts: new Map(), subscriptions: new Map(), intents: new Map(), calls: [] };
  const tokens = { "tok-admin-a": ADMIN_A, "tok-player-a": PLAYER_A, "tok-admin-b": ADMIN_B };

  async function fetchImpl(url, init = {}) {
    const u = new URL(url);
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(init.body) : undefined;

    if (u.host === "app.recurrente.com") {
      rec.calls.push({ method, path: u.pathname, headers: init.headers, body });
      if (init.headers["X-SECRET-KEY"] !== "sk_test_fake" && init.headers["X-SECRET-KEY"] !== "sk_live_fake") return json(401, {});
      if (u.pathname === "/api/test") return json(200, { environment, sandbox_id: "sbx_1" });
      if (u.pathname === "/api/checkouts" && method === "POST") {
        const id = `ch_${rec.checkouts.size + 1}`;
        const total = body.items.reduce((a, i) => a + i.amount_in_cents * (i.quantity || 1), 0);
        rec.checkouts.set(id, { id, status: "unpaid", total_in_cents: total, currency: body.items[0].currency, live_mode: environment === "live", metadata: body.metadata, payment: null });
        return json(201, { id, checkout_url: `https://app.recurrente.com/checkout-session/${id}` });
      }
      if (u.pathname === "/api/intents") return json(200, [...rec.intents.values()]);
      let m = u.pathname.match(/^\/api\/intents\/(.+)$/);
      if (m) return rec.intents.has(m[1]) ? json(200, rec.intents.get(m[1])) : json(404, {});
      m = u.pathname.match(/^\/api\/checkouts\/(.+)$/);
      if (m) return rec.checkouts.has(m[1]) ? json(200, rec.checkouts.get(m[1])) : json(404, {});
      m = u.pathname.match(/^\/api\/subscriptions\/(.+)$/);
      if (m) {
        const s = rec.subscriptions.get(m[1]);
        if (!s) return json(404, {});
        if (method === "PUT") Object.assign(s, body);
        return json(200, s);
      }
      return json(404, {});
    }

    // Supabase
    if (u.pathname === "/auth/v1/user") {
      const t = String(init.headers.Authorization).replace("Bearer ", "");
      return tokens[t] ? json(200, { id: tokens[t] }) : json(401, {});
    }
    const q = Object.fromEntries(u.searchParams);
    const eq = (k) => (q[k] || "").replace(/^eq\./, "");
    if (u.pathname === "/rest/v1/group_members") {
      return json(200, db.members.filter((r) => r.group_id === eq("group_id") && r.profile_id === eq("profile_id") && r.is_active));
    }
    if (u.pathname === "/rest/v1/group_subscriptions") {
      if (method === "PATCH") {
        const row = db.subs.find((r) => r.id === eq("id"));
        Object.assign(row, body);
        return json(200, [row]);
      }
      return json(200, db.subs.filter((r) => r.group_id === eq("group_id") && r.environment === eq("environment")));
    }
    if (u.pathname === "/rest/v1/groups") return json(200, [{ id: eq("id"), name: "Grupo" }]);
    if (u.pathname === "/rest/v1/subscription_checkouts") {
      if (method === "POST") {
        const row = { id: crypto.randomUUID(), ...body };
        db.checkouts.push(row);
        return json(201, [row]);
      }
      if (method === "PATCH") {
        const row = db.checkouts.find((r) => r.id === eq("id"));
        Object.assign(row, body);
        return json(200, [row]);
      }
      return json(200, db.checkouts.filter((r) => r.provider_checkout_id === decodeURIComponent(eq("provider_checkout_id"))));
    }
    if (u.pathname === "/rest/v1/payment_webhook_events") {
      const id = decodeURIComponent(eq("svix_id") || body?.svix_id || "");
      if (method === "GET") return json(200, db.events.has(id) ? [db.events.get(id)] : []);
      if (method === "POST") { if (!db.events.has(body.svix_id)) db.events.set(body.svix_id, { ...body, processed_at: null }); return json(201, null); }
      if (method === "PATCH") { Object.assign(db.events.get(id), body); return json(200, []); }
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      db.rpc.push({ fn, args: body });
      if (fn === "apply_verified_payment") {
        const dup = db.appliedPayments.has(body.p_provider_payment_id);
        db.appliedPayments.add(body.p_provider_payment_id);
        return json(200, { duplicate: dup, valid_until: "2027-01-01" });
      }
      return json(200, { updated: 1 });
    }
    return json(404, {});
  }
  return { db, rec, fetchImpl };
}

function signedRequest(payload, { secret = WHSEC, svixId = `msg_${crypto.randomUUID()}`, ts = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(payload);
  const sig = signSvixPayload(secret, svixId, String(ts), raw);
  return { method: "POST", headers: { "svix-id": svixId, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}` }, body: raw };
}

async function call(handler, req) {
  const res = makeRes();
  await handler(req, res);
  return res;
}

async function createCheckout(fake, { token = "tok-admin-a", groupId = GROUP_A, planTier = "basic", periodMonths = 1, method = "card", env = TEST_ENV, extra = {} } = {}) {
  const handler = createCheckoutHandler({ fetchImpl: fake.fetchImpl, env });
  return call(handler, { method: "POST", headers: { authorization: `Bearer ${token}`, host: "f5manager.lat" }, body: { groupId, planTier, periodMonths, method, ...extra } });
}

/** Simulates the customer paying the hosted checkout in Recurrente. */
function addIntent(fake, id, { checkoutId = "ch_1", subId = "su_1", amount = 1000, currency = "GTQ", status = "succeeded", legacyId = null } = {}) {
  fake.rec.intents.set(id, { id, legacy_id: legacyId, status, amount_in_cents: amount, currency, checkout: { id: checkoutId }, subscription: subId ? { id: subId } : null, details: { fee: 245 } });
}

function payCheckout(fake, checkoutId, subId = "su_1", { amount = 1000, currency = "GTQ" } = {}) {
  addIntent(fake, "in_1", { checkoutId, subId, amount, currency });
  const ch = fake.rec.checkouts.get(checkoutId);
  ch.status = "paid";
  ch.payment = { id: "pa_1", paymentable: { type: "Subscription", id: subId } };
  fake.rec.subscriptions.set(subId, { id: subId, status: "active", checkout: { id: checkoutId }, current_period_end: "2026-12-30T00:00:00Z", cancel_at_period_end: false });
}

beforeEach(() => _resetEnvCacheForTests());

describe("Svix signature", () => {
  it("accepts a correctly signed body and rejects tampering, wrong secret and stale timestamps", () => {
    const req = signedRequest({ a: 1 });
    expect(verifySvixSignature(WHSEC, req.headers, req.body).ok).toBe(true);
    expect(verifySvixSignature(WHSEC, req.headers, req.body.replace("1", "2")).ok).toBe(false);
    const other = `whsec_${Buffer.from("another-secret").toString("base64")}`;
    expect(verifySvixSignature(other, req.headers, req.body).ok).toBe(false);
    const old = signedRequest({ a: 1 }, { ts: Math.floor(Date.now() / 1000) - 3600 });
    expect(verifySvixSignature(WHSEC, old.headers, old.body).reason).toBe("timestamp_out_of_tolerance");
  });
});

describe("Environment separation", () => {
  it("refuses a LIVE key when RECURRENTE_ENV=test", async () => {
    const fake = createFake();
    const res = await createCheckout(fake, { env: { ...TEST_ENV, RECURRENTE_SECRET_KEY: "sk_live_fake" } });
    expect(res.statusCode).toBe(503);
    expect(fake.rec.calls).toHaveLength(0);
  });
  it("refuses LIVE outside Vercel Production and TEST inside Production", async () => {
    const fake = createFake({ environment: "live" });
    const live = await createCheckout(fake, { env: { ...TEST_ENV, RECURRENTE_ENV: "live", RECURRENTE_SECRET_KEY: "sk_live_fake" } });
    expect(live.statusCode).toBe(503);
    const testInProd = await createCheckout(fake, { env: { ...TEST_ENV, VERCEL_ENV: "production" } });
    expect(testInProd.statusCode).toBe(503);
  });
  it("verifies GET /api/test reports 'sandbox' before any payment operation", async () => {
    const fake = createFake({ environment: "live" }); // key says test, account says live
    const res = await createCheckout(fake);
    expect(res.statusCode).toBe(503);
    expect(fake.rec.calls.map((c) => c.path)).toEqual(["/api/test"]);
  });
});

describe("POST /api/subscriptions/checkout", () => {
  it("BASIC Q10: monthly recurring card checkout priced on the server", async () => {
    const fake = createFake();
    const res = await createCheckout(fake, { extra: { amountCents: 1 } });
    expect(res.statusCode).toBe(201);
    expect(res.body.checkoutUrl).toMatch(/^https:\/\/app\.recurrente\.com\//);
    const post = fake.rec.calls.find((c) => c.path === "/api/checkouts");
    expect(post.headers["X-SECRET-KEY"]).toBe("sk_test_fake");
    expect(post.headers["Idempotency-Key"]).toBe(fake.db.checkouts[0].id);
    expect(post.body.items[0]).toMatchObject({ amount_in_cents: 1000, currency: "GTQ", charge_type: "recurring", billing_interval: "month", billing_interval_count: 1 });
    expect(post.body.metadata).toMatchObject({ f5_checkout_id: fake.db.checkouts[0].id, group_id: GROUP_A, plan_tier: "basic", environment: "test" });
    expect(post.body.success_url).toContain("https://f5manager.lat/?billing=return");
    expect(fake.db.checkouts[0]).toMatchObject({ amount_cents: 1000, status: "pending", provider_checkout_id: "ch_1" });
  });
  it("PLUS Q50 is available in TEST and blocked in LIVE until its ad-free benefit is validated", async () => {
    const fake = createFake();
    const res = await createCheckout(fake, { planTier: "plus" });
    expect(res.statusCode).toBe(201);
    expect(fake.rec.calls.find((c) => c.path === "/api/checkouts").body.items[0].amount_in_cents).toBe(5000);
    const live = createFake({ environment: "live" });
    const blocked = await createCheckout(live, { planTier: "plus", env: { ...TEST_ENV, RECURRENTE_ENV: "live", RECURRENTE_SECRET_KEY: "sk_live_fake", VERCEL_ENV: "production", BILLING_PILOT_GROUP_IDS: "*" } });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.body.error).toMatch(/PLUS/);
    expect(live.rec.calls).toHaveLength(0);
  });
  it("players never pay: only group admins can open a checkout", async () => {
    const fake = createFake();
    expect((await createCheckout(fake, { token: "tok-player-a" })).statusCode).toBe(403);
    expect((await createCheckout(fake, { token: "bad" })).statusCode).toBe(401);
    expect(fake.rec.calls.filter((c) => c.path === "/api/checkouts")).toHaveLength(0);
  });
  it("cross-group: admin of B cannot buy for A", async () => {
    const fake = createFake();
    expect((await createCheckout(fake, { token: "tok-admin-b", groupId: GROUP_A })).statusCode).toBe(403);
  });
  it("bank transfer is one-time (user-initiated renewal) and refused in Sandbox", async () => {
    const fake = createFake();
    expect((await createCheckout(fake, { method: "bank_transfer" })).statusCode).toBe(409);
    const live = createFake({ environment: "live" });
    const res = await createCheckout(live, { method: "bank_transfer", env: { ...TEST_ENV, RECURRENTE_ENV: "live", RECURRENTE_SECRET_KEY: "sk_live_fake", VERCEL_ENV: "production", BILLING_PILOT_GROUP_IDS: GROUP_A } });
    expect(res.statusCode).toBe(201);
    const item = live.rec.calls.find((c) => c.path === "/api/checkouts").body.items[0];
    expect(item).toMatchObject({ charge_type: "one_time", payment_method_types: ["bank_transfer"], amount_in_cents: 1000 });
  });
  it("does not open a second card subscription for a group that already has one", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", valid_until: "2099-01-01", provider: "recurrente", provider_subscription_id: "su_1", cancel_at_period_end: false });
    expect((await createCheckout(fake)).statusCode).toBe(409);
    // even when the renewal was cancelled: paid days left → schedule, do not overlap
    fake.db.subs[0].cancel_at_period_end = true;
    const res = await createCheckout(fake, { periodMonths: 12 });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("paid_subscription_active");
  });
});

describe("Multi-period catalog (Revenue V1.1)", () => {
  const expected = { basic: { 1: 1000, 3: 3000, 6: 5500, 12: 10000 }, plus: { 1: 5000, 3: 15000, 6: 27500, 12: 50000 } };
  it("server catalog is the official price list and the UI copy matches it", () => {
    for (const tier of ["basic", "plus"]) expect({ ...PLANS[tier].prices }).toEqual(expected[tier]);
    expect(PRICES).toEqual(expected);
  });
  for (const [months, cents] of [[1, 1000], [3, 3000], [6, 5500], [12, 10000]]) {
    it(`BASIC ${months}m → Q${cents / 100}, recurring every ${months} month(s)`, async () => {
      const fake = createFake();
      const res = await createCheckout(fake, { periodMonths: months, extra: { amountCents: 1, amount_in_cents: 1 } });
      expect(res.statusCode).toBe(201);
      expect(res.body).toMatchObject({ amountCents: cents, periodMonths: months });
      const post = fake.rec.calls.find((c) => c.path === "/api/checkouts");
      expect(post.body.items[0]).toMatchObject({ amount_in_cents: cents, billing_interval: "month", billing_interval_count: months, charge_type: "recurring" });
      expect(post.body.metadata.period_months).toBe(String(months));
      expect(fake.db.checkouts[0]).toMatchObject({ amount_cents: cents, period_months: months });
    });
  }
  it("PLUS periods are priced on the server (TEST only)", async () => {
    const fake = createFake();
    const res = await createCheckout(fake, { planTier: "plus", periodMonths: 12 });
    expect(res.body.amountCents).toBe(50000);
  });
  it("manipulated periods / prices are rejected before touching Recurrente", async () => {
    const fake = createFake();
    for (const periodMonths of [0, 2, 24, 12.5, "12; drop", null, undefined]) {
      const r = await createCheckout(fake, { extra: { periodMonths } }); // undefined → field absent
      expect(r.statusCode).toBe(400);
    }
    expect((await createCheckout(fake, { planTier: "gold", periodMonths: 1 })).statusCode).toBe(400);
    expect(fake.rec.calls).toHaveLength(0);
  });
  it("a courtesy group can buy (courtesy is not paid time)", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "c1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", valid_until: "2099-01-01", provider: "courtesy" });
    expect((await createCheckout(fake, { periodMonths: 12 })).statusCode).toBe(201);
  });
  it("webhook rejects a checkout whose period metadata was altered", async () => {
    const fake = createFake();
    await createCheckout(fake, { periodMonths: 12 });
    addIntent(fake, "in_1", { amount: 10000 });
    payCheckout(fake, "ch_1");
    fake.rec.intents.get("in_1").amount_in_cents = 10000;
    fake.rec.checkouts.get("ch_1").metadata.period_months = "1";
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const res = await call(handler, signedRequest({ event_type: "intent.succeeded", id: "in_1", amount_in_cents: 10000, currency: "GTQ" }));
    expect(res.body.error).toBe("metadata_mismatch");
  });
  it("webhook records the provider fee and the period", async () => {
    const fake = createFake();
    await createCheckout(fake, { periodMonths: 6 });
    payCheckout(fake, "ch_1");
    fake.rec.intents.get("in_1").amount_in_cents = 5500;
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const res = await call(handler, signedRequest({ event_type: "intent.succeeded", id: "in_1", amount_in_cents: 5500, currency: "GTQ" }));
    expect(res.body).toMatchObject({ outcome: "payment_applied", periodMonths: 6 });
    expect(fake.db.rpc.find((r) => r.fn === "apply_verified_payment").args).toMatchObject({ p_amount_cents: 5500, p_provider_fee_cents: 245 });
  });
});

describe("POST /api/subscriptions/schedule (period change at end of paid period)", () => {
  function withActiveSub() {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", valid_until: "2026-12-29", period_months: 1, provider: "recurrente", provider_subscription_id: "su_1", cancel_at_period_end: false });
    fake.rec.subscriptions.set("su_1", { id: "su_1", status: "active" });
    return { fake, handler: createScheduleHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV }) };
  }
  const post = (handler, token, body) => call(handler, { method: "POST", headers: { authorization: `Bearer ${token}` }, body });
  it("schedules annual from the end date: current renewal off, no new charge now", async () => {
    const { fake, handler } = withActiveSub();
    const res = await post(handler, "tok-admin-a", { groupId: GROUP_A, periodMonths: 12 });
    expect(res.body).toMatchObject({ scheduledPeriodMonths: 12, effectiveDate: "2026-12-29", amountCents: 10000 });
    expect(fake.rec.calls.find((c) => c.method === "PUT").body).toEqual({ cancel_at_period_end: true });
    expect(fake.rec.calls.filter((c) => c.path === "/api/checkouts")).toHaveLength(0);
    expect(fake.db.subs[0]).toMatchObject({ scheduled_period_months: 12, cancel_at_period_end: true });
  });
  it("choosing the current period undoes the change and resumes renewal", async () => {
    const { fake, handler } = withActiveSub();
    await post(handler, "tok-admin-a", { groupId: GROUP_A, periodMonths: 12 });
    const res = await post(handler, "tok-admin-a", { groupId: GROUP_A, periodMonths: 1 });
    expect(res.body).toMatchObject({ scheduledPeriodMonths: null, renews: true });
    expect(fake.rec.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ cancel_at_period_end: true }, { cancel_at_period_end: false }]);
    expect(fake.db.subs[0]).toMatchObject({ scheduled_period_months: null, cancel_at_period_end: false });
  });
  it("players / other admins / invalid periods / groups without subscription are refused", async () => {
    const { handler } = withActiveSub();
    expect((await post(handler, "tok-player-a", { groupId: GROUP_A, periodMonths: 12 })).statusCode).toBe(403);
    expect((await post(handler, "tok-admin-b", { groupId: GROUP_A, periodMonths: 12 })).statusCode).toBe(403);
    expect((await post(handler, "tok-admin-a", { groupId: GROUP_A, periodMonths: 5 })).statusCode).toBe(400);
    expect((await post(handler, "tok-admin-b", { groupId: GROUP_B, periodMonths: 12 })).statusCode).toBe(404);
  });
});

describe("Pilot gate (BILLING_PILOT_GROUP_IDS)", () => {
  const LIVE = { ...TEST_ENV, RECURRENTE_ENV: "live", RECURRENTE_SECRET_KEY: "sk_live_fake", VERCEL_ENV: "production" };
  it("LIVE without allowlist: nobody can buy (fail-closed), before touching Recurrente", async () => {
    const fake = createFake({ environment: "live" });
    const res = await createCheckout(fake, { env: LIVE });
    expect(res.statusCode).toBe(403);
    expect(fake.rec.calls).toHaveLength(0);
  });
  it("LIVE with allowlist: only the pilot group can buy; other admins get 403", async () => {
    const fake = createFake({ environment: "live" });
    const env = { ...LIVE, BILLING_PILOT_GROUP_IDS: GROUP_A };
    expect((await createCheckout(fake, { env })).statusCode).toBe(201);
    expect((await createCheckout(fake, { env, token: "tok-admin-b", groupId: GROUP_B })).statusCode).toBe(403);
    expect(fake.rec.calls.filter((c) => c.path === "/api/checkouts")).toHaveLength(1);
  });
  it("'*' opens billing to every admin", async () => {
    const fake = createFake({ environment: "live" });
    const env = { ...LIVE, BILLING_PILOT_GROUP_IDS: "*" };
    expect((await createCheckout(fake, { env, token: "tok-admin-b", groupId: GROUP_B })).statusCode).toBe(201);
  });
});

describe("POST /api/subscriptions/webhook", () => {
  async function paidFlow() {
    const fake = createFake();
    await createCheckout(fake);
    payCheckout(fake, "ch_1");
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    return { fake, handler };
  }
  const succeeded = (over = {}) => ({ event_type: "intent.succeeded", type: "payment", id: "in_1", amount_in_cents: 1000, currency: "GTQ", checkout: { id: "ch_1" }, ...over });

  it("successful payment activates the group via the atomic RPC with server-verified values", async () => {
    const { fake, handler } = await paidFlow();
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.statusCode).toBe(200);
    expect(res.body.outcome).toBe("payment_applied");
    const rpc = fake.db.rpc.find((r) => r.fn === "apply_verified_payment");
    expect(rpc.args).toMatchObject({ p_checkout_id: fake.db.checkouts[0].id, p_provider_payment_id: "in_1", p_provider_subscription_id: "su_1", p_amount_cents: 1000, p_currency: "GTQ", p_period_end: "2026-12-30T00:00:00Z" });
  });

  it("forged webhook (bad signature) is rejected before touching the database", async () => {
    const { fake, handler } = await paidFlow();
    const req = signedRequest(succeeded(), { secret: `whsec_${Buffer.from("attacker").toString("base64")}` });
    const res = await call(handler, req);
    expect(res.statusCode).toBe(401);
    expect(fake.db.rpc).toHaveLength(0);
    expect(fake.db.events.size).toBe(0);
  });

  it("validly signed but unpaid checkout (declined card) does not activate", async () => {
    const fake = createFake();
    await createCheckout(fake);
    addIntent(fake, "in_1", { subId: null }); // intent exists but checkout never became paid
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.statusCode).toBe(409);
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("signed event whose payment id does not exist in Recurrente (fixture / replayed template) credits nothing", async () => {
    const { fake, handler } = await paidFlow();
    const res = await call(handler, signedRequest(succeeded({ id: "in_fixture_fake" })));
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("not_found_in_recurrente");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("intent that is not succeeded does not activate", async () => {
    const { fake, handler } = await paidFlow();
    addIntent(fake, "in_pending", { status: "pending" });
    const res = await call(handler, signedRequest(succeeded({ id: "in_pending" })));
    expect(res.body.error).toBe("intent_not_succeeded");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("transient 409 (checkout not yet paid) is retried by Svix and applied once it is paid", async () => {
    const fake = createFake();
    await createCheckout(fake);
    addIntent(fake, "in_1", { subId: null });
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const req = signedRequest(succeeded(), { svixId: "msg_retry" });
    expect((await call(handler, req)).statusCode).toBe(409);
    payCheckout(fake, "ch_1");
    const retry = await call(handler, req);
    expect(retry.statusCode).toBe(200);
    expect(retry.body.outcome).toBe("payment_applied");
  });

  it("legacy twin (payment_intent.succeeded, pa_ id) maps to the unified intent and is credited once", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.intents.get("in_1").legacy_id = "pa_legacy1";
    const unified = await call(handler, signedRequest(succeeded()));
    expect(unified.body.outcome).toBe("payment_applied");
    const legacy = await call(handler, signedRequest({ event_type: "payment_intent.succeeded", id: "pa_legacy1", amount_in_cents: 1000, currency: "GTQ", created_at: new Date().toISOString(), subscription: { id: "su_1" } }));
    expect(legacy.statusCode).toBe(200);
    expect(legacy.body.outcome).toBe("payment_already_applied");
    const calls = fake.db.rpc.filter((r) => r.fn === "apply_verified_payment");
    expect(calls.map((c) => c.args.p_provider_payment_id)).toEqual(["in_1", "in_1"]);
  });

  it("legacy event arriving first credits under the unified id; the unified event then dedups", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.intents.get("in_1").legacy_id = "pa_first";
    const legacy = await call(handler, signedRequest({ event_type: "payment_intent.succeeded", id: "pa_first", amount_in_cents: 1000, currency: "GTQ", created_at: new Date().toISOString() }));
    expect(legacy.body.outcome).toBe("payment_applied");
    const unified = await call(handler, signedRequest(succeeded()));
    expect(unified.body.outcome).toBe("payment_already_applied");
  });

  it("unresolvable legacy id is acknowledged (200) without crediting", async () => {
    const { fake, handler } = await paidFlow();
    const res = await call(handler, signedRequest({ event_type: "payment_intent.succeeded", id: "pa_unknown", created_at: new Date().toISOString() }));
    expect(res.statusCode).toBe(200);
    expect(res.body.outcome).toBe("ignored_legacy_unresolved");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("payment failed event is logged without activation", async () => {
    const { fake, handler } = await paidFlow();
    const res = await call(handler, signedRequest({ event_type: "intent.failed", id: "in_9", checkout: { id: "ch_1" }, details: { failure_reason: "card_declined" } }));
    expect(res.statusCode).toBe(200);
    expect(res.body.outcome).toBe("payment_failed");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("duplicate delivery (same svix-id) is a no-op", async () => {
    const { fake, handler } = await paidFlow();
    const req = signedRequest(succeeded(), { svixId: "msg_dup" });
    expect((await call(handler, req)).statusCode).toBe(200);
    const again = await call(handler, req);
    expect(again.body.duplicate).toBe(true);
    expect(fake.db.rpc.filter((r) => r.fn === "apply_verified_payment")).toHaveLength(1);
  });

  it("same payment re-sent under a new svix-id is credited once (DB-level idempotency)", async () => {
    const { handler } = await paidFlow();
    await call(handler, signedRequest(succeeded()));
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.body.outcome).toBe("payment_already_applied");
  });

  it("amount mismatch between Recurrente and our checkout is rejected", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.checkouts.get("ch_1").total_in_cents = 100;
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("amount_mismatch");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("signed payload claiming a different amount is rejected", async () => {
    const { fake, handler } = await paidFlow();
    const res = await call(handler, signedRequest(succeeded({ amount_in_cents: 5000 })));
    expect(res.statusCode).toBe(400);
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("metadata pointing at another group's checkout is rejected (cross-group)", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.checkouts.get("ch_1").metadata.group_id = GROUP_B;
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("metadata_mismatch");
  });

  it("LIVE object delivered to the TEST endpoint is rejected", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.checkouts.get("ch_1").live_mode = true;
    const res = await call(handler, signedRequest(succeeded()));
    expect(res.body.error).toBe("environment_mismatch");
  });

  it("payments for products not created by F5 Manager are ignored", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.checkouts.set("ch_other", { id: "ch_other", status: "paid", total_in_cents: 9900, currency: "GTQ", metadata: {} });
    addIntent(fake, "in_other", { checkoutId: "ch_other", subId: null, amount: 9900 });
    const res = await call(handler, signedRequest(succeeded({ id: "in_other", checkout: { id: "ch_other" }, amount_in_cents: 9900 })));
    expect(res.body.outcome).toBe("ignored_foreign_checkout");
    expect(fake.db.rpc).toHaveLength(0);
  });

  it("renewal: next month's charge extends to the new period end", async () => {
    const { fake, handler } = await paidFlow();
    await call(handler, signedRequest(succeeded()));
    fake.rec.subscriptions.get("su_1").current_period_end = "2027-01-30T00:00:00Z";
    addIntent(fake, "pa_2");
    const res = await call(handler, signedRequest({ event_type: "payment_intent.succeeded", id: "pa_2", amount_in_cents: 1000, currency: "GTQ", subscription: { id: "su_1" } }));
    expect(res.body.outcome).toBe("payment_applied");
    const calls = fake.db.rpc.filter((r) => r.fn === "apply_verified_payment");
    expect(calls[1].args).toMatchObject({ p_provider_payment_id: "pa_2", p_period_end: "2027-01-30T00:00:00Z" });
  });

  it("subscription.cancel / past_due are synced from the subscription fetched from Recurrente", async () => {
    const { fake, handler } = await paidFlow();
    fake.rec.subscriptions.get("su_1").status = "cancelled";
    const res = await call(handler, signedRequest({ event_type: "subscription.cancel", id: "su_1", status: "active" }));
    expect(res.body.outcome).toBe("subscription_canceled");
    fake.rec.subscriptions.get("su_1").status = "past_due";
    await call(handler, signedRequest({ event_type: "subscription.past_due", id: "su_1" }));
    const syncs = fake.db.rpc.filter((r) => r.fn === "sync_subscription_status").map((r) => r.args.p_status);
    expect(syncs).toEqual(["canceled", "past_due"]);
  });

  it("reads the raw body from the request stream (Vercel Node runtime)", async () => {
    const { fake, handler } = await paidFlow();
    const signed = signedRequest(succeeded());
    const stream = {
      method: "POST",
      headers: signed.headers,
      readable: true,
      readableEnded: false,
      async *[Symbol.asyncIterator]() { yield Buffer.from(signed.body); },
    };
    const res = await call(handler, stream);
    expect(res.statusCode).toBe(200);
    expect(fake.db.rpc).toHaveLength(1);
  });
});

describe("International Revenue V1 — BASIC in USD (El Salvador)", () => {
  const SV = { market: "SV", currency: "USD" };
  const USD_PRICES = { 1: 150, 3: 450, 6: 800, 12: 1500 };
  const GTQ_PRICES = { 1: 1000, 3: 3000, 6: 5500, 12: 10000 };

  it("server catalogs: USD $1.50/$4.50/$8/$15, GTQ unchanged, no PLUS in USD, all above Recurrente minimums", () => {
    for (const m of [1, 3, 6, 12]) {
      expect(priceFor("basic", m, "USD")).toMatchObject({ currency: "USD", amountCents: USD_PRICES[m], periodMonths: m });
      expect(priceFor("basic", m, "GTQ")).toMatchObject({ currency: "GTQ", amountCents: GTQ_PRICES[m] });
      expect(priceFor("basic", m)).toMatchObject({ currency: "GTQ", amountCents: GTQ_PRICES[m] });
      expect(priceFor("plus", m, "USD")).toBeNull();
    }
    expect(priceFor("basic", 1, "EUR")).toBeNull();
    expect(currencyForMarket("GT")).toBe("GTQ");
    expect(currencyForMarket("SV")).toBe("USD");
    expect(currencyForMarket("OTHER")).toBe("USD");
    expect(currencyForMarket("XX")).toBeNull();
    expect({ ...UI_CATALOGS.USD.basic }).toEqual(USD_PRICES);
    expect({ ...UI_CATALOGS.GTQ.basic }).toEqual({ ...CATALOGS.GTQ.basic });
    expect({ ...UI_CATALOGS.USD.basic }).toEqual({ ...CATALOGS.USD.basic });
  });

  it.each([1, 3, 6, 12])("SV %i-month: recurring USD card checkout priced on the server", async (m) => {
    const fake = createFake();
    const res = await createCheckout(fake, { periodMonths: m, extra: { ...SV, amountCents: 1 } });
    expect(res.statusCode).toBe(201);
    expect(res.body).toMatchObject({ currency: "USD", market: "SV", amountCents: USD_PRICES[m] });
    const post = fake.rec.calls.find((c) => c.path === "/api/checkouts");
    expect(post.body.items[0]).toMatchObject({ amount_in_cents: USD_PRICES[m], currency: "USD", charge_type: "recurring", billing_interval: "month", billing_interval_count: m });
    expect(post.body.metadata).toMatchObject({ currency: "USD", market: "SV", period_months: String(m) });
    expect(fake.db.checkouts[0]).toMatchObject({ amount_cents: USD_PRICES[m], currency: "USD", market: "SV" });
  });

  it("market and currency must agree; nothing reaches Recurrente otherwise", async () => {
    const fake = createFake();
    for (const extra of [{ market: "SV", currency: "GTQ" }, { market: "GT", currency: "USD" }, { market: "SV" }, { currency: "USD" }, { market: "ZZ", currency: "USD" }]) {
      const res = await createCheckout(fake, { extra });
      expect(res.statusCode).toBe(400);
      expect(res.body.code).toBe("market_currency_mismatch");
    }
    expect(fake.rec.calls).toHaveLength(0);
  });

  it("legacy request without market stays a Guatemala GTQ checkout (old clients keep working)", async () => {
    const fake = createFake();
    const res = await createCheckout(fake);
    expect(res.statusCode).toBe(201);
    expect(fake.db.checkouts[0]).toMatchObject({ currency: "GTQ", market: "GT", amount_cents: 1000 });
  });

  it("USD is card-only and PLUS is not sold in USD", async () => {
    const fake = createFake();
    const transfer = await createCheckout(fake, { method: "bank_transfer", extra: SV });
    expect(transfer.statusCode).toBe(400);
    const plus = await createCheckout(fake, { planTier: "plus", extra: SV });
    expect(plus.statusCode).toBe(400);
    expect(fake.rec.calls).toHaveLength(0);
  });

  it("never switches the currency of a group with paid time left", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", provider: "recurrente", provider_subscription_id: null, valid_until: "2999-01-01", currency: "GTQ" });
    const res = await createCheckout(fake, { extra: SV });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe("currency_locked");
    expect(fake.rec.calls).toHaveLength(0);
  });

  it("a courtesy group (e.g. F5-AMIGO30) can convert to a paid USD plan", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", provider: "courtesy", provider_subscription_id: null, valid_until: "2999-01-01", currency: "GTQ" });
    const res = await createCheckout(fake, { periodMonths: 12, extra: SV });
    expect(res.statusCode).toBe(201);
    expect(res.body.amountCents).toBe(1500);
  });

  it("schedule keeps the subscription's own currency", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", plan_tier: "basic", status: "active", provider: "recurrente", provider_subscription_id: "su_9", period_months: 1, valid_until: "2027-01-01", currency: "USD" });
    fake.rec.subscriptions.set("su_9", { id: "su_9", status: "active" });
    const handler = createScheduleHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const res = await call(handler, { method: "POST", headers: { authorization: "Bearer tok-admin-a" }, body: { groupId: GROUP_A, periodMonths: 12 } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ scheduledPeriodMonths: 12, amountCents: 1500, currency: "USD" });
  });

  async function usdPaidFlow(m = 3) {
    const fake = createFake();
    await createCheckout(fake, { periodMonths: m, extra: SV });
    payCheckout(fake, "ch_1", "su_1", { amount: USD_PRICES[m], currency: "USD" });
    return { fake, handler: createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV }) };
  }
  const usdEvent = (over = {}) => ({ event_type: "intent.succeeded", type: "payment", id: "in_1", amount_in_cents: 450, currency: "USD", checkout: { id: "ch_1" }, ...over });

  it("verified USD payment activates the group with the real currency and amount", async () => {
    const { fake, handler } = await usdPaidFlow(3);
    const res = await call(handler, signedRequest(usdEvent()));
    expect(res.statusCode).toBe(200);
    expect(res.body.outcome).toBe("payment_applied");
    const rpc = fake.db.rpc.find((r) => r.fn === "apply_verified_payment");
    expect(rpc.args).toMatchObject({ p_amount_cents: 450, p_currency: "USD", p_provider_payment_id: "in_1" });
  });

  it("a USD checkout paid in another currency (or GTQ amount) is rejected", async () => {
    const { fake, handler } = await usdPaidFlow(3);
    fake.rec.intents.get("in_1").currency = "GTQ";
    const res = await call(handler, signedRequest(usdEvent()));
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("amount_mismatch");
    expect(fake.db.rpc.find((r) => r.fn === "apply_verified_payment")).toBeUndefined();
  });

  it("a GTQ checkout cannot be credited by a USD payment", async () => {
    const fake = createFake();
    await createCheckout(fake);
    payCheckout(fake, "ch_1", "su_1", { amount: 1000, currency: "USD" });
    const handler = createWebhookHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const res = await call(handler, signedRequest(usdEvent({ amount_in_cents: 1000 })));
    expect(res.statusCode).toBe(400);
    expect(fake.db.rpc.find((r) => r.fn === "apply_verified_payment")).toBeUndefined();
  });

  it("duplicate USD delivery credits once", async () => {
    const { fake, handler } = await usdPaidFlow(3);
    await call(handler, signedRequest(usdEvent()));
    const again = await call(handler, signedRequest(usdEvent()));
    expect(again.body.outcome).toBe("payment_already_applied");
  });
});

describe("POST /api/subscriptions/cancel", () => {
  it("schedules cancellation at period end in Recurrente; non-admins are refused", async () => {
    const fake = createFake();
    fake.db.subs.push({ id: "s1", group_id: GROUP_A, environment: "test", provider_subscription_id: "su_1", status: "active" });
    fake.rec.subscriptions.set("su_1", { id: "su_1", status: "active" });
    const handler = createCancelHandler({ fetchImpl: fake.fetchImpl, env: TEST_ENV });
    const denied = await call(handler, { method: "POST", headers: { authorization: "Bearer tok-player-a" }, body: { groupId: GROUP_A } });
    expect(denied.statusCode).toBe(403);
    const ok = await call(handler, { method: "POST", headers: { authorization: "Bearer tok-admin-a" }, body: { groupId: GROUP_A } });
    expect(ok.statusCode).toBe(200);
    const put = fake.rec.calls.find((c) => c.method === "PUT");
    expect(put).toMatchObject({ path: "/api/subscriptions/su_1", body: { cancel_at_period_end: true } });
    expect(fake.db.subs[0].cancel_at_period_end).toBe(true);
  });
});
