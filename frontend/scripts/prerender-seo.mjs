/**
 * Post-build SEO static HTML & sitemap generator for F5 Manager.
 *
 * Genera archivos HTML estáticos por ruta pública en frontend/dist/ con:
 *  - <title>, <meta name="description">, <meta name="robots">, Open Graph, Twitter
 *  - <link rel="canonical"> auto-referenciado por ruta
 *  - <link rel="alternate" hreflang="..."> recíproco en /, /gt y /sv
 *  - JSON-LD específico por ruta (SoftwareApplication / BlogPosting)
 *  - Contenido HTML semántico inicial dentro de <div id="root"> para rastreadores
 *  - dist/404.html con noindex para respuestas HTTP 404 reales en Vercel
 *  - sitemap.xml actualizado en dist/ y public/
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAllPrerenderRoutes, OG_IMAGE, SITE_ORIGIN } from "../src/seo/routesMeta.js";
import { BLOG_POSTS } from "../src/blogData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const distDir = path.join(frontendDir, "dist");
const publicDir = path.join(frontendDir, "public");
const baseHtmlPath = path.join(distDir, "index.html");

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripMarkdown(md = "") {
  return String(md)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/^---$/gm, "")
    .trim();
}

function buildStaticBody(route) {
  const nav = `<header><nav aria-label="Navegación principal"><a href="/">F5 Manager</a> | <a href="/gt">Guatemala</a> | <a href="/sv">El Salvador</a> | <a href="/caracteristicas">Características</a> | <a href="/blog">Blog</a> | <a href="/faq">FAQ</a> | <a href="/contacto">Contacto</a> | <a href="/login">Crear mi grupo</a></nav></header>`;

  let contentHtml = `<p>${escapeHtml(route.lead || route.description)}</p>`;

  if (route.path === "/blog") {
    const items = BLOG_POSTS.map(
      (p) =>
        `<li><a href="/blog/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.summary)}</li>`,
    ).join("");
    contentHtml += `<ul>${items}</ul>`;
  } else if (route.post) {
    const paragraphs = stripMarkdown(route.post.content)
      .split(/\n\s*\n/)
      .filter(Boolean)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("");
    contentHtml += `<article>${paragraphs}</article><p><a href="/login">Crear mi grupo en F5 Manager</a></p>`;
  } else if (route.path === "/" || route.path === "/gt" || route.path === "/sv") {
    contentHtml += `<section><h2>Organizá tu grupo de fútbol 5 desde el navegador</h2><ul><li>Convocatorias y control de asistencia sin caos en WhatsApp</li><li>Generador de equipos equilibrados por posición y nivel</li><li>Control de cuotas, caja y comprobantes</li><li>Estadísticas, votación de MVP, tarjetas Mi FIFA y campeonatos</li></ul><p>Jugadores gratis siempre. Plan Organizador BASIC desde Q10/mes o Q100/año.</p><p><a href="/login">Crear mi grupo ahora</a></p></section>`;
  }

  return `${nav}<main><h1>${escapeHtml(route.h1 || route.title)}</h1>${contentHtml}</main><footer><p>F5 Manager — InnovAI Gt · <a href="/privacidad">Privacidad</a> · <a href="/terminos">Términos</a> · <a href="/contacto">Contacto</a></p></footer>`;
}

function renderHtml(template, route) {
  let html = template;

  // Replace <title>
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(route.title)}</title>`);

  // Replace meta description
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(route.description)}" />`,
  );

  // Replace canonical
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtml(route.canonical)}" />`,
  );

  // Remove existing hreflang tags and re-inject only for regional landings
  html = html.replace(/\s*<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>/gi, "");
  const hreflangBlock = (route.hreflangs || [])
    .map((h) => `    <link rel="alternate" hreflang="${escapeHtml(h.hreflang)}" href="${escapeHtml(h.href)}" />`)
    .join("\n");

  const robotsTag = `    <meta name="robots" content="${escapeHtml(route.robots || "index, follow")}" />`;
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    (m) => `${m}\n${robotsTag}${hreflangBlock ? `\n${hreflangBlock}` : ""}`,
  );

  // Open Graph & Twitter tags
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtml(route.canonical)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(route.title)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(route.description)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapeHtml(OG_IMAGE)}" />`,
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
  );

  // Replace JSON-LD block
  const jsonLdScripts = (route.jsonLd || [])
    .map((obj) => `<script type="application/ld+json">${JSON.stringify(obj)}</script>`)
    .join("\n    ");
  html = html.replace(
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    jsonLdScripts || "",
  );

  // Inject crawlable initial markup inside #root (replaced on React mount)
  const staticBody = buildStaticBody(route);
  html = html.replace('<div id="root"></div>', `<div id="root">${staticBody}</div>`);

  return html;
}

function buildSitemapXml(routes) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = routes
    .filter((r) => !r.is404 && r.robots !== "noindex, nofollow")
    .map((r) => {
      const xhtmlLinks = (r.hreflangs || [])
        .map(
          (h) =>
            `    <xhtml:link rel="alternate" hreflang="${escapeHtml(h.hreflang)}" href="${escapeHtml(h.href)}" />`,
        )
        .join("\n");
      return `  <url>
    <loc>${escapeHtml(r.canonical)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r.changefreq || "monthly"}</changefreq>
    <priority>${r.priority || "0.7"}</priority>${xhtmlLinks ? `\n${xhtmlLinks}` : ""}
  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

function main() {
  if (!fs.existsSync(baseHtmlPath)) {
    console.error("[prerender-seo] dist/index.html not found. Run vite build first.");
    process.exit(1);
  }
  const template = fs.readFileSync(baseHtmlPath, "utf8");
  const routes = getAllPrerenderRoutes();

  for (const route of routes) {
    const rendered = renderHtml(template, route);
    if (route.path === "/") {
      fs.writeFileSync(path.join(distDir, "index.html"), rendered, "utf8");
    } else {
      const targetDir = path.join(distDir, route.path.replace(/^\/+/, ""));
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, "index.html"), rendered, "utf8");
    }
  }

  // Generate real 404.html for unknown routes (served with HTTP 404 by Vercel)
  const notFoundRoute = {
    path: "/404",
    title: "Página no encontrada (404) — F5 Manager",
    description: "La página solicitada no existe en F5 Manager.",
    canonical: `${SITE_ORIGIN}/`,
    robots: "noindex, nofollow",
    h1: "Página no encontrada (404)",
    lead: "La dirección que buscaste no existe en F5 Manager.",
    jsonLd: [],
  };
  fs.writeFileSync(path.join(distDir, "404.html"), renderHtml(template, notFoundRoute), "utf8");

  // /login: real HTTP 200 (served from the filesystem, so cleanUrls never turns
  // it into a 404) with noindex. Not in the sitemap (noindex routes are skipped).
  const loginRoute = {
    path: "/login",
    title: "Iniciar sesión o crear cuenta — F5 Manager",
    description: "Ingresá a F5 Manager o creá tu cuenta para organizar tu grupo de fútbol 5.",
    canonical: `${SITE_ORIGIN}/login`,
    robots: "noindex, nofollow",
    h1: "Iniciar sesión en F5 Manager",
    lead: "Ingresá o creá tu cuenta para organizar tu grupo de fútbol 5. Los jugadores participan gratis.",
    jsonLd: [],
  };
  fs.mkdirSync(path.join(distDir, "login"), { recursive: true });
  fs.writeFileSync(path.join(distDir, "login", "index.html"), renderHtml(template, loginRoute), "utf8");

  // Generate updated sitemap.xml in both dist/ and public/
  const sitemapXml = buildSitemapXml(routes);
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");
  fs.writeFileSync(path.join(publicDir, "sitemap.xml"), sitemapXml, "utf8");

  console.log(`[prerender-seo] Generated ${routes.length} static SEO pages, 404.html, and sitemap.xml.`);
}

main();
