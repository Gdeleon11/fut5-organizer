import { useEffect, useState } from "react";
import { AuthLayout, AuthNotice, AuthSubmit } from "./auth/AuthLayout.jsx";

/* Startup screens for a signed-in user. Each loading phase says what is happening; after
 * SLOW_MS it offers a retry so a slow or failed request never hides behind a permanent spinner. */
const SLOW_MS = 12000;

const PHASES = {
  session: { title: "Revisando tu sesión", message: "Un momento…", step: 0 },
  redirect: { title: "Abriendo tu panel", message: "Te llevamos a tus partidos…", step: 0 },
  profile: { title: "Preparando tu perfil", message: "Cargando tus datos de jugador…", step: 1 },
  groups: { title: "Buscando tus grupos", message: "Revisando a qué grupos perteneces…", step: 2 },
  data: { title: "Cargando partidos", message: "Trayendo partidos, asistencias y cobros del grupo…", step: 3 },
};
const STEPS = ["Sesión", "Perfil", "Grupos", "Partidos"];

export default function StartupState({ phase, message, onRetry, onSignOut }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (phase === "error") return undefined;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "error") {
    return (
      <div data-startup="error">
        <AuthLayout
          view="startup-error"
          eyebrow="F5 Manager"
          title="No pudimos cargar tu panel"
          lede="Tus datos están seguros y no se modificaron."
        >
          <AuthNotice tone="error">
            <span><strong>No pudimos cargar tu panel.</strong> {message || "Hubo un problema de conexión."}</span>
          </AuthNotice>
          <div className="f5a-actions-row">
            {onRetry && (
              <AuthSubmit type="button" onClick={onRetry}>
                Reintentar
              </AuthSubmit>
            )}
            {onSignOut && (
              <button type="button" className="f5a-link is-muted" onClick={onSignOut}>
                Cerrar sesión
              </button>
            )}
          </div>
        </AuthLayout>
      </div>
    );
  }

  const info = PHASES[phase] || PHASES.session;
  return (
    <div data-startup={phase}>
      <AuthLayout
        view="startup"
        eyebrow="F5 Manager"
        title={info.title}
        lede={info.message}
      >
        <div role="status" aria-live="polite" aria-busy="true" style={{ display: "grid", gap: "1rem", justifyItems: "center" }}>
          <div className="f5a-startup-spinner" aria-hidden="true" />
          <ol className="f5a-startup-steps" aria-label="Progreso de carga" style={{ width: "100%" }}>
            {STEPS.map((label, i) => (
              <li key={label} className={i < info.step ? "is-done" : i === info.step ? "is-current" : ""}>{label}</li>
            ))}
          </ol>
          {slow && (
            <div style={{ display: "grid", gap: "0.75rem", width: "100%" }}>
              <AuthNotice tone="info">
                <span>Está tardando más de lo normal. Revisa tu conexión.</span>
              </AuthNotice>
              <AuthSubmit type="button" variant="ghost" onClick={() => (onRetry ? onRetry() : window.location.reload())}>
                Reintentar
              </AuthSubmit>
            </div>
          )}
        </div>
      </AuthLayout>
    </div>
  );
}
