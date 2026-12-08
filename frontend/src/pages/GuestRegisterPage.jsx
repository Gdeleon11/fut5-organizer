import { useState, useEffect } from "react";
import { api } from "../api.js";
import { AuthLayout, AuthNotice, AuthSubmit } from "../components/auth/AuthLayout.jsx";

export default function GuestRegisterPage({ token }) {
  const [match, setMatch] = useState(null);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const data = await api.getPublicMatchForGuest(token);
        if (!data) {
          setError("Enlace inválido o partido no disponible para invitados.");
        } else {
          setMatch(data);
        }
      } catch (err) {
        setError(err?.message || "Enlace inválido.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Escribe tu nombre.");
      return;
    }
    setSubmitting(true);
    try {
      await api.registerGuest(token, name.trim());
      setSuccess(true);
    } catch (err) {
      setError(err.message || "Error al registrarse.");
    } finally {
      setSubmitting(false);
    }
  }

  const dateLabel = match?.match_date
    ? new Date(match.match_date + "T12:00:00").toLocaleDateString("es-GT")
    : "";

  if (loading) {
    return (
      <AuthLayout view="guest" eyebrow="Invitación" title="Cargando partido" lede="Un momento…">
        <div role="status" aria-busy="true" style={{ display: "grid", justifyItems: "center", padding: "1rem 0" }}>
          <div className="f5a-startup-spinner" aria-hidden="true" />
        </div>
      </AuthLayout>
    );
  }

  if (error && !match) {
    return (
      <AuthLayout view="guest" eyebrow="Invitación" title="Partido no disponible" lede="Pide al organizador un enlace actualizado.">
        <AuthNotice tone="error">{error}</AuthNotice>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout
        view="guest"
        eyebrow="Confirmación"
        title="Te registraste"
        lede={`Ya estás anotado para ${match?.title || "el partido"}. El organizador te asignará a un equipo.`}
      >
        <AuthNotice tone="success">
          <span>{dateLabel ? `Fecha del partido: ${dateLabel}` : "Tu lugar quedó registrado."}</span>
        </AuthNotice>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      view="guest"
      eyebrow="Invitación a partido"
      title={match?.title || "Partido"}
      lede={[dateLabel, match?.start_time ? match.start_time.slice(0, 5) : "", match?.venue_name].filter(Boolean).join(" · ") || "Anota tu nombre para confirmar asistencia."}
    >
      {error && <AuthNotice tone="error">{error}</AuthNotice>}
      <form className="f5a-form auth-form" onSubmit={handleSubmit} noValidate>
        <label>
          Tu nombre
          <input
            autoFocus
            placeholder="Ej. Juan Pérez"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <AuthSubmit busy={submitting} busyLabel="Confirmando…">
          Confirmar asistencia
        </AuthSubmit>
      </form>
    </AuthLayout>
  );
}
