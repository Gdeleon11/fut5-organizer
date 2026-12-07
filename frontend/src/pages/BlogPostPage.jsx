import React from "react";
import PublicHeader from "../components/PublicHeader.jsx";
import PublicFooter from "../components/PublicFooter.jsx";
import { BLOG_POSTS } from "../blogData.js";

/** Renderiza negritas (**texto**), cursivas (*texto*) y enlaces ([texto](url)) de forma segura. */
function renderInline(text, onNavigate) {
  const tokens = [];
  const pattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const isInternal = href.startsWith("/");
        tokens.push(
          <a
            key={key++}
            href={href}
            {...(isInternal
              ? {
                  onClick: (e) => {
                    if (onNavigate) {
                      e.preventDefault();
                      onNavigate(href);
                    }
                  },
                }
              : { target: "_blank", rel: "noopener noreferrer" })}
            style={{ color: "var(--primary, #10b981)", textDecoration: "underline", fontWeight: 600 }}
          >
            {label}
          </a>,
        );
      }
    } else if (token.startsWith("**")) {
      tokens.push(
        <strong key={key++} style={{ color: "var(--text, #ffffff)", fontWeight: 700 }}>
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*")) {
      tokens.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export default function BlogPostPage({ slug, onNavigate }) {
  const post = BLOG_POSTS.find((p) => p.slug === slug);

  if (!post) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg, #090d16)", color: "var(--text, #ffffff)" }}>
        <PublicHeader activePath="/blog" onNavigate={onNavigate} />
        <main style={{ flex: 1, maxWidth: "700px", margin: "0 auto", padding: "4rem 1.5rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "2.25rem", fontWeight: 900, marginBottom: "1rem" }}>Artículo no encontrado (404)</h1>
          <p style={{ color: "var(--text-muted, #94a3b8)", marginBottom: "2rem" }}>
            El artículo que buscás no existe o cambió de dirección.
          </p>
          <a
            href="/blog"
            onClick={(e) => { e.preventDefault(); onNavigate ? onNavigate("/blog") : (window.location.href = "/blog"); }}
            style={{ display: "inline-block", padding: "0.75rem 1.5rem", borderRadius: "8px", background: "var(--primary, #10b981)", color: "#ffffff", fontWeight: 700, textDecoration: "none" }}
          >
            Ver todos los artículos del Blog
          </a>
        </main>
        <PublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

  const blocks = post.content
    .trim()
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg, #090d16)", color: "var(--text, #ffffff)" }}>
      <PublicHeader activePath="/blog" onNavigate={onNavigate} />

      <main style={{ flex: 1, maxWidth: "850px", margin: "0 auto", padding: "3rem 1.5rem", width: "100%" }}>
        <nav aria-label="Breadcrumb" style={{ marginBottom: "2rem" }}>
          <a
            href="/blog"
            onClick={(e) => { e.preventDefault(); onNavigate ? onNavigate("/blog") : (window.location.href = "/blog"); }}
            style={{ color: "var(--primary, #10b981)", textDecoration: "none", fontWeight: "bold", fontSize: "0.95rem" }}
          >
            ← Volver al Blog de F5Manager
          </a>
        </nav>

        <header style={{ marginBottom: "2.5rem" }}>
          <div style={{ display: "flex", gap: "1rem", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap" }}>
            <span style={{ padding: "0.3rem 0.8rem", borderRadius: "20px", background: "rgba(16, 185, 129, 0.15)", color: "var(--primary, #10b981)", fontSize: "0.85rem", fontWeight: "bold" }}>
              {post.category}
            </span>
            <span style={{ color: "var(--text-muted, #94a3b8)", fontSize: "0.85rem" }}>{post.date}</span>
            <span style={{ color: "var(--text-muted, #94a3b8)", fontSize: "0.85rem" }}>• {post.readTime}</span>
          </div>

          <h1 style={{ fontSize: "clamp(2rem, 4vw, 2.75rem)", fontWeight: "900", lineHeight: "1.25", color: "var(--text, #ffffff)", marginBottom: "1.25rem" }}>
            {post.title}
          </h1>

          <p style={{ fontSize: "1.2rem", color: "var(--text-muted, #cbd5e1)", lineHeight: "1.6", fontStyle: "italic", borderLeft: "4px solid var(--primary, #10b981)", paddingLeft: "1rem", margin: 0 }}>
            {post.summary}
          </p>
        </header>

        <article
          style={{
            background: "var(--surface-1, #0f172a)",
            padding: "2.5rem",
            borderRadius: "20px",
            border: "1px solid var(--border, rgba(255, 255, 255, 0.1))",
            lineHeight: "1.8",
            fontSize: "1.08rem",
            color: "var(--text, #e2e8f0)",
          }}
        >
          {blocks.map((block, idx) => {
            if (block.startsWith("#### ")) {
              return (
                <h4 key={idx} style={{ fontSize: "1.25rem", color: "#ffffff", marginTop: "1.75rem", marginBottom: "0.6rem", fontWeight: 700 }}>
                  {renderInline(block.slice(5), onNavigate)}
                </h4>
              );
            }
            if (block.startsWith("### ")) {
              return (
                <h3 key={idx} style={{ fontSize: "1.5rem", color: "var(--primary, #10b981)", marginTop: "2rem", marginBottom: "0.75rem", fontWeight: 700 }}>
                  {renderInline(block.slice(4), onNavigate)}
                </h3>
              );
            }
            if (block.startsWith("## ")) {
              return (
                <h2 key={idx} style={{ fontSize: "1.75rem", color: "#ffffff", marginTop: "2.25rem", marginBottom: "1rem", fontWeight: 800 }}>
                  {renderInline(block.slice(3), onNavigate)}
                </h2>
              );
            }
            if (block.startsWith("---")) {
              return <hr key={idx} style={{ border: 0, borderTop: "1px solid rgba(255, 255, 255, 0.1)", margin: "2rem 0" }} />;
            }
            if (block.startsWith("> ")) {
              return (
                <blockquote
                  key={idx}
                  style={{
                    margin: "1.75rem 0",
                    padding: "1rem 1.25rem",
                    borderLeft: "4px solid var(--primary, #10b981)",
                    background: "rgba(16, 185, 129, 0.08)",
                    borderRadius: "0 12px 12px 0",
                    color: "#f8fafc",
                  }}
                >
                  {renderInline(block.replace(/^>\s*/gm, ""), onNavigate)}
                </blockquote>
              );
            }
            if (/^-\s+/m.test(block) && block.startsWith("- ")) {
              const items = block.split(/\n-\s+/);
              return (
                <ul key={idx} style={{ paddingLeft: "1.5rem", marginBottom: "1.5rem" }}>
                  {items.map((it, iIdx) => (
                    <li key={iIdx} style={{ marginBottom: "0.5rem" }}>
                      {renderInline(it.replace(/^-\s+/, ""), onNavigate)}
                    </li>
                  ))}
                </ul>
              );
            }
            if (/^\d+\.\s+/.test(block)) {
              const items = block.split(/\n(?=\d+\.\s+)/);
              return (
                <ol key={idx} style={{ paddingLeft: "1.5rem", marginBottom: "1.5rem" }}>
                  {items.map((it, iIdx) => (
                    <li key={iIdx} style={{ marginBottom: "0.5rem" }}>
                      {renderInline(it.replace(/^\d+\.\s+/, ""), onNavigate)}
                    </li>
                  ))}
                </ol>
              );
            }
            return (
              <p key={idx} style={{ marginBottom: "1.5rem" }}>
                {renderInline(block, onNavigate)}
              </p>
            );
          })}
        </article>

        {/* Banner CTA al final del artículo (click to web, sin intermediarios) */}
        <section style={{ marginTop: "3rem", padding: "2.5rem", background: "linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(59, 130, 246, 0.12))", borderRadius: "16px", border: "1px solid rgba(16, 185, 129, 0.25)", textAlign: "center" }}>
          <h3 style={{ fontSize: "1.5rem", fontWeight: "800", marginBottom: "0.75rem" }}>¿Quieres aplicar esto en tu próximo partido?</h3>
          <p style={{ color: "var(--text-muted, #cbd5e1)", marginBottom: "1.5rem" }}>
            Crea tu grupo en F5 Manager directo desde el navegador. Tus jugadores participan gratis siempre; plan Organizador BASIC desde Q10/mes.
          </p>
          <a
            href="/login"
            onClick={(e) => { e.preventDefault(); onNavigate ? onNavigate("/login") : (window.location.href = "/login"); }}
            style={{ display: "inline-block", padding: "0.8rem 1.85rem", borderRadius: "8px", background: "linear-gradient(135deg, #10b981, #059669)", color: "#ffffff", fontWeight: "bold", textDecoration: "none" }}
          >
            Crear mi grupo ahora
          </a>
        </section>
      </main>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
}
