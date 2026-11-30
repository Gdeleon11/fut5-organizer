/**
 * F5 Manager — Plan del grupo (Revenue V1, Recurrente).
 *
 * Solo para administradores del grupo. Jugadores nunca pagan.
 * El retorno desde Recurrente NO acredita nada: solo consulta el estado que
 * el webhook verificado escribió en la base de datos.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";

const PLUS_PREVIEW = import.meta.env.VITE_BILLING_PLUS_PREVIEW === "true";

const PLANS = [
  { id: "basic", name: "Organizador BASIC", price: "Q10 / mes", perks: ["Todas las herramientas del organizador", "Jugadores invitados gratis"] },
  { id: "plus", name: "Organizador PLUS", price: "Q50 / mes", perks: ["Todo lo de BASIC", "Sin anuncios dentro de tu grupo"] },
];

const box = { border: "1px solid var(--border, rgba(255,255,255,.12))", borderRadius: 14, padding: "1rem", background: "var(--surface-1, transparent)" };
const btn = { padding: ".65rem .9rem", borderRadius: 10, fontWeight: 800, cursor: "pointer", border: "1px solid var(--border, rgba(255,255,255,.2))", background: "transparent", color: "inherit" };
const primary = { ...btn, border: "none", background: "var(--primary, #10b981)", color: "#fff" };

function formatDate(value) {
  if (!value) return "";
  const [y, m, d] = String(value).slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default function GroupBillingPanel({ groupId, returnState = null, onPlanChange }) {
  const [plan, setPlan] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(returnState === "return");
  const pollRef = useRef(null);

  const refresh = useCallback(async () => {
    const [p, pays] = await Promise.all([api.getGroupPlan(groupId), api.listSubscriptionPayments(groupId)]);
    setPlan(p);
    setPayments(pays);
    onPlanChange?.(p);
    return p;
  }, [groupId, onPlanChange]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    refresh().finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [refresh]);

  // After returning from Recurrente, poll the server-verified state (max ~60 s).
  useEffect(() => {
    if (returnState !== "return") return undefined;
    let tries = 0;
    pollRef.current = setInterval(async () => {
      tries += 1;
      const p = await refresh();
      if (p || tries >= 20) {
        clearInterval(pollRef.current);
        setVerifying(false);
      }
    }, 3000);
    return () => clearInterval(pollRef.current);
  }, [returnState, refresh]);

  async function startCheckout(planTier, method) {
    setError("");
    setBusy(`${planTier}:${method}`);
    try {
      const { checkoutUrl } = await api.createSubscriptionCheckout({ groupId, planTier, method });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  async function cancelRenewal() {
    if (!window.confirm("¿Cancelar la renovación? El plan sigue activo hasta su vencimiento.")) return;
    setError("");
    setBusy("cancel");
    try {
      await api.cancelGroupSubscription(groupId);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  if (loading) return <div style={box}>Cargando plan…</div>;

  return (
    <div style={{ display: "grid", gap: "1rem" }} data-testid="group-billing">
      {verifying && !plan && (
        <div role="status" style={box}>Verificando el pago con Recurrente… el plan se activa solo cuando Recurrente lo confirma.</div>
      )}
      {returnState === "return" && !verifying && !plan && (
        <div role="status" style={box}>Todavía no recibimos la confirmación del pago. Si pagaste, el plan se activará en cuanto Recurrente la envíe.</div>
      )}
      {returnState === "cancelled" && !plan && <div role="status" style={box}>Pago cancelado. No se realizó ningún cobro.</div>}
      {error && <div role="alert" style={{ ...box, borderColor: "#ef4444", color: "#fca5a5" }}>{error}</div>}

      {plan ? (
        <div style={box} data-testid="group-plan-active">
          <strong>Plan {plan.plan_tier === "plus" ? "PLUS" : "BASIC"} activo</strong>
          {plan.environment === "test" && <span style={{ marginLeft: 8, fontSize: ".8rem", opacity: 0.8 }}>(Sandbox TEST)</span>}
          <div style={{ marginTop: 6, opacity: 0.85 }}>
            {plan.status === "past_due" && "Pago pendiente — Recurrente está reintentando el cobro. "}
            {plan.cancel_at_period_end || plan.status === "canceled"
              ? `Vigente hasta el ${formatDate(plan.valid_until)} (sin renovación).`
              : `${plan.recurring ? "Se renueva" : "Vigente hasta"} el ${formatDate(plan.valid_until)}.`}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {plan.recurring && !plan.cancel_at_period_end && plan.status !== "canceled" && (
              <button type="button" style={btn} disabled={Boolean(busy)} onClick={cancelRenewal}>
                {busy === "cancel" ? "Cancelando…" : "Cancelar renovación"}
              </button>
            )}
            {!plan.recurring && (
              <button type="button" style={btn} disabled={Boolean(busy)} onClick={() => startCheckout(plan.plan_tier, "bank_transfer")}>
                Renovar 1 mes por transferencia
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          {PLANS.map((p) => {
            const locked = p.id === "plus" && !PLUS_PREVIEW;
            return (
              <div key={p.id} style={box} data-testid={`plan-${p.id}`}>
                <strong>{p.name}</strong>
                <div style={{ fontSize: "1.5rem", fontWeight: 900, margin: "4px 0" }}>{p.price}</div>
                <ul style={{ margin: "0 0 12px", paddingLeft: 18, opacity: 0.85 }}>
                  {p.perks.map((perk) => <li key={perk}>{perk}</li>)}
                </ul>
                {locked ? (
                  <button type="button" style={btn} disabled>Próximamente</button>
                ) : (
                  <div style={{ display: "grid", gap: 8 }}>
                    <button type="button" style={primary} disabled={Boolean(busy)} onClick={() => startCheckout(p.id, "card")}>
                      {busy === `${p.id}:card` ? "Abriendo Recurrente…" : "Pagar con tarjeta (mensual)"}
                    </button>
                    <button type="button" style={btn} disabled={Boolean(busy)} onClick={() => startCheckout(p.id, "bank_transfer")}>
                      Pagar 1 mes por transferencia
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p style={{ fontSize: ".85rem", opacity: 0.75, margin: 0 }}>
        El pago se procesa en Recurrente; F5 Manager no guarda datos de tarjeta. Los jugadores participan gratis.
        Sin plan, tu grupo conserva todas sus funciones actuales.
      </p>

      {payments.length > 0 && (
        <div style={box}>
          <strong>Pagos</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {payments.map((pay) => (
              <li key={pay.id}>
                {formatDate(pay.payment_date)} — Q{(pay.amount_cents / 100).toFixed(2)} {pay.plan_tier.toUpperCase()}
                {pay.environment === "test" ? " (TEST)" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
