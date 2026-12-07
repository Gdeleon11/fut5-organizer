/**
 * F5 Manager — Server-side GA4 Measurement Protocol (purchase verified-only).
 *
 * Garantías:
 *  - Solo dispara cuando el pago fue verificado y acreditado (live, nuevo, amount > 0).
 *  - Nunca duplica compras en reintentos de webhooks (el webhook solo invoca si !result.duplicate).
 *  - Excluye Sandbox/test y promociones gratuitas (amount_cents <= 0).
 *  - Fail-open total: un fallo o timeout de GA4 NUNCA bloquea el cobro ni la activación.
 *  - Secretos (GA4_API_SECRET) leídos exclusivamente desde variables privadas de servidor.
 *  - Cero PII.
 */
import crypto from "node:crypto";

const GA4_MP_ENDPOINT = "https://www.google-analytics.com/mp/collect";
const TIMEOUT_MS = 2500;
// Grupo Prueba del propietario: nunca contabilizar pagos de prueba internos como ventas comerciales externas.
const DEFAULT_EXCLUDED_GROUP_IDS = ["00e93596-77dd-49fc-9282-5f1c1d052cfe"];

function isExcludedGroup(env, groupId) {
  const gid = String(groupId || "").trim().toLowerCase();
  if (!gid) return false;
  const raw = String(env?.GA4_EXCLUDED_GROUP_IDS || "").trim();
  const list = raw
    ? raw.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean)
    : DEFAULT_EXCLUDED_GROUP_IDS;
  return list.includes(gid);
}

function fallbackClientId(groupId) {
  const hash = crypto.createHash("sha256").update(`f5_group:${String(groupId || "unknown")}`).digest();
  const part1 = hash.readUInt32BE(0);
  const part2 = hash.readUInt32BE(4);
  return `${part1}.${part2}`;
}

function cleanStr(val, max = 64) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

/**
 * Envía el evento `purchase` a GA4 Measurement Protocol tras un pago acreditado.
 * Nunca lanza excepciones.
 */
export async function sendVerifiedPurchaseToGa4({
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
    if (isExcludedGroup(env, groupId)) return { sent: false, reason: "excluded_internal_group" };

    const cents = Number(amountCents);
    if (!Number.isFinite(cents) || cents <= 0) {
      return { sent: false, reason: "non_positive_amount" };
    }

    const txId = cleanStr(String(transactionId || ""), 80);
    if (!txId) return { sent: false, reason: "missing_transaction_id" };

    const measurementId = cleanStr(env.GA4_MEASUREMENT_ID || env.VITE_GA4_MEASUREMENT_ID || "", 32);
    const apiSecret = cleanStr(env.GA4_API_SECRET || "", 80);
    if (!measurementId || !apiSecret) {
      return { sent: false, reason: "ga4_not_configured" };
    }

    const rawCid = cleanStr(metadata?.ga_client_id || "", 64);
    const clientId = /^\d+\.\d+$/.test(rawCid) ? rawCid : fallbackClientId(groupId);
    const value = Math.round(cents) / 100;
    const months = Number(periodMonths) || 1;
    const tier = cleanStr(String(planTier || "basic").toLowerCase(), 24);
    const curr = cleanStr(String(currency || "GTQ").toUpperCase(), 8);

    const eventParams = {
      transaction_id: txId,
      currency: curr,
      value,
      items: [
        {
          item_id: `${tier}_${months}m`,
          item_name: `Organizador ${tier.toUpperCase()} (${months} ${months === 1 ? "mes" : "meses"})`,
          price: value,
          quantity: 1,
        },
      ],
    };

    const utmSource = cleanStr(metadata?.utm_source || "", 64);
    const utmMedium = cleanStr(metadata?.utm_medium || "", 64);
    const utmCampaign = cleanStr(metadata?.utm_campaign || "", 64);
    if (utmSource) eventParams.campaign_source = utmSource;
    if (utmMedium) eventParams.campaign_medium = utmMedium;
    if (utmCampaign) eventParams.campaign_name = utmCampaign;

    const url = `${GA4_MP_ENDPOINT}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;

    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          events: [{ name: "purchase", params: eventParams }],
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      return { sent: Boolean(res?.ok), status: res?.status || 0 };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { sent: false, reason: "network_or_runtime_error" };
  }
}
