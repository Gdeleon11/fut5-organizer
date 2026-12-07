import React from "react";
import PublicHeader from "../components/PublicHeader.jsx";
import PublicFooter from "../components/PublicFooter.jsx";

export default function NotFoundPage({ onNavigate }) {
  const go = (e, path) => {
    e.preventDefault();
    if (onNavigate) onNavigate(path);
    else window.location.href = path;
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg, #090d16)", color: "var(--text, #ffffff)" }}>
      <PublicHeader activePath="" onNavigate={onNavigate} />
      <main style={{ flex: 1, maxWidth: "700px", margin: "0 auto", padding: "5rem 1.5rem", textAlign: "center" }}>
        <p style={{ color: "var(--primary, #10b981)", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "0.75rem" }}>
          Error 404
        </p>
        <h1 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", fontWeight: 900, marginBottom: "1rem" }}>
          Página no encontrada
        </h1>
        <p style={{ color: "var(--text-muted, #94a3b8)", fontSize: "1.1rem", lineHeight: 1.6, marginBottom: "2rem" }}>
          La dirección que buscaste no existe en F5 Manager. Podés volver al inicio o explorar nuestras guías de fútbol 5.
        </p>
        <div style={{ display: "flex", gap: "1rem", justifyContent: "center", flexWrap: "wrap" }}>
          <a
            href="/"
            onClick={(e) => go(e, "/")}
            style={{ padding: "0.8rem 1.5rem", borderRadius: "10px", background: "var(--primary, #10b981)", color: "#ffffff", fontWeight: 800, textDecoration: "none" }}
          >
            Ir al inicio
          </a>
          <a
            href="/blog"
            onClick={(e) => go(e, "/blog")}
            style={{ padding: "0.8rem 1.5rem", borderRadius: "10px", border: "1px solid var(--border, rgba(255,255,255,0.2))", color: "#ffffff", fontWeight: 700, textDecoration: "none" }}
          >
            Ver Blog de Fútbol 5
          </a>
        </div>
      </main>
      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
