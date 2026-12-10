/**
 * F5 Manager — Server-side Meta Conversions API (CAPI).
 *
 * Garantías:
 *  - Secretos (META_CAPI_ACCESS_TOKEN) leídos exclusivamente desde variables privadas de servidor.
 *  - Purchase solo se dispara cuando el pago fue verificado y acreditado (live, nuevo, amount > 0, no grupo prueba).
 *  - Excluye Sandbox/test, cupones gratuitos (amount_cents <= 0) y grupos internos de prueba.
 *  - Fail-open total: un fallo o timeout de Meta Graph API NUNCA bloquea el cobro ni la UX.
 *  - Cero PII innecesaria y cero información deportiva.
 */
import crypto from "node:crypto";

const META_GRAPH_VERSION = "v26.0";
const TIMEOUT_MS = 2500;
const DEFAULT_EXCLUDED_GROUP_IDS = ["00e93596-77dd-49fc-9282-5f1c1d052cfe"];

const FBC_RE = /^fb\.\d+\.\d+\.[A-Za-z0-9._-]{1,220}$/;
const FBP_RE = /^fb\.\d+\.\d+\.\d{1,32}$/;
const PIXEL_ID_RE = /^\d{10,22}$/;
const EVENT_ID_RE = /^[a-zA-Z0-9_.:-]{1,120}$/;

function isExcludedGroup(env, groupId) {
  const gid = String(groupId || "").trim().toLowerCase();
  if (!gid) return false;
  const raw = String(env?.META_EXCLUDED_GROUP_IDS || env?.GA4_EXCLUDED_GROUP_IDS || "").trim();
  const list = raw
    ? raw.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean)
    : DEFAULT_EXCLUDED_GROUP_IDS;
  return list.includes(gid);
}

function cleanStr(val, max = 100) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

export function cleanFbc(val) {
  const s = cleanStr(val, 255);
  return FBC_RE.test(s) ? s : "";
}

export function cleanFbp(val) {
  const s = cleanStr(val, 80);
  return FBP_RE.test(s) ? s : "";
}

export function readMetaServerConfig(env = process.env) {
  const pixelId = cleanStr(env.META_PIXEL_ID || env.VITE_META_PIXEL_ID || "", 32);
  const accessToken = cleanStr(env.META_CAPI_ACCESS_TOKEN || "", 512);
  const isProd = String(env.VERCEL_ENV || "").trim() === "production";
  const testEventCode = isProd ? "" : cleanStr(env.META_TEST_EVENT_CODE || "", 64);
  const configured = PIXEL_ID_RE.test(pixelId) && Boolean(accessToken);
  return { pixelId, accessToken, testEventCode, configured };
}

/**
 * Envía un evento a Meta Conversions API. Nunca lanza excepciones.
 */
export async function sendMetaCapiEvent({
  env = process.env,
  fetchImpl = globalThis.fetch,
  eventName,
  eventId,
  eventTime,
  eventSourceUrl = "https://f5manager.lat/",
  userData = {},
  customData = {},
} = {}) {
  try {
    const cfg = readMetaServerConfig(env);
    if (!cfg.configured) {
      return { sent: false, reason: "meta_not_configured" };
    }

    const name = cleanStr(String(eventName || ""), 64);
    if (!name) return { sent: false, reason: "missing_event_name" };

    const eid = cleanStr(String(eventId || ""), 120);
    if (!EVENT_ID_RE.test(eid)) return { sent: false, reason: "missing_event_id" };

    const cleanUserData = {};
    if (typeof userData.client_ip_address === "string" && userData.client_ip_address.trim()) {
      cleanUserData.client_ip_address = userData.client_ip_address.trim().slice(0, 64);
    }
    if (typeof userData.client_user_agent === "string" && userData.client_user_agent.trim()) {
      cleanUserData.client_user_agent = userData.client_user_agent.trim().slice(0, 300);
    }
    const fbc = cleanFbc(userData.fbc);
    const fbp = cleanFbp(userData.fbp);
    if (fbc) cleanUserData.fbc = fbc;
    if (fbp) cleanUserData.fbp = fbp;

    const eventPayload = {
      event_name: name,
      event_time: Number.isFinite(Number(eventTime)) ? Math.floor(Number(eventTime)) : Math.floor(Date.now() / 1000),
      action_source: "website",
      event_id: eid,
      event_source_url: cleanStr(String(eventSourceUrl || "https://f5manager.lat/"), 500),
      user_data: cleanUserData,
      ...(customData && Object.keys(customData).length > 0 ? { custom_data: customData } : {}),
    };

    const body = {
      data: [eventPayload],
      access_token: cfg.accessToken,
      ...(cfg.testEventCode ? { test_event_code: cfg.testEventCode } : {}),
    };

    const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(cfg.pixelId)}/events`;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;

    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        ...(controller ? { signal: controller.signal } : {}),
      });
      return { sent: Boolean(res?.ok), status: res?.status || 0, eventId: eid };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { sent: false, reason: "network_or_runtime_error" };
  }
}

/**
 * Envía el evento `Purchase` a Meta CAPI exclusivamente tras un pago LIVE verificado.
 * Nunca lanza excepciones.
 */
export async function sendVerifiedPurchaseToMetaCapi({
  env = process.env,
  fetchImpl = globalThis.fetch,
  mode,
  isDuplicate,
  transactionId,
  amountCents,
  currency = "GTQ",
  planTier = "basic",
  periodMonths = 1,
  groupId,
  metadata = {},
} = {}) {
  try {
    if (mode !== "live") return { sent: false, reason: "non_live_environment" };
    if (isDuplicate) return { sent: false, reason: "duplicate_payment" };
    if (metadata?.meta_consent !== "granted") return { sent: false, reason: "marketing_consent_denied" };
    if (isExcludedGroup(env, groupId)) return { sent: false, reason: "excluded_internal_group" };

    const cents = Number(amountCents);
    if (!Number.isFinite(cents) || cents <= 0) {
      return { sent: false, reason: "non_positive_amount" };
    }

    const txId = cleanStr(String(transactionId || ""), 80);
    if (!txId) return { sent: false, reason: "missing_transaction_id" };

    const value = Math.round(cents) / 100;
    const months = Number(periodMonths) || 1;
    const tier = cleanStr(String(planTier || "basic").toLowerCase(), 24);
    const curr = cleanStr(String(currency || "GTQ").toUpperCase(), 8);

    const safeTxSuffix = txId.replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 80) || crypto.randomUUID();
    const eventId = `purchase_${safeTxSuffix}`;

    const customData = {
      currency: curr,
      value,
      content_type: "product",
      content_ids: [`${tier}_${months}m`],
      num_items: 1,
      order_id: txId,
    };

    const utmSource = cleanStr(metadata?.utm_source || "", 64);
    const utmMedium = cleanStr(metadata?.utm_medium || "", 64);
    const utmCampaign = cleanStr(metadata?.utm_campaign || "", 64);
    if (utmSource) customData.utm_source = utmSource;
    if (utmMedium) customData.utm_medium = utmMedium;
    if (utmCampaign) customData.utm_campaign = utmCampaign;

    return await sendMetaCapiEvent({
      env,
      fetchImpl,
      eventName: "Purchase",
      eventId,
      eventSourceUrl: "https://f5manager.lat/grupos",
      userData: {
        client_ip_address: metadata?.meta_client_ip || "",
        client_user_agent: metadata?.meta_client_ua || "",
        fbc: metadata?.meta_fbc || metadata?.fbc || "",
        fbp: metadata?.meta_fbp || metadata?.fbp || "",
      },
      customData,
    });
  } catch {
    return { sent: false, reason: "network_or_runtime_error" };
  }
}
