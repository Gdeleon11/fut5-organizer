/**
 * POST /api/subscriptions/webhook — Recurrente → F5 Manager (Svix-signed).
 *
 * Security model
 *  1. Svix signature over the RAW body (RECURRENTE_WEBHOOK_SECRET), ±5 min.
 *  2. Dedup by svix-id (payment_webhook_events); processed events → 200 no-op.
 *  3. Payload is never trusted for crediting: the intent, checkout and
 *     subscription are re-fetched from Recurrente with our secret key; status, amount, currency (GTQ or USD, as priced by us),
 *     live_mode and our own f5_checkout_id metadata must match the pending
 *     checkout we created server-side.
 *  4. Activation/renewal is one SQL transaction (apply_verified_payment) with a
 *     unique (provider, provider_payment_id) constraint → exactly-once credit.
 */
import {
  CURRENCIES,
  RecurrenteConfigError,
  createRecurrenteClient,
  createServiceRest,
  readRecurrenteConfig,
  supabaseConfig,
  verifySvixSignature,
} from "../_lib/recurrente.js";
import { sendVerifiedPurchaseToGa4 } from "../_lib/ga4Measurement.js";
import { sendVerifiedPurchaseToMetaCapi } from "../_lib/metaCapi.js";

const MAX_BODY_BYTES = 256 * 1024;

const PAYMENT_SUCCEEDED = new Set([
  "intent.succeeded",
  "payment_intent.succeeded",
  "bank_transfer_intent.succeeded",
  "automated_bank_transfer_intent.succeeded",
]);
const PAYMENT_FAILED = new Set(["intent.failed", "payment_intent.failed", "bank_transfer_intent.failed"]);
const SUBSCRIPTION_EVENTS = new Set([
  "subscription.create",
  "subscription.update",
  "subscription.past_due",
  "subscription.pause",
  "subscription.unpause",
  "subscription.reactivate",
  "subscription.cancel",
]);

class WebhookReject extends Error {
  constructor(status, outcome, message) {
    super(message || outcome);
    this.status = status;
    this.outcome = outcome;
  }
}

/**
 * Raw body for signature verification. The stream is read first, before
 * touching the lazily-parsed `req.body` getter of the Vercel Node runtime.
 * Fallbacks are fail-closed: if the bytes differ, the signature check fails.
 */
export async function readRawBody(req) {
  if (req.readable && !req.readableEnded && typeof req[Symbol.asyncIterator] === "function") {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new WebhookReject(413, "body_too_large");
      chunks.push(Buffer.from(chunk));
    }
    if (size > 0) return Buffer.concat(chunks).toString("utf8");
  }
  if (typeof req.rawBody === "string" || Buffer.isBuffer(req.rawBody)) return String(req.rawBody);
  const body = req.body;
  if (typeof body === "string") return body;
  if (Buffer.isBuffer(body)) return body.toString("utf8");
  if (body && typeof body === "object") return JSON.stringify(body);
  return null;
}

function mapSubscriptionStatus(status) {
  if (status === "active") return "active";
  if (status === "past_due" || status === "paused") return "past_due";
  if (status === "cancelled" || status === "unable_to_start") return "canceled";
  return null;
}

export function createWebhookHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader?.("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    let cfg;
    let rest;
    try {
      cfg = readRecurrenteConfig(env);
      if (!cfg.webhookSecret) throw new RecurrenteConfigError("RECURRENTE_WEBHOOK_SECRET no configurado.");
      rest = createServiceRest({ ...supabaseConfig(env), fetchImpl });
    } catch (err) {
      return res.status(503).json({ error: err.message });
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.outcome || "body_error" });
    }
    if (rawBody == null) return res.status(400).json({ error: "raw_body_unavailable" });
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) return res.status(413).json({ error: "body_too_large" });

    const sig = verifySvixSignature(cfg.webhookSecret, req.headers || {}, rawBody);
    if (!sig.ok) return res.status(401).json({ error: "invalid_signature", reason: sig.reason });

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return res.status(400).json({ error: "invalid_json" });
    }
    if (!payload || typeof payload !== "object") return res.status(400).json({ error: "invalid_json" });

    const eventType = String(payload.event_type || "");
    const svixId = sig.svixId;

    // ---- dedup --------------------------------------------------------------
    try {
      const prior = await rest.select("payment_webhook_events", `select=svix_id,processed_at&svix_id=eq.${encodeURIComponent(svixId)}`);
      if (Array.isArray(prior) && prior[0]?.processed_at) {
        return res.status(200).json({ ok: true, duplicate: true });
      }
      if (!prior?.length) {
        await rest.insert(
          "payment_webhook_events",
          { svix_id: svixId, event_type: eventType, environment: cfg.mode, payload },
          "resolution=ignore-duplicates,return=minimal",
        );
      }
    } catch {
      return res.status(503).json({ error: "event_store_unavailable" });
    }

    const client = createRecurrenteClient({ secretKey: cfg.secretKey, mode: cfg.mode, fetchImpl });
    let result;
    try {
      if (PAYMENT_SUCCEEDED.has(eventType)) {
        result = await handlePaymentSucceeded({ payload, client, rest, cfg, svixId, env, fetchImpl });
      } else if (PAYMENT_FAILED.has(eventType)) {
        result = { outcome: "payment_failed", detail: payload?.details?.failure_reason || null };
      } else if (SUBSCRIPTION_EVENTS.has(eventType)) {
        result = await handleSubscriptionEvent({ payload, client, rest, cfg });
      } else {
        result = { outcome: "ignored" };
      }
    } catch (err) {
      const status = err instanceof WebhookReject ? err.status : 503;
      const outcome = err instanceof WebhookReject ? err.outcome : "processing_error";
      // 409 = transient (checkout not yet paid, intent pending): leave unprocessed
      // so Svix's retry is re-evaluated instead of being swallowed as duplicate.
      const permanent = status < 500 && status !== 409;
      await markEvent(rest, svixId, { outcome, error: String(err.message || err).slice(0, 500), processed: permanent });
      return res.status(status).json({ error: outcome });
    }

    await markEvent(rest, svixId, { outcome: result.outcome, processed: true });
    return res.status(200).json({ ok: true, ...result });
  };
}

async function markEvent(rest, svixId, { outcome, error = null, processed }) {
  try {
    await rest.update("payment_webhook_events", `svix_id=eq.${encodeURIComponent(svixId)}`, {
      outcome,
      error,
      processed_at: processed ? new Date().toISOString() : null,
    });
  } catch {
    /* best effort */
  }
}

async function fetchVerified(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof RecurrenteConfigError) throw err;
    if (err.status === 404) throw new WebhookReject(400, "not_found_in_recurrente");
    throw err; // 5xx / network → 503 → Svix retries
  }
}

async function loadLocalCheckout(rest, providerCheckoutId) {
  const rows = await rest.select(
    "subscription_checkouts",
    `select=*&provider_checkout_id=eq.${encodeURIComponent(providerCheckoutId)}&limit=1`,
  );
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function handlePaymentSucceeded({ payload, client, rest, cfg, svixId, env, fetchImpl }) {
  const paymentId = String(payload.id || payload.legacy_id || "");
  if (!paymentId) throw new WebhookReject(400, "missing_payment_id");

  await fetchVerified(() => client.verifyEnvironment());

  // The intent must exist in Recurrente and be succeeded; links come from it,
  // not from the payload. Legacy ids (pa_…) are mapped to the unified intent,
  // so the legacy twin of intent.succeeded dedups on the same in_ id.
  let intent;
  if (paymentId.startsWith("in_")) {
    intent = await fetchVerified(() => client.getIntent(paymentId));
  } else {
    intent = await fetchVerified(() => client.findIntentByLegacyId(paymentId, payload.created_at));
    if (!intent) return { outcome: "ignored_legacy_unresolved", legacyId: paymentId };
  }
  if (intent?.status !== "succeeded") throw new WebhookReject(409, "intent_not_succeeded");
  if (!CURRENCIES.includes(intent.currency)) throw new WebhookReject(400, "amount_mismatch");

  let subscriptionId = intent.subscription?.id || null;
  let providerCheckoutId = intent.checkout?.id || null;
  let subscription = null;

  if (subscriptionId) {
    subscription = await fetchVerified(() => client.getSubscription(subscriptionId));
    providerCheckoutId = subscription?.checkout?.id || providerCheckoutId;
  }
  if (!providerCheckoutId) return { outcome: "ignored_unmatched" };

  const checkout = await fetchVerified(() => client.getCheckout(providerCheckoutId));
  const meta = checkout?.metadata || {};
  if (!meta.f5_checkout_id) return { outcome: "ignored_foreign_checkout" };
  if (checkout.live_mode !== undefined && Boolean(checkout.live_mode) !== (cfg.mode === "live")) {
    throw new WebhookReject(400, "environment_mismatch");
  }
  if (checkout.status !== "paid") throw new WebhookReject(409, "checkout_not_paid");

  const local = await loadLocalCheckout(rest, providerCheckoutId);
  if (!local || local.id !== meta.f5_checkout_id) throw new WebhookReject(400, "unknown_checkout");
  if (local.environment !== cfg.mode) throw new WebhookReject(400, "environment_mismatch");
  if (meta.group_id !== local.group_id || meta.plan_tier !== local.plan_tier) {
    throw new WebhookReject(400, "metadata_mismatch");
  }
  if (meta.period_months != null && Number(meta.period_months) !== Number(local.period_months ?? 1)) {
    throw new WebhookReject(400, "metadata_mismatch");
  }
  // Currency and amount must equal what WE priced server-side for this checkout.
  const localCurrency = local.currency || "GTQ";
  if (intent.currency !== localCurrency) throw new WebhookReject(400, "amount_mismatch");
  if (meta.currency && meta.currency !== localCurrency) throw new WebhookReject(400, "metadata_mismatch");
  if (checkout.currency !== localCurrency || Number(checkout.total_in_cents) !== Number(local.amount_cents)) {
    throw new WebhookReject(400, "amount_mismatch");
  }
  if (Number(intent.amount_in_cents) !== Number(local.amount_cents)) throw new WebhookReject(400, "amount_mismatch");
  if (payload.amount_in_cents != null && Number(payload.amount_in_cents) !== Number(local.amount_cents)) {
    throw new WebhookReject(400, "amount_mismatch");
  }
  if (payload.currency && payload.currency !== localCurrency) throw new WebhookReject(400, "amount_mismatch");

  if (!subscription && checkout.payment?.paymentable?.type === "Subscription" && checkout.payment.paymentable.id) {
    subscriptionId = checkout.payment.paymentable.id;
    subscription = await fetchVerified(() => client.getSubscription(subscriptionId));
  }
  if (local.method === "card_recurring" && subscription && subscription.status !== "active") {
    throw new WebhookReject(409, "subscription_not_active");
  }

  const result = await rest.rpc("apply_verified_payment", {
    p_checkout_id: local.id,
    p_provider_payment_id: intent.id || paymentId,
    p_provider_subscription_id: subscriptionId,
    p_amount_cents: local.amount_cents,
    p_currency: localCurrency,
    p_period_end: subscription?.current_period_end || null,
    p_event_id: svixId,
    p_provider_fee_cents: Number.isInteger(intent.details?.fee) ? intent.details.fee : null,
  });

  // GA4 Measurement Protocol & Meta CAPI: solo pagos LIVE verificados y acreditados (nunca duplicados, nunca bloquea el cobro)
  if (!result?.duplicate && cfg.mode === "live") {
    const purchaseTelemetry = {
      env,
      fetchImpl,
      mode: cfg.mode,
      isDuplicate: Boolean(result?.duplicate),
      transactionId: intent.id || paymentId,
      amountCents: local.amount_cents,
      currency: localCurrency,
      planTier: local.plan_tier,
      periodMonths: local.period_months ?? 1,
      groupId: local.group_id,
      metadata: meta,
    };
    await Promise.all([
      sendVerifiedPurchaseToGa4(purchaseTelemetry),
      sendVerifiedPurchaseToMetaCapi(purchaseTelemetry),
    ]);
  }

  return {
    outcome: result?.duplicate ? "payment_already_applied" : "payment_applied",
    groupId: local.group_id,
    periodMonths: local.period_months ?? 1,
    validUntil: result?.valid_until || null,
    renewal: Boolean(result?.is_renewal),
  };
}

async function handleSubscriptionEvent({ payload, client, rest, cfg }) {
  const subscriptionId = String(payload.id || "");
  if (!subscriptionId.startsWith("su_")) throw new WebhookReject(400, "missing_subscription_id");
  await fetchVerified(() => client.verifyEnvironment());
  const subscription = await fetchVerified(() => client.getSubscription(subscriptionId));
  const providerCheckoutId = subscription?.checkout?.id;
  if (!providerCheckoutId) return { outcome: "ignored_unmatched" };
  const local = await loadLocalCheckout(rest, providerCheckoutId);
  if (!local) return { outcome: "ignored_foreign_checkout" };
  if (local.environment !== cfg.mode) throw new WebhookReject(400, "environment_mismatch");
  const status = mapSubscriptionStatus(subscription.status);
  if (!status) return { outcome: "ignored_status", status: subscription.status };

  await rest.rpc("sync_subscription_status", {
    p_checkout_id: local.id,
    p_provider_subscription_id: subscriptionId,
    p_status: status,
    p_cancel_at_period_end: Boolean(subscription.cancel_at_period_end || subscription.cancel_at),
    p_period_end: subscription.current_period_end || null,
  });
  return { outcome: `subscription_${status}`, groupId: local.group_id };
}

export default createWebhookHandler();
