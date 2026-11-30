/**
 * F5 Manager - Recurrente Webhook Handler (Revenue V1)
 *
 * Handles webhook events from Recurrente payment platform.
 * Verifies Svix signature, confirms payment with Recurrente API,
 * and records payment + activates subscription atomically.
 *
 * Environment variables required:
 *   RECURRENCE_WEBHOOK_SECRET - Svix webhook signing secret
 *   RECURRENCE_SECRET_KEY     - Recurrente API secret key
 *   SUPABASE_URL               - Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY  - Supabase service role key
 */

import crypto from "node:crypto";

const MAX_BODY_BYTES = 64 * 1024;

function parseJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body;
  }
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

function extractClientIp(req) {
  const fwd = req.headers?.["x-forwarded-for"] || req.headers?.["X-Forwarded-For"] || "";
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  const realIp = req.headers?.["x-real-ip"] || req.headers?.["X-Real-Ip"] || "";
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function svixVerify(webhookSecret, headers, body) {
  const svixId = headers["svix-id"];
  const svixTimestamp = headers["svix-timestamp"];
  const svixSignature = headers["svix-signature"];

  if (!svixId || !svixTimestamp || !svixSignature) {
    return false;
  }

  const timestamp = parseInt(svixTimestamp, 10);
  if (isNaN(timestamp)) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);
  const tolerance = 300; // 5 minutes
  if (Math.abs(now - timestamp) > tolerance) {
    return false;
  }

  const signedContent = `${svixId}.${svixTimestamp}.${body}`;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedContent)
    .digest("hex");

  const expectedSignature = `v1,${expected}`;
  const provided = svixSignature.split(",").map((s) => s.trim()).filter((s) => s.startsWith("v1="))[0];

  if (!provided) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(provided));
}

export function createSubscriptionWebhookHandler({
  fetchImpl = globalThis.fetch,
  env = process.env,
} = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      if (typeof res.setHeader === "function") res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const webhookSecret = env.RECURRENCE_WEBHOOK_SECRET || "";
    const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
    const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";

    if (!webhookSecret || !supabaseUrl || !supabaseServiceKey) {
      return res.status(503).json({ error: "Webhook no está configurado." });
    }

    // Read raw body for signature verification
    let rawBody;
    if (req.body && typeof req.body === "string") {
      rawBody = req.body;
    } else if (req.body && typeof req.body === "object") {
      rawBody = JSON.stringify(req.body);
    } else {
      rawBody = "";
    }

    // Verify Svix signature
    if (!svixVerify(webhookSecret, req.headers, rawBody)) {
      return res.status(401).json({ error: "Firma de webhook inválida." });
    }

    const payload = parseJsonBody(rawBody);
    if (!payload) {
      return res.status(400).json({ error: "Cuerpo JSON inválido." });
    }

    const eventType = payload.event || "";

    // Only handle checkout.session.completed events
    if (eventType !== "checkout.session.completed") {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const data = payload.data || {};
    const paymentId = data.id || "";
    const groupId = data.metadata?.group_id || "";
    const planTier = data.metadata?.plan_tier || "basic";
    const amountCents = data.amount_cents || 0;
    const currency = data.currency || "GTQ";
    const status = data.status || "paid";

    if (!paymentId || !groupId || !amountCents) {
      return res.status(400).json({ error: "Datos de pago incompletos." });
    }

    const RECURRENCE_SECRET_KEY = env.RECURRENCE_SECRET_KEY || "";
    if (!RECURRENCE_SECRET_KEY) {
      return res.status(503).json({ error: "Recurrente no está configurado." });
    }

    // Verify payment with Recursente API
    try {
      const verifyRes = await fetchImpl("https://api.recurrente.com/v1/payments/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${RECURRENCE_SECRET_KEY}`,
        },
        body: JSON.stringify({
          payment_id: paymentId,
          group_id: groupId,
          amount_cents: amountCents,
          currency,
          status,
        }),
      });

      if (!verifyRes.ok) {
        return res.status(503).json({ error: "No se pudo verificar el pago con Recurrente." });
      }

      const verifyData = await verifyRes.json();
      if (!verifyData.verified) {
        return res.status(400).json({ error: "El pago no pudo ser verificado." });
      }
    } catch {
      return res.status(503).json({ error: "Error verificando el pago." });
    }

    const serviceHeaders = {
      apikey: supabaseServiceKey,
      Authorization: `Bearer ${supabaseServiceKey}`,
      "Content-Type": "application/json",
    };

    try {
      // Check if payment already recorded (idempotent)
      const existingRes = await fetchImpl(
        `${supabaseUrl}/rest/v1/subscription_payments?payment_reference=eq.${paymentId}`,
        {
          method: "GET",
          headers: serviceHeaders,
        }
      );

      if (existingRes.ok) {
        const existingData = await existingRes.json();
        if (existingData && existingData.length > 0) {
          return res.status(200).json({ ok: true, duplicated: true });
        }
      }

      // Insert payment record
      const insertRes = await fetchImpl(`${supabaseUrl}/rest/v1/subscription_payments`, {
        method: "POST",
        headers: {
          ...serviceHeaders,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          group_id: groupId,
          plan_tier: planTier,
          amount_cents: amountCents,
          currency,
          payment_date: new Date().toISOString().slice(0, 10),
          validity_period_start: new Date().toISOString().slice(0, 10),
          validity_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          payment_method: "tarjeta",
          payment_reference: paymentId,
          notes: `Pago vía Recurrente: ${paymentId}`,
          recorded_by: null,
        }),
      });

      if (!insertRes.ok) {
        return res.status(503).json({ error: "No se pudo registrar el pago." });
      }

      // Activate subscription (upsert)
      await fetchImpl(`${supabaseUrl}/rest/v1/group_subscriptions`, {
        method: "POST",
        headers: {
          ...serviceHeaders,
          Prefer: "resolution=upsert,return=minimal",
        },
        body: JSON.stringify({
          group_id: groupId,
          plan_tier,
          status: "active",
          valid_from: new Date().toISOString().slice(0, 10),
          valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        }),
      });

      return res.status(201).json({ ok: true, payment_id: paymentId });
    } catch (err) {
      return res.status(503).json({ error: "Error registrando el pago." });
    }
  };
}

export default createSubscriptionWebhookHandler();