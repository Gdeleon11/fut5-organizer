/**
 * F5 Manager - SubscriptionStatus (Revenue V1)
 * Muestra el estado actual de la suscripción del grupo y permite cambiar de plan.
 */
import { useState, useEffect } from "react";
import { api } from "../api.js";

export default function SubscriptionStatus({ groupId }) {
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const [sub, payments] = await Promise.all([
          api.listActiveSubscription(groupId),
          api.listSubscriptionPayments(groupId),
        ]);
        if (!cancelled) {
          setSubscription(sub);
          setPayments(payments);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Error cargando suscripción");
          setLoading(false);
        }
      }
    }
    load();
    return () => { cancelled = true; };
  }, [groupId]);

  if (loading) {
    return (
      <div style={{ padding: "1rem", textAlign: "center", color: "var(--text-muted, #94a3b8)" }}>
        Cargando suscripción…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "1rem", color: "#ef4444" }}>
        Error: {error}
      </div>
    );
  }

  const isActive = subscription && subscription.status === "active" && new Date(subscription.valid_until) >= new Date();

  return (
    <div style={{ maxWidth: "500px", margin: "0 auto", padding: "2rem" }}>
      <h2 style={{ fontSize: "1.25rem", fontWeight: "800", marginBottom: "1rem", color: "var(--text, #ffffff)" }}>
        Estado de la suscripción
      </h2>

      <div style={{ padding: "1.5rem", borderRadius: "12px", border: "1px solid var(--border, rgba(255, 255, 255, 0.1))", background: "var(--surface-1, #0f172a)", marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
          <span style={{ fontSize: "0.85rem", fontWeight: "700", color: "var(--text-muted, #94a3b8)" }}>Estado:</span>
          <span style={{ fontSize: "0.9rem", fontWeight: "700", color: isActive ? "var(--primary, #10b981)" : "#ef4444" }}>
            {subscription ? (subscription.status === "active" ? "Activo" : subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1)) : "Sin suscripción"}
          </span>
        </div>

        {subscription && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)" }}>Plan:</span>
              <span style={{ fontSize: "0.9rem", color: "var(--text, #ffffff)" }}>{subscription.plan_tier === "basic" ? "Básico Q10/mes" : "Plus Q50/mes"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)" }}>Vigencia:</span>
              <span style={{ fontSize: "0.9rem", color: "var(--text, #ffffff)" }}>{subscription.valid_from} → {subscription.valid_until}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
              <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)" }}>Creado:</span>
              <span style={{ fontSize: "0.9rem", color: "var(--text-muted, #94a3b8)" }}>{new Date(subscription.created_at).toLocaleDateString("es-GT")}</span>
            </div>
          </>
        )}

        {!subscription || !isActive && (
          <div style={{ marginTop: "1rem" }}>
            <p style={{ fontSize: "0.9rem", color: "var(--text-muted, #94a3b8)", marginBottom: "0.75rem" }}>
              ¿Quieres suscribir tu grupo?
            </p>
            <button
              type="button"
              style={{
                width: "100%",
                padding: "0.85rem",
                borderRadius: "8px",
                background: "linear-gradient(135deg, #10b981, #059669)",
                color: "#ffffff",
                fontWeight: "800",
                fontSize: "0.95rem",
                border: "none",
                cursor: "pointer",
              }}
            >
              Contratar suscripción
            </button>
          </div>
        )}
      </div>

      {payments && payments.length > 0 && (
        <div style={{ marginTop: "2rem" }}>
          <h3 style={{ fontSize: "1rem", fontWeight: "700", color: "var(--text-muted, #94a3b8)", marginBottom: "0.75rem" }}>Historial de pagos</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border, rgba(255, 255, 255, 0.1))", textAlign: "left" }}>
                <th style={{ padding: "0.5rem" }}>Fecha</th>
                <th style={{ padding: "0.5rem" }}>Plan</th>
                <th style={{ padding: "0.5rem", textAlign: "right" }}>Monto</th>
                <th style={{ padding: "0.5rem" }}>Método</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.05)" }}>
                  <td style={{ padding: "0.5rem" }}>{new Date(p.payment_date).toLocaleDateString("es-GT")}</td>
                  <td style={{ padding: "0.5rem", fontWeight: "600" }}>{p.plan_tier === "basic" ? "Básico Q10" : "Plus Q50"}</td>
                  <td style={{ padding: "0.5rem", textAlign: "right", fontWeight: "600" }}>{Number(p.amount_cents / 100).toLocaleString("es-GT", { style: "currency", currency: "GTQ" })}</td>
                  <td style={{ padding: "0.5rem", fontSize: "0.8rem" }}>{p.payment_method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
