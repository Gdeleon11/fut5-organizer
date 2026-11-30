/**
 * POST /api/subscriptions/checkout
 * Body: { groupId, planTier: "basic"|"plus", method?: "card"|"bank_transfer" }
 * Auth: Supabase access token of an active admin of the group.
 *
 * Creates a hosted Recurrente checkout. The amount comes from the server-side
 * catalog; nothing is credited here — only the verified webhook activates.
 */
import {
  PLANS,
  PLUS_LIVE_ENABLED,
  UUID_RE,
  RecurrenteConfigError,
  billingAllowedForGroup,
  bearerToken,
  createRecurrenteClient,
  createServiceRest,
  isActiveGroupAdmin,
  parseJson,
  readRecurrenteConfig,
  returnOrigin,
  supabaseConfig,
} from "../_lib/recurrente.js";

export function createCheckoutHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader?.("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const body = parseJson(req);
    if (!body) return res.status(400).json({ error: "Cuerpo JSON inválido." });
    const groupId = typeof body.groupId === "string" ? body.groupId.trim() : "";
    const planTier = typeof body.planTier === "string" ? body.planTier.trim().toLowerCase() : "";
    const method = body.method === "bank_transfer" ? "bank_transfer" : "card";
    if (!UUID_RE.test(groupId)) return res.status(400).json({ error: "groupId inválido." });
    const plan = PLANS[planTier];
    if (!plan) return res.status(400).json({ error: "Plan inválido." });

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
    if (plan.tier === "plus" && cfg.mode === "live" && !PLUS_LIVE_ENABLED) {
      return res.status(403).json({ error: "El plan PLUS aún no está disponible." });
    }
    if (method === "bank_transfer" && cfg.mode === "test") {
      return res.status(409).json({ error: "Transferencia bancaria no está disponible en Sandbox de Recurrente." });
    }

    let user;
    try {
      user = await rest.getUser(accessToken);
    } catch {
      return res.status(503).json({ error: "No se pudo verificar la sesión." });
    }
    if (!user) return res.status(401).json({ error: "Sesión inválida o expirada." });

    try {
      if (!(await isActiveGroupAdmin(rest, groupId, user.id))) {
        return res.status(403).json({ error: "Solo un administrador del grupo puede suscribirlo." });
      }

      // One live card subscription per group & environment.
      const current = await rest.select(
        "group_subscriptions",
        `select=id,plan_tier,status,valid_until,provider_subscription_id,cancel_at_period_end&group_id=eq.${groupId}&environment=eq.${cfg.mode}&limit=1`,
      );
      const sub = Array.isArray(current) ? current[0] : null;
      if (
        method === "card" &&
        sub?.provider_subscription_id &&
        ["active", "past_due"].includes(sub.status) &&
        !sub.cancel_at_period_end
      ) {
        return res.status(409).json({ error: "Este grupo ya tiene una suscripción con tarjeta activa." });
      }
      if (sub && sub.plan_tier !== plan.tier && ["active", "past_due"].includes(sub.status) && sub.valid_until >= today()) {
        return res.status(409).json({ error: "Cambiar de plan requiere esperar al vencimiento del plan actual." });
      }

      const client = createRecurrenteClient({ secretKey: cfg.secretKey, mode: cfg.mode, fetchImpl });
      await client.verifyEnvironment();

      const groups = await rest.select("groups", `select=id,name&id=eq.${groupId}&limit=1`);
      const groupName = (Array.isArray(groups) && groups[0]?.name) || "Grupo";

      const [row] = await rest.insert("subscription_checkouts", {
        group_id: groupId,
        plan_tier: plan.tier,
        method: method === "card" ? "card_recurring" : "bank_transfer",
        amount_cents: plan.amountCents,
        currency: plan.currency,
        environment: cfg.mode,
        created_by: user.id,
        status: "pending",
      });

      const metadata = { f5_checkout_id: row.id, group_id: groupId, plan_tier: plan.tier, environment: cfg.mode };
      const item = {
        name: `F5 Manager ${plan.label} — ${groupName}`.slice(0, 120),
        amount_in_cents: plan.amountCents,
        currency: plan.currency,
        quantity: 1,
        metadata,
        tax_category: "service",
        ...(method === "card"
          ? { charge_type: "recurring", billing_interval: "month", billing_interval_count: 1, payment_method_types: ["card"] }
          : { charge_type: "one_time", payment_method_types: ["bank_transfer"] }),
      };
      const origin = returnOrigin(req);
      const checkout = await client.createCheckout(
        {
          items: [item],
          success_url: `${origin}/?billing=return&f5c=${row.id}`,
          cancel_url: `${origin}/?billing=cancelled&f5c=${row.id}`,
          metadata,
          expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        },
        row.id,
      );
      if (!checkout?.id || !checkout?.checkout_url) throw new Error("Respuesta de checkout incompleta.");

      await rest.update("subscription_checkouts", `id=eq.${row.id}`, { provider_checkout_id: checkout.id });
      return res.status(201).json({ checkoutUrl: checkout.checkout_url, checkoutId: row.id, environment: cfg.mode });
    } catch (err) {
      if (err instanceof RecurrenteConfigError) return res.status(err.status).json({ error: err.message });
      return res.status(502).json({ error: "No se pudo crear el checkout en Recurrente." });
    }
  };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default createCheckoutHandler();
