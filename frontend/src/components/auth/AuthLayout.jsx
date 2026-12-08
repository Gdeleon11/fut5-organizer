import { CheckCircle2, CircleAlert, Info, Loader2, Lock } from "lucide-react";
import "./auth.css";

/*
 * Identidad común de acceso (registro, inicio de sesión, recuperación, contraseña nueva y
 * primer grupo). Solo presentación: cada pantalla conserva su lógica de autenticación,
 * invitaciones, UTMs, GA4 y promociones. Siempre oscuro y de alto contraste, sin leer la
 * apariencia interna del usuario.
 */
const DEFAULT_POINTS = [
  "Confirmaciones en un toque, sin listas en el chat",
  "Equipos equilibrados al instante",
  "Cobros, multas y estadísticas en orden",
];

export function AuthLayout({ view, eyebrow, title, lede, children, points = DEFAULT_POINTS, brandFoot = "Para jugadores es gratis, siempre.", wide = false }) {
  return (
    <div className="f5a" data-view={view}>
      <aside className="f5a-brand" aria-label="F5 Manager">
        <div className="f5a-logo">
          <img src="/brand/f5-club.svg" alt="" width="40" height="40" />
          <span>F5 Manager</span>
        </div>
        <div className="f5a-brand-body">
          <p className="f5a-claim">Menos mensajes.<br /><em>Más fútbol.</em></p>
          <ul className="f5a-points">
            {points.map((p) => (
              <li key={p}><CheckCircle2 size={18} aria-hidden="true" /> {p}</li>
            ))}
          </ul>
        </div>
        <p className="f5a-brand-foot">{brandFoot}</p>
      </aside>

      <main className="f5a-main">
        <section className={`f5a-card ${wide ? "is-wide" : ""}`}>
          <header className="f5a-head">
            {eyebrow && <p className="f5a-eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
            {lede && <p className="f5a-lede">{lede}</p>}
          </header>
          {children}
        </section>
        <p className="f5a-secure"><Lock size={13} aria-hidden="true" /> Conexión segura · Tus datos solo se comparten dentro de tu grupo</p>
      </main>
    </div>
  );
}

const NOTICE_ICON = { error: CircleAlert, success: CheckCircle2, info: Info };

/** Estados de error, confirmación e información con el mismo formato en todo el acceso. */
export function AuthNotice({ tone = "info", children, className = "" }) {
  const Icon = NOTICE_ICON[tone] || Info;
  return (
    <div className={`f5a-notice is-${tone} ${className}`} role={tone === "error" ? "alert" : "status"}>
      <Icon size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/** Botón principal con estado de carga accesible (aria-busy) y texto que describe la acción. */
export function AuthSubmit({ busy, busyLabel, children, variant = "primary", type = "submit", disabled, ...rest }) {
  return (
    <button {...rest} type={type} className={`f5a-btn is-${variant}`} disabled={Boolean(busy || disabled)} aria-busy={busy ? "true" : undefined}>
      {busy && <Loader2 className="f5a-spin" size={18} aria-hidden="true" />}
      <span>{busy ? busyLabel : children}</span>
    </button>
  );
}
