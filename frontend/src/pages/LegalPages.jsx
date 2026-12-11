import React, { useState } from "react";
import PublicHeader from "../components/PublicHeader.jsx";
import PublicFooter from "../components/PublicFooter.jsx";

const LegalLayout = ({ title, activePath, onNavigate, children }) => (
  <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg, #090d16)", color: "var(--text, #ffffff)" }}>
    <PublicHeader activePath={activePath} onNavigate={onNavigate} />
    <main style={{ flex: 1, padding: "3rem 1.5rem", maxWidth: "900px", margin: "0 auto", width: "100%" }}>
      <header style={{ marginBottom: "2.5rem", textAlign: "center" }}>
        <h1 style={{ fontSize: "2.5rem", fontWeight: "800", background: "linear-gradient(90deg, #10b981, #3b82f6)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", marginBottom: "0.5rem" }}>
          {title}
        </h1>
        <p style={{ color: "var(--text-muted, #94a3b8)", fontSize: "1rem" }}>Última actualización: 11 de Diciembre, 2026</p>
      </header>
      <article style={{ lineHeight: "1.75", fontSize: "1.05rem", background: "var(--surface-1, #0f172a)", padding: "2.5rem", borderRadius: "16px", border: "1px solid var(--border, rgba(255, 255, 255, 0.1))" }}>
        {children}
      </article>
    </main>
    <PublicFooter onNavigate={onNavigate} />
  </div>
);

export function PrivacyPage({ onNavigate }) {
  return (
    <LegalLayout title="Política de Privacidad" activePath="/privacidad" onNavigate={onNavigate}>
      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>1. Información que recopilamos</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        En F5Manager recopilamos únicamente la información básica indispensable para la operación y seguridad de su cuenta y la gestión de sus grupos deportivos: nombre o seudónimo, posición de juego preferida, número de teléfono (opcional) y dirección de correo electrónico.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>2. Uso de los Datos</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        Utilizamos la información recopilada exclusivamente para proporcionar los servicios de la plataforma: armado de equipos equilibrados, cálculo de estadísticas y rendimiento de jugador, control de asistencia a partidos y administración de tesorería y multas. No vendemos ni comerciamos con sus datos personales a terceros.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>3. Analítica y Medición de Campañas (GA4 y Meta Pixel / CAPI)</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        Utilizamos herramientas de analítica web y atribución publicitaria (Google Analytics 4 y Meta Pixel / Conversions API) para medir de forma agregada el rendimiento del sitio, visitas a páginas públicas, registros confirmados y conversiones de suscripción. No enviamos datos personales identificables (correo electrónico, teléfono ni nombres reales) ni información deportiva a estos servicios. Puedes desactivar la analítica o la medición publicitaria en cualquier momento desde «Preferencias de privacidad» en el pie de página o en la sección de Apariencia dentro de tu cuenta.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>4. Proveedores de Anuncios y Cookies (Google AdSense)</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        F5Manager puede utilizar proveedores publicitarios externos, como Google AdSense, en páginas públicas autorizadas. Estos proveedores emplean cookies para publicar anuncios basados en las visitas previas del usuario a este u otros sitios web. Los usuarios pueden gestionar o inhabilitar la publicidad personalizada en la <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary, #10b981)" }}>Configuración de anuncios de Google</a> o en <a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary, #10b981)" }}>aboutads.info</a>.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>5. Protección y Seguridad de la Información</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        Todas las conexiones e intercambios de datos en F5Manager se realizan cifrados bajo el protocolo HTTPS/SSL. La base de datos es administrada mediante la infraestructura segura de Supabase, aplicando cifrado en reposo e intercambio autenticado. Los pagos de suscripción se procesan a través de pasarelas externas certificadas (Recurrente); F5Manager no almacena números completos de tarjeta.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>6. Sus Derechos de Acceso y Cancelación</h2>
      <p>
        Los usuarios pueden consultar, modificar o solicitar la eliminación total de sus datos personales y cuenta en cualquier momento dentro del panel de perfil de la aplicación o escribiéndonos directamente a <a href="mailto:soporte@f5manager.lat" style={{ color: "var(--primary, #10b981)" }}>soporte@f5manager.lat</a>.
      </p>
    </LegalLayout>
  );
}

export function TermsPage({ onNavigate }) {
  return (
    <LegalLayout title="Términos y Condiciones de Uso" activePath="/terminos" onNavigate={onNavigate}>
      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>1. Aceptación de los Términos</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        Al acceder, navegar o utilizar la plataforma F5Manager (disponible en https://f5manager.lat), el usuario declara haber leído, entendido y aceptado estos Términos y Condiciones. Si no está de acuerdo con alguna de las disposiciones aquí establecidas, deberá abstenerse de utilizar la plataforma.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>2. Naturaleza del Servicio</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        F5Manager es un sistema de software como servicio (SaaS) diseñado como herramienta organizativa y analítica para partidos de fútbol 5 y eventos deportivos afines. F5Manager no administra instalaciones deportivas (canchas) de terceros ni actúa como intermediario bancario para las cuotas internas de cada grupo.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>3. Planes, Suscripciones y Cancelación</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        La participación como jugador en cualquier grupo es gratuita. Los organizadores pueden contratar planes de suscripción (como Organizador BASIC en modalidad mensual, trimestral, semestral o anual) procesados mediante pasarela segura. El organizador puede cancelar la renovación automática en cualquier momento desde el panel de facturación de su grupo; el plan continúa vigente hasta el cierre del período ya pagado y no se emiten reembolsos por períodos parciales.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>4. Conducta de los Usuarios y Responsabilidad de Cuentas</h2>
      <p style={{ marginBottom: "1.5rem" }}>
        Cada usuario es responsable de salvaguardar las credenciales de su cuenta. Se prohíbe el uso de la plataforma para fines ilícitos, suplantación de identidad o publicación de contenido difamatorio contra otros jugadores o administradores.
      </p>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>5. Limitación de Responsabilidad</h2>
      <p>
        F5Manager no asume responsabilidad alguna por lesiones físicas, imprevistos durante los partidos de fútbol, cancelaciones por parte de los complejos deportivos o disputas financieras internas entre los integrantes de un grupo deportivo.
      </p>
    </LegalLayout>
  );
}

export function ContactPage({ onNavigate }) {
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [groupFrequency, setGroupFrequency] = useState("semanal");
  const [groupSize, setGroupSize] = useState("10-14");
  const [consent, setConsent] = useState(false);
  const [hp, setHp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const inputStyle = {
    width: "100%",
    padding: "0.75rem 1rem",
    borderRadius: "8px",
    border: "1px solid var(--border, #334155)",
    background: "#0f172a",
    color: "#ffffff",
    fontSize: "1rem",
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/founder-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactName: contactName.trim(),
          email: email.trim(),
          city: city.trim(),
          groupFrequency,
          groupSize,
          consent,
          source: "direct",
          hp,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "No se pudo enviar tu solicitud. Escribinos a soporte@f5manager.lat.");
      }
      setSubmitted(true);
    } catch (err) {
      setError(err.message || "Error al enviar la solicitud.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <LegalLayout title="Contacto y Soporte" activePath="/contacto" onNavigate={onNavigate}>
      <p style={{ marginBottom: "2rem", fontSize: "1.1rem" }}>
        ¿Tenés alguna duda sobre F5 Manager, querés ayuda para configurar tu grupo o necesitás soporte técnico? Estamos a tu disposición.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1.5rem", marginBottom: "2.5rem" }}>
        <div style={{ padding: "1.5rem", background: "rgba(255, 255, 255, 0.03)", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.08)" }}>
          <h3 style={{ color: "var(--primary, #10b981)", marginBottom: "0.5rem" }}>Correo Electrónico</h3>
          <p style={{ margin: 0, fontWeight: "bold" }}>
            <a href="mailto:soporte@f5manager.lat" style={{ color: "#ffffff", textDecoration: "underline" }}>
              soporte@f5manager.lat
            </a>
          </p>
          <p style={{ fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)", marginTop: "0.25rem" }}>Respuesta estimada en menos de 24 horas hábiles.</p>
        </div>

        <div style={{ padding: "1.5rem", background: "rgba(255, 255, 255, 0.03)", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.08)" }}>
          <h3 style={{ color: "var(--primary, #10b981)", marginBottom: "0.5rem" }}>Desarrollador</h3>
          <p style={{ margin: 0, fontWeight: "bold" }}>InnovAI Gt</p>
          <p style={{ fontSize: "0.85rem", color: "var(--text-muted, #94a3b8)", marginTop: "0.25rem" }}>Guatemala, Centroamérica</p>
        </div>
      </div>

      <h2 style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginBottom: "1rem" }}>Solicitar contacto para tu grupo</h2>

      {submitted ? (
        <div role="status" style={{ padding: "1.5rem", borderRadius: "12px", background: "rgba(16, 185, 129, 0.12)", border: "1px solid rgba(16, 185, 129, 0.35)", color: "#e2e8f0" }}>
          <strong>¡Solicitud registrada!</strong> Recibimos tus datos correctamente y te responderemos al correo indicado. Si preferís empezar de inmediato, podés{" "}
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              onNavigate ? onNavigate("/login") : (window.location.href = "/login");
            }}
            style={{ color: "var(--primary, #10b981)", fontWeight: 700 }}
          >
            crear tu grupo directamente aquí
          </a>
          .
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          <input
            type="text"
            name="website"
            value={hp}
            onChange={(e) => setHp(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0 }}
          />
          <div>
            <label htmlFor="contact-name" style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Nombre Completo</label>
            <input id="contact-name" type="text" required minLength={2} maxLength={120} value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Ej. Carlos Mendoza" style={inputStyle} />
          </div>
          <div>
            <label htmlFor="contact-email" style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Correo Electrónico</label>
            <input id="contact-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tucorreo@ejemplo.com" style={inputStyle} />
          </div>
          <div>
            <label htmlFor="contact-city" style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Ciudad y País</label>
            <input id="contact-city" type="text" required minLength={2} maxLength={120} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ej. Ciudad de Guatemala / San Salvador" style={inputStyle} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
            <div>
              <label htmlFor="contact-freq" style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Frecuencia de partidos</label>
              <select id="contact-freq" value={groupFrequency} onChange={(e) => setGroupFrequency(e.target.value)} style={inputStyle}>
                <option value="semanal">Semanal</option>
                <option value="quincenal">Quincenal</option>
                <option value="mensual">Mensual</option>
                <option value="ocasional">Ocasional</option>
              </select>
            </div>
            <div>
              <label htmlFor="contact-size" style={{ display: "block", marginBottom: "0.5rem", fontWeight: "600" }}>Tamaño del grupo</label>
              <select id="contact-size" value={groupSize} onChange={(e) => setGroupSize(e.target.value)} style={inputStyle}>
                <option value="5-9">5 a 9 jugadores</option>
                <option value="10-14">10 a 14 jugadores</option>
                <option value="15-22">15 a 22 jugadores</option>
                <option value="23+">23 o más jugadores</option>
              </select>
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem", fontSize: "0.9rem", color: "var(--text-muted, #cbd5e1)", cursor: "pointer" }}>
            <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: "0.25rem" }} />
            <span>Acepto que F5 Manager me contacte por correo electrónico para responder esta consulta, conforme a la Política de Privacidad.</span>
          </label>
          {error && (
            <div role="alert" style={{ padding: "0.75rem 1rem", borderRadius: "8px", background: "rgba(239, 68, 68, 0.15)", border: "1px solid rgba(239, 68, 68, 0.4)", color: "#fecaca", fontSize: "0.9rem" }}>
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            style={{ padding: "0.85rem 1.5rem", borderRadius: "8px", background: "linear-gradient(135deg, #10b981, #059669)", color: "#ffffff", fontWeight: "bold", border: "none", cursor: submitting ? "not-allowed" : "pointer", fontSize: "1rem", opacity: submitting ? 0.7 : 1 }}
          >
            {submitting ? "Enviando..." : "Enviar solicitud"}
          </button>
        </form>
      )}
    </LegalLayout>
  );
}
