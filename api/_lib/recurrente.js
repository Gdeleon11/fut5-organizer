/**
 * F5 Manager — Recurrente server-side client (Revenue V1).
 *
 * Only server code imports this module. Secrets never reach the browser.
 *
 * Env vars (exclusively):
 *   RECURRENTE_SECRET_KEY     sk_test_… (Sandbox) or sk_live_…
 *   RECURRENTE_WEBHOOK_SECRET whsec_… (Svix signing secret of the endpoint)
 *   RECURRENTE_ENV            "test" | "live"
 * Plus the existing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
 *
 * Docs: https://docs.recurrente.com/ (auth header X-SECRET-KEY, base /api).
 */
import crypto from "node:crypto";

export const RECURRENTE_API_BASE = "https://app.recurrente.com/api";

/**
 * Server-side price catalogs (cents of each currency, per group). The client
 * only sends planTier + periodMonths + the market it confirmed; amounts are
 * never accepted from the browser. No extra discounts: these totals are the
 * whole offer.
 *
 *  - GTQ: Guatemala (unchanged since Revenue V1).
 *  - USD: international (El Salvador first). PLUS has no USD price: it is not
 *    sold internationally.
 *
 * Recurrente minimums per checkout: Q5 (500) / $1 (100) — every price clears it.
 */
export const PERIODS = Object.freeze([1, 3, 6, 12]);
export const PERIOD_LABELS = Object.freeze({ 1: "Mensual", 3: "Trimestral", 6: "Semestral", 12: "Anual" });
export const CURRENCIES = Object.freeze(["GTQ", "USD"]);
export const MIN_CHARGE_CENTS = Object.freeze({ GTQ: 500, USD: 100 });
export const CATALOGS = Object.freeze({
  GTQ: Object.freeze({
    basic: Object.freeze({ 1: 1000, 3: 3000, 6: 5500, 12: 10000 }),
    plus: Object.freeze({ 1: 5000, 3: 15000, 6: 27500, 12: 50000 }),
  }),
  USD: Object.freeze({
    basic: Object.freeze({ 1: 150, 3: 450, 6: 800, 12: 1500 }),
  }),
});
const PLAN_LABELS = Object.freeze({ basic: "BASIC", plus: "PLUS" });
/** Backwards-compatible view of the GTQ catalog. */
export const PLANS = Object.freeze({
  basic: Object.freeze({ tier: "basic", label: "BASIC", currency: "GTQ", prices: CATALOGS.GTQ.basic }),
  plus: Object.freeze({ tier: "plus", label: "PLUS", currency: "GTQ", prices: CATALOGS.GTQ.plus }),
});

/**
 * Markets the organizer can confirm. Guatemala pays in GTQ; every other market
 * pays in USD. The market is always the organizer's explicit choice, never an
 * IP guess.
 */
export const MARKET_CURRENCY = Object.freeze({ GT: "GTQ", SV: "USD", HN: "USD", CR: "USD", PA: "USD", MX: "USD", OTHER: "USD" });

export function currencyForMarket(market) {
  return MARKET_CURRENCY[String(market || "").trim().toUpperCase()] || null;
}

/** Returns { tier, label, currency, periodMonths, amountCents } or null. */
export function priceFor(planTier, periodMonths, currency = "GTQ") {
  const cur = String(currency || "").toUpperCase();
  const prices = CATALOGS[cur]?.[planTier];
  const months = Number(periodMonths);
  if (!prices || !PERIODS.includes(months) || !Number.isInteger(months)) return null;
  const amountCents = prices[months];
  if (!Number.isInteger(amountCents) || amountCents < MIN_CHARGE_CENTS[cur]) return null;
  return { tier: planTier, label: PLAN_LABELS[planTier], currency: cur, periodMonths: months, amountCents };
}

/**
 * PLUS is not sold commercially (LIVE) until its ad-free benefit is verified
 * in production. In the TEST environment it can be exercised end-to-end.
 */
export const PLUS_LIVE_ENABLED = false;

/**
 * Pilot gate (server-side). BILLING_PILOT_GROUP_IDS = comma-separated group ids,
 * or "*" for everyone. In LIVE an unset/empty value means NOBODY can buy
 * (fail-closed). In TEST an unset value leaves Sandbox QA open.
 */
export function billingAllowedForGroup(env, mode, groupId) {
  const raw = String(env.BILLING_PILOT_GROUP_IDS || "").trim();
  if (!raw) return mode === "test";
  if (raw === "*") return true;
  return raw.split(",").map((v) => v.trim().toLowerCase()).includes(String(groupId).toLowerCase());
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class RecurrenteConfigError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}

/**
 * Validates the static configuration: RECURRENTE_ENV must be explicit and the
 * key prefix must match it. LIVE keys are refused outside Vercel Production and
 * TEST keys are refused inside Production, so environments never mix.
 */
export function readRecurrenteConfig(env = process.env) {
  const mode = String(env.RECURRENTE_ENV || "").trim().toLowerCase();
  const secretKey = String(env.RECURRENTE_SECRET_KEY || "").trim();
  const webhookSecret = String(env.RECURRENTE_WEBHOOK_SECRET || "").trim();
  const vercelEnv = String(env.VERCEL_ENV || "").trim();

  if (mode !== "test" && mode !== "live") {
    throw new RecurrenteConfigError("RECURRENTE_ENV debe ser 'test' o 'live'.");
  }
  if (!secretKey) throw new RecurrenteConfigError("RECURRENTE_SECRET_KEY no configurada.");
  const expectedPrefix = mode === "test" ? "sk_test_" : "sk_live_";
  if (!secretKey.startsWith(expectedPrefix)) {
    throw new RecurrenteConfigError(
      `RECURRENTE_SECRET_KEY no corresponde a RECURRENTE_ENV=${mode} (se esperaba ${expectedPrefix}…).`,
    );
  }
  if (mode === "live" && vercelEnv !== "production") {
    throw new RecurrenteConfigError("Llaves LIVE solo se aceptan en Vercel Production.");
  }
  if (mode === "test" && vercelEnv === "production") {
    throw new RecurrenteConfigError("Llaves TEST no se aceptan en Vercel Production.");
  }
  return { mode, secretKey, webhookSecret };
}

const verifiedEnvCache = new Map(); // secretKey hash -> expiresAt
const ENV_CACHE_MS = 10 * 60 * 1000;

function keyFingerprint(secretKey) {
  return crypto.createHash("sha256").update(secretKey).digest("hex");
}

export function _resetEnvCacheForTests() {
  verifiedEnvCache.clear();
}

export function createRecurrenteClient({ secretKey, mode, fetchImpl = globalThis.fetch }) {
  async function request(method, path, { body, idempotencyKey } = {}) {
    const headers = { "X-SECRET-KEY": secretKey, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    const res = await fetchImpl(`${RECURRENTE_API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const err = new Error(data?.message || `Recurrente ${method} ${path} → ${res.status}`);
      err.status = res.status;
      err.code = data?.code || null;
      err.body = data;
      throw err;
    }
    return data;
  }

  return {
    mode,
    request,
    /**
     * Calls the official GET /api/test and checks the account environment
     * matches RECURRENTE_ENV ("sandbox" for test, "live" for live).
     */
    async verifyEnvironment() {
      const fp = keyFingerprint(secretKey);
      const cached = verifiedEnvCache.get(fp);
      if (cached && cached > Date.now()) return { cached: true };
      const info = await request("GET", "/test");
      const expected = mode === "test" ? "sandbox" : "live";
      if (info?.environment !== expected) {
        throw new RecurrenteConfigError(
          `Recurrente reporta environment='${info?.environment}', se esperaba '${expected}'.`,
        );
      }
      verifiedEnvCache.set(fp, Date.now() + ENV_CACHE_MS);
      return { cached: false, environment: info.environment, sandboxId: info.sandbox_id || null };
    },
    createCheckout(payload, idempotencyKey) {
      return request("POST", "/checkouts", { body: payload, idempotencyKey });
    },
    getCheckout(id) {
      return request("GET", `/checkouts/${encodeURIComponent(id)}`);
    },
    getIntent(id) {
      return request("GET", `/intents/${encodeURIComponent(id)}`);
    },
    /**
     * Legacy events (payment_intent.*, bank_transfer_intent.*) carry the
     * per-type id (pa_…) instead of the unified intent id (in_…). Resolve it
     * through GET /intents in a ±15 min window around the event.
     */
    async findIntentByLegacyId(legacyId, aroundIso) {
      const at = Date.parse(aroundIso || "") || Date.now();
      const q = new URLSearchParams({
        from_time: new Date(at - 15 * 60e3).toISOString(),
        until_time: new Date(at + 15 * 60e3).toISOString(),
        limit: "100",
      });
      const list = await request("GET", `/intents?${q}`);
      const items = Array.isArray(list) ? list : list?.data || [];
      return items.find((i) => i?.legacy_id === legacyId || i?.id === legacyId) || null;
    },
    getSubscription(id) {
      return request("GET", `/subscriptions/${encodeURIComponent(id)}`);
    },
    cancelSubscriptionAtPeriodEnd(id) {
      return request("PUT", `/subscriptions/${encodeURIComponent(id)}`, {
        body: { cancel_at_period_end: true },
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Svix webhook signature verification (same algorithm as the official `svix`
// library): HMAC-SHA256 over `${id}.${timestamp}.${rawBody}` keyed with the
// base64-decoded part of the `whsec_` secret; header holds "v1,<base64>" items.
// ---------------------------------------------------------------------------
export const SVIX_TOLERANCE_SECONDS = 5 * 60;

function header(headers, name) {
  if (!headers) return "";
  const v = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(v) ? String(v[0] || "") : String(v || "");
}

export function signSvixPayload(secret, svixId, timestamp, rawBody) {
  const key = Buffer.from(String(secret).replace(/^whsec_/, ""), "base64");
  return crypto.createHmac("sha256", key).update(`${svixId}.${timestamp}.${rawBody}`).digest("base64");
}

export function verifySvixSignature(secret, headers, rawBody, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret || !String(secret).startsWith("whsec_")) return { ok: false, reason: "secret_invalid" };
  const svixId = header(headers, "svix-id");
  const svixTimestamp = header(headers, "svix-timestamp");
  const svixSignature = header(headers, "svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) return { ok: false, reason: "missing_headers" };
  const ts = Number.parseInt(svixTimestamp, 10);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > SVIX_TOLERANCE_SECONDS) {
    return { ok: false, reason: "timestamp_out_of_tolerance" };
  }
  const expected = Buffer.from(signSvixPayload(secret, svixId, svixTimestamp, rawBody));
  const candidates = svixSignature
    .split(" ")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => Buffer.from(part.slice(3)));
  const match = candidates.some((c) => c.length === expected.length && crypto.timingSafeEqual(c, expected));
  return match ? { ok: true, svixId } : { ok: false, reason: "signature_mismatch" };
}

// ---------------------------------------------------------------------------
// Shared HTTP helpers for the serverless handlers
// ---------------------------------------------------------------------------
export function supabaseConfig(env = process.env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
  if (!url || !serviceKey) throw new RecurrenteConfigError("Supabase (service role) no configurado.");
  return { url, serviceKey };
}

export function createServiceRest({ url, serviceKey, fetchImpl = globalThis.fetch }) {
  const base = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  async function call(method, path, { body, prefer } = {}) {
    const headers = { ...base };
    if (prefer) headers.Prefer = prefer;
    const res = await fetchImpl(`${url}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    const text = await res.text().catch(() => "");
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      const err = new Error(`Supabase ${method} ${path} → ${res.status}`);
      err.status = res.status;
      err.body = data;
      throw err;
    }
    return data;
  }
  return {
    select: (table, query) => call("GET", `/rest/v1/${table}?${query}`),
    insert: (table, row, prefer = "return=representation") => call("POST", `/rest/v1/${table}`, { body: row, prefer }),
    update: (table, query, patch) =>
      call("PATCH", `/rest/v1/${table}?${query}`, { body: patch, prefer: "return=representation" }),
    rpc: (fn, args) => call("POST", `/rest/v1/rpc/${fn}`, { body: args }),
    async getUser(accessToken) {
      const res = await fetchImpl(`${url}/auth/v1/user`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) throw new Error(`auth ${res.status}`);
      const user = await res.json();
      return user?.id && UUID_RE.test(user.id) ? user : null;
    },
  };
}

export function bearerToken(req) {
  const raw = req.headers?.authorization || req.headers?.Authorization || "";
  const m = String(raw).match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

export function parseJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      const v = JSON.parse(req.body);
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Admin (or super_admin) with an active membership of the group. */
export async function isActiveGroupAdmin(rest, groupId, profileId) {
  const rows = await rest.select(
    "group_members",
    `select=role&group_id=eq.${groupId}&profile_id=eq.${profileId}&is_active=eq.true&limit=1`,
  );
  const role = Array.isArray(rows) && rows[0] ? rows[0].role : null;
  return role === "admin" || role === "super_admin";
}

const ALLOWED_RETURN_HOSTS = [/^f5manager\.lat$/, /^www\.f5manager\.lat$/, /\.vercel\.app$/, /^localhost(:\d+)?$/, /^127\.0\.0\.1(:\d+)?$/];

export function returnOrigin(req) {
  const host = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").split(",")[0].trim();
  if (host && ALLOWED_RETURN_HOSTS.some((re) => re.test(host))) {
    const local = /^(localhost|127\.0\.0\.1)/.test(host);
    return `${local ? "http" : "https"}://${host}`;
  }
  return "https://f5manager.lat";
}
