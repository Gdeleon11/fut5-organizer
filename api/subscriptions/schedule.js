/**
 * POST /api/subscriptions/schedule   Body: { groupId, periodMonths: 1|3|6|12 }
 *
 * Period change of an ACTIVE card subscription, effective when the paid
 * period ends. Recurrente cannot change the price of an active subscription,
 * so the current one is set to not renew (cancel_at_period_end) and the new
 * period is remembered; the admin pays it from the end date. No double charge,
 * no lost paid days, never two renewing subscriptions.
 *
 * periodMonths equal to the current period undoes the change and resumes the
 * renewal of the current subscription.
 */
import {
  UUID_RE,
  RecurrenteConfigError,
  billingAllowedForGroup,
  bearerToken,
  createRecurrenteClient,
  createServiceRest,
  isActiveGroupAdmin,
  parseJson,
  priceFor,
  readRecurrenteConfig,
  supabaseConfig,
} from "../_lib/recurrente.js";

export function createScheduleHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader?.("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    const body = parseJson(req);
    const groupId = typeof body?.groupId === "string" ? body.groupId.trim() : "";
    if (!UUID_RE.test(groupId)) return res.status(400).json({ error: "groupId inválido." });
    const accessToken = bearerToken(req);
    if (!accessToken) return res.status(401).json({ error: "Autenticación requerida." });

    let cfg;
    let rest;
    try {
      cfg = readRecurrenteConfig(env);
      rest = createServiceRest({ ...supabaseConfig(env), fetchImpl });
    } catch (err) {
      return res.status(err.status || 503).json({ error: err.message });
    }
    if (!billingAllowedForGroup(env, cfg.mode, groupId)) {
      return res.status(403).json({ error: "Los planes todavía no están disponibles para este grupo." });
    }

    try {
      const user = await rest.getUser(accessToken);
      if (!user) return res.status(401).json({ error: "Sesión inválida o expirada." });
      if (!(await isActiveGroupAdmin(rest, groupId, user.id))) {
        return res.status(403).json({ error: "Solo un administrador del grupo puede cambiar el período." });
      }
      const rows = await rest.select(
        "group_subscriptions",
        `select=id,plan_tier,status,valid_until,period_months,provider_subscription_id,cancel_at_period_end,scheduled_period_months,currency&group_id=eq.${groupId}&environment=eq.${cfg.mode}&limit=1`,
      );
      const sub = Array.isArray(rows) ? rows[0] : null;
      if (!sub?.provider_subscription_id || !["active", "past_due"].includes(sub.status)) {
        return res.status(404).json({ error: "Este grupo no tiene una suscripción con tarjeta activa." });
      }
      // Same currency as the running subscription: a period change never switches currency.
      const price = priceFor(sub.plan_tier, body?.periodMonths, sub.currency || "GTQ");
      if (!price) return res.status(400).json({ error: "Período inválido." });

      const client = createRecurrenteClient({ secretKey: cfg.secretKey, mode: cfg.mode, fetchImpl });
      await client.verifyEnvironment();
      const now = new Date().toISOString();

      if (price.periodMonths === Number(sub.period_months || 1)) {
        await client.request("PUT", `/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
          body: { cancel_at_period_end: false },
        });
        await rest.update("group_subscriptions", `id=eq.${sub.id}`, {
          scheduled_period_months: null,
          cancel_at_period_end: false,
          canceled_at: null,
          updated_at: now,
        });
        return res.status(200).json({ ok: true, scheduledPeriodMonths: null, renews: true });
      }

      await client.cancelSubscriptionAtPeriodEnd(sub.provider_subscription_id);
      await rest.update("group_subscriptions", `id=eq.${sub.id}`, {
        scheduled_period_months: price.periodMonths,
        cancel_at_period_end: true,
        updated_at: now,
      });
      return res.status(200).json({
        ok: true,
        scheduledPeriodMonths: price.periodMonths,
        effectiveDate: sub.valid_until,
        amountCents: price.amountCents,
        currency: price.currency,
      });
    } catch (err) {
      if (err instanceof RecurrenteConfigError) return res.status(err.status).json({ error: err.message });
      return res.status(502).json({ error: "No se pudo programar el cambio en Recurrente." });
    }
  };
}

export default createScheduleHandler();
