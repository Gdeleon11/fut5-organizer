import { setOnboardingIntent } from "../onboardingIntent.js";
import React, { useState, useEffect } from "react";
import PublicHeader from "../components/PublicHeader.jsx";
import PublicFooter from "../components/PublicFooter.jsx";
import AdBanner from "../components/AdBanner.jsx";
import { track } from "../analytics.js";
import { api } from "../api.js";
import { PERIODS, PERIOD_LABELS, currencyForCountry, formatMoney, quote } from "../billing/pricing.js";
import {
  resolveCountry,
  getCountryExpression,
  getCountryLabel,
  AVAILABLE_COUNTRIES,
  setStoredCountry,
  DEFAULT_EXPRESSION,
} from "../locales/index.js";
import { REGIONAL_LANDING_COPY } from "../seo/routesMeta.js";

/** Total for the selected period, monthly equivalent, renewal and real savings. */
function PlanPrice({ plan, months, currency = "GTQ" }) {
  const big = { fontSize: "2rem", fontWeight: "900", color: "var(--text, #ffffff)" };
  const small = { color: "var(--text-muted, #cbd5e1)", fontSize: "0.85rem", lineHeight: 1.5 };
  if (!plan.tier) return <div style={{ ...big, marginBottom: "0.5rem" }}>{plan.price}</div>;
  if (plan.soon) {
    return (
      <div style={{ marginBottom: "0.75rem" }} data-testid={`landing-price-${plan.tier}`}>
        <div style={{ ...big, fontSize: "1.4rem" }}>No disponible</div>
        <div style={{ ...small, fontWeight: 800 }}>Todavía no está a la venta.</div>
      </div>
    );
  }
  const q = quote(plan.tier, months, currency);
  const formatQ = (c) => formatMoney(c, currency);
  return (
    <div style={{ marginBottom: "0.75rem" }} data-testid={`landing-price-${plan.tier}`}>
      {q.tagline && (
        <div style={{ display: "inline-block", background: "#39e55a", color: "#05200c", borderRadius: 999, padding: "2px 10px", fontSize: "0.75rem", fontWeight: 800, marginBottom: 6 }}>
          {q.tagline}
        </div>
      )}
      <div style={big}>
        {formatQ(q.total)} <span style={{ fontSize: "1rem", fontWeight: 700 }}>/ {q.months === 1 ? "mes" : `${q.months} meses`}</span>
      </div>
      {q.months > 1 && <div style={small}>Equivale a {formatQ(q.monthlyEquivalent)}/mes</div>}
      <div style={small}>Se renueva {q.renewal}. Cancelas la renovación cuando quieras.</div>
      {q.savings > 0 && <div style={{ ...small, fontWeight: 800, color: "#39e55a" }}>Ahorras {formatQ(q.savings)} ({q.savingsPct}%) frente al pago mensual</div>}
      {q.months > 1 && q.savings === 0 && <div style={small}>Mismo precio que pagar mes a mes</div>}
    </div>
  );
}

/**
 * F5 Manager — Landing comercial (Revenue V1).
 *
 * Copy aprobado en el kit de lanzamiento (2026-11-28) y actualizado para
 * el modelo de suscripción Revenue V1 (Jugador gratis / Organizador Q10/mes
 * / Organizador Plus Q50/mes). Reutiliza la identidad, navegación y
 * componentes públicos existentes. No incluye afirmaciones no sustentadas
 * («plataforma #1», garantías absolutas, promesas de IA no verificadas ni
 * notificaciones automáticas que todavía no funcionan).
 */
export default function LandingPage({ onLogin, onNavigate, region = "intl" }) {
  const regionalCopy = REGIONAL_LANDING_COPY[region] || REGIONAL_LANDING_COPY.intl;
  const fixedCountry = region === "gt" ? "GT" : region === "sv" ? "SV" : null;
  const [activeFaq, setActiveFaq] = useState(null);
  const [pricePeriod, setPricePeriod] = useState(1);
  const [promoCode, setPromoCode] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState(null);
  const [promoValid, setPromoValid] = useState(null);
  const [promoData, setPromoData] = useState(null);
  const [country, setCountry] = useState(fixedCountry);
  const [countryResolved, setCountryResolved] = useState(Boolean(fixedCountry));

  useEffect(() => {
    if (fixedCountry) {
      setCountry(fixedCountry);
      setCountryResolved(true);
      return undefined;
    }
    let mounted = true;
    resolveCountry().then((code) => {
      if (mounted) {
        setCountry(code);
        setCountryResolved(true);
      }
    });
    return () => { mounted = false; };
  }, [fixedCountry]);

  // Display currency only: the organizer confirms the definitive market and
  // currency in the group's billing panel before paying.
  const priceCurrency = country ? currencyForCountry(country) : "GTQ";
  const fmt = (cents) => formatMoney(cents, priceCurrency);
  const basicPrices = PERIODS.map((m) => fmt(quote("basic", m, priceCurrency).total));
  const countryExpression = country ? getCountryExpression(country) : DEFAULT_EXPRESSION;
  const countryLabel = country ? getCountryLabel(country) : "";

  function handleCountrySelect(code) {
    setStoredCountry(code);
    setCountry(code);
    if (onNavigate) {
      if (code === "GT" && region !== "gt") onNavigate("/gt");
      else if (code === "SV" && region !== "sv") onNavigate("/sv");
      else if (code === "OTHER" && region !== "intl") onNavigate("/");
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Selector de país (manual, recuerda preferencia en localStorage)   */
  /* ------------------------------------------------------------------ */

  const pains = [
    {
      title: "¿Quién juega?",
      text: "Lista de confirmaciones y cupos por partido, sin perseguir respuestas entre cien mensajes de WhatsApp.",
    },
    {
      title: "¿Cómo armamos equipos parejos?",
      text: "Alineaciones basadas en posiciones y datos disponibles, sin discusiones en la cancha.",
    },
    {
      title: "¿Quién pagó y qué pasó en cancha?",
      text: "Control de cuotas y registro de resultados y estadísticas, todo en un solo lugar.",
    },
  ];

  const blocks = [
    {
      title: "Convocatorias y asistencia",
      text: "Invita a jugadores y consulta quién confirmó cada partido.",
    },
    {
      title: "Partidos semanales",
      text: "Configura una recurrencia y prepara los próximos encuentros cuando el administrador abre el grupo o pulsa «Generar ahora».",
    },
    {
      title: "Equipos equilibrados",
      text: "Genera alineaciones basadas en posiciones y valoración disponible; no asegura igualdad perfecta.",
    },
    {
      title: "Mi FIFA y estadísticas",
      text: "Tarjetas compartibles, goles, asistencias y reconocimientos registrados y validados.",
    },
    {
      title: "Campeonatos informales",
      text: "Calendario, tabla, resultados y campeón para los formatos actualmente soportados.",
    },
    {
      title: "Caja y cuotas",
      text: "Organiza quién debe y registra pagos y comprobantes; no es procesamiento de pagos en línea.",
    },
  ];

  const steps = [
    { number: "1", title: "Crea tu cuenta y tu grupo", text: "Regístrate gratis y ponle nombre a tu grupo de fútbol." },
    { number: "2", title: "Organiza un partido e invita a los jugadores", text: "Define fecha, hora y cancha; comparte el enlace por WhatsApp." },
    { number: "3", title: "Recibe confirmaciones y arma equipos", text: "Cada jugador confirma por su cuenta y se arman alineaciones parejas." },
    { number: "4", title: "Juega, registra el resultado y comparte", text: "Carga goles, asistencias y MVP; comparte el resumen con el grupo." },
  ];

  const faqs = [
    {
      q: "¿Es gratis?",
      a: `Sí. Los jugadores participan gratis en cualquier grupo, siempre. El organizador paga BASIC por grupo: ${basicPrices[0]} mensual, ${basicPrices[1]} trimestral, ${basicPrices[2]} semestral o ${basicPrices[3]} anual${priceCurrency === "USD" ? " (en dólares)" : ""}.`,
    },
    {
      q: "¿Qué incluye el plan Básico?",
      a: `Desde ${basicPrices[0]}/mes (o ${basicPrices[3]} al año: paga 10 meses, disfruta 12). Incluye creación ilimitada de partidos, convocatorias, confirmaciones de asistencia, generación de equipos equilibrados y control de cuotas básico. Incluye publicidad en la vista del organizador. Podés cancelar la renovación cuando quieras; el plan sigue vigente hasta el final del período pagado.`,
    },
    {
      q: "¿Qué es el plan Plus?",
      a: "No disponible por ahora. Será todo lo del plan Básico y sin publicidad dentro de tu grupo. Todavía no está a la venta.",
    },
    {
      q: "¿Tengo que instalar una aplicación?",
      a: "Funciona desde el navegador del teléfono y la computadora. No se prometen apps nativas en App Store o Play Store.",
    },
    {
      q: "¿Mis jugadores deben registrarse?",
      a: "Para acceder a las funciones de miembro y confirmar asistencia deben seguir el flujo de invitación y registro correspondiente. Los jugadores siempre participan gratis.",
    },
    {
      q: "¿F5 envía recordatorios automáticos por WhatsApp?",
      a: "Todavía no. Puedes compartir invitaciones y contenido por WhatsApp; el envío automático de recordatorios es una función futura.",
    },
    {
      q: "¿Puedo gestionar un partido cada semana?",
      a: "Sí. El organizador configura una recurrencia semanal y el sistema prepara el horizonte de encuentros al entrar al grupo o al activar la generación manual.",
    },
  ];

  const plans = [
    {
      name: "Jugador",
      price: "Gratis",
      description: "Participa en cualquier grupo, confirma asistencia y juega gratis.",
      features: [
        "Participa en cualquier grupo",
        "Confirma asistencia a partidos",
        "Ve equipos generados",
        "Estadísticas personales",
      ],
    },
    {
      name: "Organizador BASIC",
      tier: "basic",
      description: "Organiza tu propio grupo de fútbol con todas las herramientas de administración.",
      features: [
        "Crea y gestiona tu propio grupo",
        "Convoca jugadores y gestiona asistencias",
        "Genera equipos equilibrados",
        "Control de cuotas y caja básica",
        "Publicidad en la vista del organizador",
      ],
      cta: "Empezar con BASIC",
    },
    {
      name: "Organizador PLUS",
      tier: "plus",
      soon: true,
      description: "No disponible por ahora: todo lo de BASIC y sin publicidad dentro de tu grupo.",
      features: ["Todo lo del plan BASIC", "Sin publicidad en tu grupo (en preparación)"],
      cta: "No disponible",
    },
  ];
  plans[0].cta = "Crear cuenta gratis";

  useEffect(() => {
    track("landing_view", { page: regionalCopy.path, country_region: region }, { dedupe: "session" });
  }, [regionalCopy.path, region]);

  const handleSignup = () => {
    track("signup_start", { source: "landing_hero", country_region: region }, { dedupe: "session" });
    // /gt y /sv: recordar el país elegido por la visita (solo precarga el
    // selector de facturación; el organizador igual confirma país y moneda).
    if (fixedCountry) setStoredCountry(fixedCountry);
    // El CTA principal es el recorrido del organizador (el jugador entra por invitación).
    setOnboardingIntent("organizer");
    // Si se validó un código promocional, persistirlo para que la creación de
    // el grupo (tras el registro) lo canjee automáticamente.
    if (promoCode.trim() && promoValid) {
      try { localStorage.setItem("fut5_promo_code", promoCode.trim()); } catch {}
    }
    onLogin?.("signup");
  };

  const handlePromoCode = async () => {
    if (!promoCode.trim()) return;
    setPromoLoading(true);
    setPromoError(null);
    try {
      const codeData = await api.validatePromoCode(promoCode);
      setPromoValid(codeData);
      setPromoData(codeData);
    } catch (err) {
      setPromoError(err.message || "Código no válido");
      setPromoValid(null);
    } finally {
      setPromoLoading(false);
    }
  };


  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg, #090d16)", color: "var(--text, #ffffff)" }}>
      <PublicHeader activePath={regionalCopy.path} onNavigate={onNavigate} />

      {/* Publicidad — solo en páginas públicas autorizadas */}
      <AdBanner
        dataAdSlot={import.meta.env.VITE_ADSENSE_SLOT || ""}
        dataAdFormat="auto"
        fullWidthResponsive="true"
        pageContext="landing"
      />

      {/* Selector de país / región (manual, recuerda preferencia) */}
      {countryResolved && (
        <div style={{ padding: "0.75rem 1.25rem", background: "var(--surface-1, #0f172a)", borderBottom: "1px solid var(--border, rgba(255,255,255,0.05))" }}>
          <div style={{ maxWidth: "1100px", margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.45rem 0.6rem", fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)" }}>
            <span style={{ fontWeight: 700, color: "var(--text, #ffffff)", whiteSpace: "nowrap" }}>Región:</span>
            {AVAILABLE_COUNTRIES.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => handleCountrySelect(c.code)}
                style={{
                  padding: "0.3rem 0.65rem",
                  borderRadius: 8,
                  border: `1px solid ${country === c.code ? "#39e55a" : "transparent"}`,
                  background: country === c.code ? "rgba(57, 229, 90, 0.14)" : "transparent",
                  color: country === c.code ? "#ffffff" : "inherit",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  minHeight: "32px",
                }}
              >
                {c.label}
              </button>
            ))}
            <span style={{ marginLeft: "auto", fontSize: "0.75rem", opacity: 0.7, whiteSpace: "nowrap" }}>
              Expresión local: "{countryExpression}"
            </span>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section
        aria-label="Hero"
        style={{
          padding: "5rem 1.5rem 4rem",
          textAlign: "center",
          maxWidth: "1100px",
          margin: "0 auto",
          width: "100%",
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "0.4rem 1rem",
            borderRadius: "20px",
            background: "rgba(57, 229, 90, 0.12)",
            border: "1px solid rgba(57, 229, 90, 0.35)",
            color: "#39e55a",
            fontWeight: "700",
            fontSize: "0.9rem",
            marginBottom: "1.5rem",
          }}
        >
          {regionalCopy.eyebrow} {region === "intl" && countryResolved && countryExpression !== DEFAULT_EXPRESSION && `— En ${countryLabel} se dice "${countryExpression}".`}
        </div>

        <h1
          style={{
            fontSize: "clamp(2.5rem, 5vw, 4rem)",
            fontWeight: "900",
            lineHeight: "1.15",
            letterSpacing: "-0.02em",
            marginBottom: "1.5rem",
            color: "#ffffff",
          }}
        >
          {regionalCopy.h1}
        </h1>

        <p
          style={{
            fontSize: "1.25rem",
            color: "var(--text-muted, #94a3b8)",
            maxWidth: "800px",
            margin: "0 auto 1.25rem",
            lineHeight: "1.7",
          }}
        >
          {regionalCopy.subtitle}
        </p>

        <p
          style={{
            fontSize: "0.95rem",
            color: "#39e55a",
            fontWeight: 700,
            margin: "0 auto 2.25rem",
          }}
        >
          {regionalCopy.localNote}
        </p>

        <div style={{ display: "flex", justifyContent: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "3rem" }}>
          {/* Campo de código promocional */}
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.75rem" }}>
            <input
              type="text"
              placeholder="Código promocional (opcional)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.trim().toUpperCase())}
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "8px",
                border: "1px solid var(--border, rgba(255, 255, 255, 0.15))",
                background: "rgba(0, 0, 0, 0.2)",
                color: "#ffffff",
                fontSize: "0.95rem",
                width: "260px",
                maxWidth: "100%",
              }}
            />
            <button
              type="button"
              onClick={handlePromoCode}
              disabled={promoLoading || !promoCode.trim()}
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "8px",
                background: promoLoading ? "var(--text-muted, #64748b)" : "#39e55a",
                color: "#05200c",
                fontWeight: "800",
                fontSize: "0.9rem",
                border: "none",
                cursor: promoLoading ? "not-allowed" : "pointer",
                opacity: promoLoading ? 0.6 : 1,
                whiteSpace: "nowrap",
              }}
            >
              {promoLoading ? "Verificando…" : "Validar código"}
            </button>
          </div>
          {promoError && (
            <p style={{ fontSize: "0.8rem", color: "#fca5a5", marginTop: "0.5rem", marginLeft: "0" }}>
              {promoError}
            </p>
          )}
          {promoValid && promoData && (
            <p style={{ fontSize: "0.8rem", color: "#39e55a", marginTop: "0.5rem", marginLeft: "0" }}>
              ✓ Código válido: {promoData.free_days} días gratis en plan {promoData.plan_tier === "basic" ? "Básico" : "Plus"}
            </p>
          )}
          <button
            type="button"
            onClick={handleSignup}
            style={{
              padding: "1rem 2.25rem",
              borderRadius: "12px",
              background: "#39e55a",
              color: "#05200c",
              fontWeight: "800",
              fontSize: "1.15rem",
              border: "none",
              cursor: "pointer",
              boxShadow: "0 10px 25px rgba(57, 229, 90, 0.28)",
              transition: "transform 0.2s ease",
            }}
          >
            Crear mi grupo gratis
          </button>
          <a
            href="/caracteristicas"
            onClick={(e) => { e.preventDefault(); onNavigate ? onNavigate("/caracteristicas") : window.location.href = "/caracteristicas"; }}
            style={{
              padding: "1rem 2rem",
              borderRadius: "12px",
              background: "var(--surface-1, #0f172a)",
              color: "var(--text, #ffffff)",
              fontWeight: "700",
              fontSize: "1.15rem",
              textDecoration: "none",
              border: "1px solid var(--border, rgba(255, 255, 255, 0.15))",
            }}
          >
            Explorar funciones
          </a>
        </div>

        {/* Micropromesa */}
        <p
          style={{
            fontSize: "1rem",
            color: "var(--text-muted, #94a3b8)",
            maxWidth: "700px",
            margin: "0 auto",
            lineHeight: "1.6",
          }}
        >
          Jugadores: gratis. Organizadores BASIC: desde {basicPrices[0]}/mes o {basicPrices[3]} al año (paga 10 meses, disfruta 12). Cada jugador confirma por su cuenta.
        </p>

        {/* Tres dolores */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "1.5rem",
            marginBottom: "3rem",
          }}
        >
          {pains.map((p, idx) => (
            <div key={idx} style={{ textAlign: "left" }}>
              <h4 style={{ fontSize: "1.1rem", fontWeight: "800", marginBottom: "0.5rem", color: "var(--text, #ffffff)" }}>{p.title}</h4>
              <p style={{ color: "var(--text-muted, #cbd5e1)", fontSize: "0.95rem", lineHeight: "1.6", margin: 0 }}>{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Seis bloques funcionales */}
      <section
        style={{
          padding: "4rem 1.5rem",
          background: "rgba(255, 255, 255, 0.015)",
          borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.05))",
        }}
      >
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <h2 style={{ fontSize: "2rem", fontWeight: "800", marginBottom: "1rem", color: "var(--text, #ffffff)" }}>
              Lo que puedes hacer con F5 Manager
            </h2>
            <p style={{ color: "var(--text-muted, #94a3b8)", fontSize: "1.1rem", maxWidth: "750px", margin: "0 auto", lineHeight: "1.7" }}>
              Funcionalidades pensadas para organizadores de grupos de fútbol semanales.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "2rem" }}>
            {blocks.map((b, idx) => (
              <div key={idx} style={{
                padding: "2rem",
                background: "var(--surface-1, #0f172a)",
                borderRadius: "16px",
                border: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
              }}>
                <h3 style={{ fontSize: "1.2rem", fontWeight: "800", marginBottom: "0.75rem", color: "var(--text, #ffffff)" }}>{b.title}</h3>
                <p style={{ color: "var(--text-muted, #cbd5e1)", lineHeight: "1.6", fontSize: "0.95rem", margin: 0 }}>{b.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Precios y planes */}
      <section
        style={{
          padding: "5rem 1.5rem",
          background: "rgba(255, 255, 255, 0.015)",
          borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.05))",
        }}
      >
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "3rem" }}>
            <h2 style={{ fontSize: "2rem", fontWeight: "800", marginBottom: "1rem", color: "var(--text, #ffffff)" }}>
              Elige tu plan
            </h2>
            <p style={{ color: "var(--text-muted, #94a3b8)", fontSize: "1.1rem", maxWidth: "750px", margin: "0 auto", lineHeight: "1.7" }}>
              Elige el plan que mejor se adapte a tu grupo. Los jugadores siempre participan gratis.
            </p>
          </div>
          <div role="radiogroup" aria-label="Período de facturación" style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", marginBottom: "2rem" }}>
            {PERIODS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={pricePeriod === m}
                data-testid={`landing-period-${m}`}
                onClick={() => setPricePeriod(m)}
                style={{
                  padding: "0.5rem 1rem",
                  borderRadius: 999,
                  fontWeight: 800,
                  cursor: "pointer",
                  border: "1px solid var(--border, rgba(255, 255, 255, 0.2))",
                  background: pricePeriod === m ? "#39e55a" : "transparent",
                  color: pricePeriod === m ? "#05200c" : "var(--text, #ffffff)",
                }}
              >
                {PERIOD_LABELS[m]}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "2rem" }}>
            {plans.map((plan) => (
              <div key={plan.name} style={{
                padding: "2rem",
                background: "var(--surface-1, #0f172a)",
                borderRadius: "16px",
                border: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
                display: "flex",
                flexDirection: "column",
              }}>
                <h3 style={{ fontSize: "1.2rem", fontWeight: "800", marginBottom: "0.5rem", color: "var(--text, #ffffff)" }}>{plan.name}</h3>
                <PlanPrice plan={plan} months={pricePeriod} currency={priceCurrency} />
                <p style={{ color: "var(--text-muted, #cbd5e1)", lineHeight: "1.6", fontSize: "0.95rem", marginBottom: "1rem" }}>{plan.description}</p>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, marginBottom: "1rem" }}>
                  {plan.features.map((f, i) => (
                    <li key={i} style={{ color: "var(--text-muted, #cbd5e1)", fontSize: "0.9rem", lineHeight: "1.6", marginBottom: "0.5rem" }}>
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={plan.soon ? undefined : handleSignup}
                  disabled={plan.soon}
                  style={{
                    marginTop: "auto",
                    width: "100%",
                    padding: "0.85rem",
                    borderRadius: "8px",
                    background: plan.soon ? "transparent" : "#39e55a",
                    color: plan.soon ? "var(--text-muted, #94a3b8)" : "#05200c",
                    fontWeight: "800",
                    fontSize: "1rem",
                    border: plan.soon ? "1px solid var(--border, rgba(255,255,255,0.18))" : "none",
                    cursor: "pointer",
                  }}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Cómo funciona */}
      <section style={{ padding: "5rem 1.5rem", maxWidth: "1100px", margin: "0 auto", width: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: "4rem" }}>
          <h2 style={{ fontSize: "2rem", fontWeight: "800", marginBottom: "1rem", color: "var(--text, #ffffff)" }}>
            Cómo funciona
          </h2>
          <p style={{ color: "var(--text-muted, #94a3b8)", fontSize: "1.1rem" }}>De la convocatoria al pitazo final en minutos.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "2rem" }}>
          {steps.map((step, idx) => (
            <div key={idx} style={{
              position: "relative",
              padding: "2rem 1.5rem",
              background: "var(--surface-1, #0f172a)",
              borderRadius: "16px",
              border: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
            }}>
              <div style={{ fontSize: "2.5rem", fontWeight: "900", color: "#39e55a", opacity: 0.9, marginBottom: "0.75rem" }}>
                {step.number}
              </div>
              <h3 style={{ fontSize: "1.15rem", fontWeight: "800", marginBottom: "0.5rem" }}>{step.title}</h3>
              <p style={{ color: "var(--text-muted, #cbd5e1)", fontSize: "0.92rem", lineHeight: "1.6", margin: 0 }}>{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Preguntas frecuentes */}
      <section
        style={{
          padding: "4rem 1.5rem",
          background: "rgba(255, 255, 255, 0.015)",
          borderTop: "1px solid var(--border, rgba(255, 255, 255, 0.05))",
        }}
      >
        <div style={{ maxWidth: "900px", margin: "0 auto" }}>
          <h2 style={{ fontSize: "2rem", textAlign: "center", fontWeight: "800", marginBottom: "2.5rem", color: "var(--text, #ffffff)" }}>
            Preguntas frecuentes
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {faqs.map((faq, idx) => (
              <div key={idx} style={{
                background: "var(--surface-1, #0f172a)",
                borderRadius: "12px",
                border: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
                overflow: "hidden",
              }}>
                <button
                  type="button"
                  onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                  style={{
                    width: "100%",
                    padding: "1.25rem 1.5rem",
                    background: "transparent",
                    border: "none",
                    color: "#ffffff",
                    fontWeight: "700",
                    fontSize: "1.05rem",
                    textAlign: "left",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span>{faq.q}</span>
                  <span style={{ color: "#39e55a", fontWeight: "bold" }}>{activeFaq === idx ? "−" : "+"}</span>
                </button>
                {activeFaq === idx && (
                  <div style={{ padding: "0 1.5rem 1.25rem", color: "var(--text-muted, #cbd5e1)", lineHeight: "1.6", fontSize: "0.95rem" }}>
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: "2rem" }}>
            <a
              href="/faq"
              onClick={(e) => { e.preventDefault(); onNavigate ? onNavigate("/faq") : window.location.href = "/faq"; }}
              style={{ color: "#39e55a", textDecoration: "none", fontWeight: "bold" }}
            >
              Ver todas las preguntas frecuentes →
            </a>
          </div>
        </div>
      </section>

      {/* Footer Público */}
      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
