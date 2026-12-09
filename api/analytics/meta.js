/**
 * POST /api/analytics/meta — Server-side Meta Conversions API relay.
 *
 * Solo acepta eventos de embudo permitidos desde navegador (PageView,
 * CompleteRegistration, CreateGroup, InitiateCheckout) con el mismo event_id
 * usado en fbq() para deduplicación navegador ↔ servidor.
 *
 * Protecciones contra abuso y eventos falsificados:
 *  - Purchase NO está permitido desde el cliente (solo webhook verificado de Recurrente).
 *  - Validación de Origin permitido cuando está presente.
 *  - Rate limiting por IP (Supabase consume_public_rate_limit + fallback en memoria).
 *  - Validación estricta de event_id, event_source_url y payload comercial.
 */
import crypto from "node:crypto";
import { cleanFbc, cleanFbp, sendMetaCapiEvent } from "../_lib/metaCapi.js";

const MAX_BODY_BYTES = 4096;

const ALLOWED_CLIENT_META_EVENTS = new Set([
  "PageView",
  "CompleteRegistration",
  "CreateGroup",
  "InitiateCheckout",
]);

const ALLOWED_CUSTOM_KEYS = new Set([
  "currency",
  "value",
  "content_type",
  "content_ids",
  "num_items",
  "status",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
]);

const UTM_ONLY_KEYS = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]);
const ALLOWED_CURRENCIES = new Set(["GTQ", "USD"]);

const EVENT_ID_RE = /^[a-zA-Z0-9_.:-]{1,120}$/;
const EMAIL_PATTERN_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_PATTERN_RE = /\+?\d[\d\s\-()]{6,}\d/;

const DEFAULT_RATE_LIMIT = {
  windowSeconds: 600,
  maxPerIp: 120,
};

const memoryRateBuckets = new Map();

function isAllowedHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return (
    h === "f5manager.lat" ||
    h === "www.f5manager.lat" ||
    h.endsWith(".vercel.app") ||
    h === "localhost" ||
    h === "127.0.0.1"
  );
}

function isAllowedOrigin(req) {
  const origin = req.headers?.origin || req.headers?.Origin || "";
  if (!origin || typeof origin !== "string") return true;
  try {
    const u = new URL(origin.trim());
    return isAllowedHost(u.hostname);
  } catch {
    return false;
  }
}

function extractClientIp(req) {
  const fwd = req.headers?.["x-forwarded-for"] || req.headers?.["X-Forwarded-For"] || "";
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  const realIp = req.headers?.["x-real-ip"] || req.headers?.["X-Real-Ip"] || "";
  if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || "";
}

function extractUserAgent(req) {
  const ua = req.headers?.["user-agent"] || req.headers?.["User-Agent"] || "";
  return typeof ua === "string" ? ua.trim().slice(0, 300) : "";
}

function parseJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeSourceUrl(raw) {
  if (typeof raw !== "string") return "https://f5manager.lat/";
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return "https://f5manager.lat/";
  try {
    const u = new URL(trimmed);
    if (!isAllowedHost(u.hostname)) return "https://f5manager.lat/";
    return `${u.origin}${u.pathname}`.slice(0, 500);
  } catch {
    return "https://f5manager.lat/";
  }
}

function sanitizeCustomData(input, eventName) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(input)) {
    if (!ALLOWED_CUSTOM_KEYS.has(key)) continue;
    if (eventName === "PageView" && !UTM_ONLY_KEYS.has(key)) continue;
    if (value === null || value === undefined) continue;
    if (key === "content_ids" && Array.isArray(value)) {
      const ids = value
        .slice(0, 5)
        .map((v) => (typeof v === "string" ? v.trim().slice(0, 48) : ""))
        .filter((v) => v && !EMAIL_PATTERN_RE.test(v) && !PHONE_PATTERN_RE.test(v));
      if (ids.length) clean.content_ids = ids;
      continue;
    }
    if (typeof value === "boolean" || typeof value === "number") {
      if (typeof value === "number" && !Number.isFinite(value)) continue;
      clean[key] = value;
    } else if (typeof value === "string") {
      const trimmed = value.trim().slice(0, 80);
      if (!trimmed || EMAIL_PATTERN_RE.test(trimmed) || PHONE_PATTERN_RE.test(trimmed)) continue;
      clean[key] = trimmed;
    }
  }
  return clean;
}

function checkMemoryRateLimit(ipKey, limit, windowSeconds) {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  let entry = memoryRateBuckets.get(ipKey);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    memoryRateBuckets.set(ipKey, entry);
  }
  entry.count += 1;
  if (memoryRateBuckets.size > 2000) {
    for (const [k, v] of memoryRateBuckets) {
      if (now >= v.resetAt) memoryRateBuckets.delete(k);
    }
  }
  return {
    allowed: entry.count <= limit,
    retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

export function createMetaCapiHandler({
  fetchImpl = globalThis.fetch,
  env = process.env,
  rateLimit = DEFAULT_RATE_LIMIT,
} = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader?.("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    if (!isAllowedOrigin(req)) {
      return res.status(403).json({ error: "Origen no permitido." });
    }

    const rawBody = parseJsonBody(req);
    if (!rawBody) {
      return res.status(400).json({ error: "Cuerpo JSON inválido." });
    }

    const serializedSize = Buffer.byteLength(JSON.stringify(rawBody), "utf8");
    if (serializedSize > MAX_BODY_BYTES) {
      return res.status(413).json({ error: "Payload demasiado grande." });
    }

    const eventName = typeof rawBody.event_name === "string" ? rawBody.event_name.trim() : "";
    if (!ALLOWED_CLIENT_META_EVENTS.has(eventName)) {
      return res.status(400).json({ error: "Evento no permitido." });
    }

    const eventId = typeof rawBody.event_id === "string" ? rawBody.event_id.trim() : "";
    if (!EVENT_ID_RE.test(eventId)) {
      return res.status(400).json({ error: "event_id inválido." });
    }

    const customData = sanitizeCustomData(rawBody.custom_data, eventName);
    if (eventName === "InitiateCheckout") {
      const curr = String(customData.currency || "").toUpperCase();
      const val = Number(customData.value);
      if (!ALLOWED_CURRENCIES.has(curr) || !Number.isFinite(val) || val <= 0) {
        return res.status(400).json({ error: "Datos de checkout inválidos." });
      }
      customData.currency = curr;
    }

    const clientIp = extractClientIp(req);
    const ipHash = crypto
      .createHash("sha256")
      .update(`meta-ip:${clientIp || "unknown"}`)
      .digest("hex")
      .slice(0, 32);

    const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
    const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (supabaseUrl && supabaseServiceKey) {
      try {
        const rateRes = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/consume_public_rate_limit`, {
          method: "POST",
          headers: {
            apikey: supabaseServiceKey,
            Authorization: `Bearer ${supabaseServiceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            p_scope_key: `meta_ip:${ipHash}`,
            p_limit: rateLimit.maxPerIp,
            p_window_seconds: rateLimit.windowSeconds,
          }),
        });
        if (rateRes.ok) {
          const rows = await rateRes.json();
          const row = Array.isArray(rows) ? rows[0] : rows;
          if (row && row.allowed === false) {
            res.setHeader?.("Retry-After", String(Math.max(1, Number(row.retry_after_sec || 60))));
            return res.status(429).json({ error: "Límite de eventos excedido." });
          }
        }
      } catch {
        // Fallback to in-memory limiter if RPC is unreachable
      }
    }

    const memCheck = checkMemoryRateLimit(ipHash, rateLimit.maxPerIp, rateLimit.windowSeconds);
    if (!memCheck.allowed) {
      res.setHeader?.("Retry-After", String(memCheck.retryAfter));
      return res.status(429).json({ error: "Límite de eventos excedido." });
    }

    const clientUa = extractUserAgent(req);
    const fbc = cleanFbc(rawBody.fbc || "");
    const fbp = cleanFbp(rawBody.fbp || "");
    const eventSourceUrl = sanitizeSourceUrl(rawBody.event_source_url);

    const result = await sendMetaCapiEvent({
      env,
      fetchImpl,
      eventName,
      eventId,
      eventSourceUrl,
      userData: {
        ...(clientIp ? { client_ip_address: clientIp } : {}),
        ...(clientUa ? { client_user_agent: clientUa } : {}),
        ...(fbc ? { fbc } : {}),
        ...(fbp ? { fbp } : {}),
      },
      customData,
    });

    if (!result.sent && result.reason === "meta_not_configured") {
      return res.status(200).json({ ok: true, skipped: true, reason: result.reason });
    }
    return res.status(200).json({ ok: Boolean(result.sent), ...(result.reason ? { reason: result.reason } : {}) });
  };
}

export default createMetaCapiHandler();
