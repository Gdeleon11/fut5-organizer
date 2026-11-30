/**
 * POST /api/subscriptions/cancel   Body: { groupId }
 * Schedules cancellation of the group's card subscription at period end.
 * The group keeps its plan until valid_until; Recurrente then sends
 * subscription.cancel, which the webhook syncs.
 */
import {
  UUID_RE,
  RecurrenteConfigError,
  bearerToken,
  createRecurrenteClient,
  createServiceRest,
  isActiveGroupAdmin,
  parseJson,
  readRecurrenteConfig,
  supabaseConfig,
} from "../_lib/recurrente.js";

export function createCancelHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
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

    try {
      const user = await rest.getUser(accessToken);
      if (!user) return res.status(401).json({ error: "Sesión inválida o expirada." });
      if (!(await isActiveGroupAdmin(rest, groupId, user.id))) {
        return res.status(403).json({ error: "Solo un administrador del grupo puede cancelar." });
      }
      const rows = await rest.select(
        "group_subscriptions",
        `select=id,provider_subscription_id,status&group_id=eq.${groupId}&environment=eq.${cfg.mode}&limit=1`,
      );
      const sub = Array.isArray(rows) ? rows[0] : null;
      if (!sub?.provider_subscription_id) {
        return res.status(404).json({ error: "Este grupo no tiene una suscripción recurrente." });
      }
      const client = createRecurrenteClient({ secretKey: cfg.secretKey, mode: cfg.mode, fetchImpl });
      await client.verifyEnvironment();
      await client.cancelSubscriptionAtPeriodEnd(sub.provider_subscription_id);
      const now = new Date().toISOString();
      await rest.update("group_subscriptions", `id=eq.${sub.id}`, {
        cancel_at_period_end: true,
        scheduled_period_months: null,
        canceled_at: now,
        updated_at: now,
      });
      return res.status(200).json({ ok: true, cancelAtPeriodEnd: true });
    } catch (err) {
      if (err instanceof RecurrenteConfigError) return res.status(err.status).json({ error: err.message });
      return res.status(502).json({ error: "No se pudo cancelar en Recurrente." });
    }
  };
}

export default createCancelHandler();
