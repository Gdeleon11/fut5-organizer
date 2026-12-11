import React from "react";
import { track } from "../analytics.js";

export default function PublicHeader({ activePath = "/", onNavigate }) {
  const navLinks = [
    { label: "Inicio", path: "/" },
    { label: "Funciones", path: "/caracteristicas" },
    { label: "Blog & Guías", path: "/blog" },
    { label: "Nosotros", path: "/nosotros" },
    { label: "Preguntas Frecuentes", path: "/faq" },
    { label: "Contacto", path: "/contacto" },
  ];

  const handleLinkClick = (e, path) => {
    e.preventDefault();
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.location.href = path;
    }
  };

  return (
    <header className="public-header" style={{
      background: "var(--surface-1, #0f172a)",
      borderBottom: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
      padding: "1rem 1.5rem",
      position: "sticky",
      top: 0,
      zIndex: 100,
      backdropFilter: "blur(10px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: "1rem"
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
        <a href="/" onClick={(e) => handleLinkClick(e, "/")} style={{ display: "flex", alignItems: "center", textDecoration: "none" }} aria-label="F5 Manager — Inicio">
          <img
            src="/brand/F5-logo-horizontal.svg"
            alt="F5 Manager — Menos mensajes. Más fútbol."
            style={{ height: "42px", width: "auto", objectFit: "contain", display: "block" }}
          />
        </a>
      </div>

      <nav style={{ display: "flex", alignItems: "center", gap: "1.25rem", flexWrap: "wrap" }}>
        {navLinks.map((link) => (
          <a
            key={link.path}
            href={link.path}
            onClick={(e) => handleLinkClick(e, link.path)}
            style={{
              color: activePath === link.path ? "var(--accent, #39e55a)" : "var(--text-secondary, #a9bdaf)",
              textDecoration: "none",
              fontWeight: activePath === link.path ? "700" : "500",
              fontSize: "0.95rem",
              transition: "color 0.2s ease"
            }}
          >
            {link.label}
          </a>
        ))}
      </nav>

      <div>
        <a
          href="/login"
          onClick={(e) => {
            if (activePath === "/" || activePath === "/gt" || activePath === "/sv") {
              const region = activePath === "/gt" ? "gt" : activePath === "/sv" ? "sv" : "intl";
              track("signup_start", { source: "public_header", country_region: region }, { dedupe: "session" });
            }
            handleLinkClick(e, "/login");
          }}
          style={{
            display: "inline-block",
            padding: "0.5rem 1.25rem",
            borderRadius: "8px",
            background: "#39e55a",
            color: "#05200c",
            fontWeight: "800",
            textDecoration: "none",
            fontSize: "0.95rem",
            boxShadow: "0 4px 14px rgba(57, 229, 90, 0.25)",
            transition: "transform 0.2s ease, boxShadow 0.2s ease"
          }}
        >
          Entrar a la App
        </a>
      </div>
    </header>
  );
}
