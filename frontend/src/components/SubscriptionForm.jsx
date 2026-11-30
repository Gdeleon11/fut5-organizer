/**
 * F5 Manager - SubscriptionForm (Revenue V1)
 * Formulario para suscribirse a un plan de grupo (BASIC Q10 / PLUS Q50)
 * Integra con Recurrente Checkout para pagos verificados.
 */
import { useState, useCallback } from "react";
import { api } from "../api.js";
import { track } from "../analytics.js";

export default function SubscriptionForm({ groupId, onSubscriptionCreated }) {
  const [plan, setPlan] = useState(null); // 'basic' | 'plus'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [checkoutUrl, setCheckoutUrl] = useState(null);

  const plans = [
    {
      id: "basic",
      name: "Organizador Básico",
      price: "Q10 / mes",
      description: "Partidos ilimitados, convocatorias, equipos equilibrados, control de cuotas básico. Incluye publicidad en tu grupo.",
      features: [
        "Partidos ilimitados",
        "Convocatorias y confirmaciones",
        "Equipos equilibrados",
        "Control de cuotas básico",
        "Publicidad en tu grupo",
      ],
    },
    {
      id: "plus",
      name: "Organizador Plus",
      price: "Q50 / mes",
      description: "Todo lo del plan Básico, más estadísticas avanzadas y sin publicidad en tu grupo.",
      features: [
        "Todo lo del plan Básico",
        "Estadísticas avanzadas de jugadores y equipos",
        "Sin publicidad en tu grupo",
        "Soporte prioritario",
      ],
    },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!plan) return;

    setLoading(true);
    setError(null);

    try {
      const response = await api.createSubscriptionCheckout({
        groupId,
        planTier: plan,
        amountCents: plan === "basic" ? 1000 : 5000, // Q10 o Q50 en centavos
        currency: "GTQ",
        description: `Suscripción ${plan === "basic" ? "Básico" : "Plus"} - Grupo ${groupId}`,
      });

      if (response.checkout_url) {
        setCheckoutUrl(response.checkout_url);
        // Redirigir al checkout de Recurrente
        window.location.href = response.checkout_url;
      } else {
        setError("No se pudo crear el checkout de suscripción.");
      }
    } catch (err) {
      setError(err.message || "Error al crear el pago de suscripción.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="subscription-form" style={{ maxWidth: "500px", margin: "0 auto", padding: "2rem" }}>
      <h2 style={{ fontSize: "1.5rem", fontWeight: "800", marginBottom: "1rem", color: "var(--text, #ffffff)" }}>
        Seleccionar plan de suscripción
      </h2>

      {error && (
        <div style={{ background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#fca5a5", padding: "0.75rem 1rem", borderRadius: "8px", fontSize: "0.9rem", marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1.5rem" }}>
        {plans.map((p) => (
          <div
            key={p.id}
            style={{
              padding: "1.5rem",
              borderRadius: "16px",
              border: `1px solid ${plan === p.id ? "var(--primary, #10b981)" : "var(--border, rgba(255, 255, 255, 0.1))"}`,
              background: plan === planId ? "rgba(16, 185, 129, 0.05)" : "var(--surface-1, #0f172a)",
              cursor: "pointer",
              cursor: "pointer",
            }}
            onClick={() => setPlan(p.id)}
          >
            <h3 style={{ fontSize: "1.2rem", fontWeight: "800", marginBottom: "0.5rem", color: "var(--text, #ffffff)" }}>{p.name}</h3>
            <div style={{ fontSize: "1.75rem", fontWeight: "900", color: "var(--text, #ffffff)", marginBottom: "0.5rem" }}>{p.price}</div>
            <p style={{ color: "var(--text-muted, #cbd5e1)", fontSize: "0.95rem", marginBottom: "1rem" }}>{p.description}</p>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, marginBottom: "1rem" }}>
              {p.features.map((f, i) => (
                <li key={i} style={{ color: "var(--text-muted, #cbd5e1)", fontSize: "0.85rem", lineHeight: "1.6", marginBottom: "0.25rem" }}>
                  {f}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setPlan(p.id)}
              style={{
                width: "100%",
                padding: "0.75rem",
                borderRadius: "8px",
                background: plan === p.id ? "linear-gradient(135deg, #10b981, #059669)" : "transparent",
                color: "var(--text, #ffffff)",
                fontWeight: "800",
                fontSize: "0.95rem",
                border: plan === p.id ? "none" : "1px solid var(--border, rgba(255, 255, 255, 0.15))",
                cursor: "pointer",
              }}
            >
              {plan === p.id ? "Seleccionar" : "Seleccionar"}
            </button>
          </div>
        ))}
      </div>

      {plan && (
        <div style={{ marginTop: "2rem" }}>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            style={{
              width: "100%",
              padding: "0.85rem",
              borderRadius: "8px",
              background: loading ? "var(--text-muted, #64748b)" : "linear-gradient(135deg, #10b981, #059669)",
              color: "#ffffff",
              fontWeight: "800",
              fontSize: "1rem",
              border: "none",
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.65 : 1,
            }}
          >
            {loading ? "Creando pago..." : "Pagar con tarjeta"}
          </button>
        </div>
      )}
    </div>
  );
}
