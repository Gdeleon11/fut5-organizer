import { BLOG_POSTS } from "../blogData.js";

export const SITE_ORIGIN = "https://f5manager.lat";
export const OG_IMAGE = `${SITE_ORIGIN}/brand/F5-open-graph.png`;

/** Hreflang recíproco solo entre las URLs regionales diferenciadas realmente existentes. */
export const REGIONAL_HREFLANGS = [
  { hreflang: "es", href: `${SITE_ORIGIN}/` },
  { hreflang: "es-419", href: `${SITE_ORIGIN}/` },
  { hreflang: "es-GT", href: `${SITE_ORIGIN}/gt` },
  { hreflang: "es-SV", href: `${SITE_ORIGIN}/sv` },
  { hreflang: "x-default", href: `${SITE_ORIGIN}/` },
];

export const REGIONAL_LANDING_COPY = {
  intl: {
    path: "/",
    countryCode: "OTHER",
    eyebrow: "Fútbol 5 entre amigos, organizado de verdad.",
    h1: "Menos mensajes. Más fútbol.",
    subtitle:
      "Convoca a tu grupo de fútbol 5, confirma quién juega, arma equipos equilibrados y lleva resultados, cuotas y estadísticas desde un solo lugar. Directo desde el navegador.",
    localNote: "Diseñado para organizadores de fútbol 5 en Latinoamérica.",
  },
  gt: {
    path: "/gt",
    countryCode: "GT",
    eyebrow: "Organizador de chamuscas y fútbol 5 en Guatemala.",
    h1: "Organiza tus chamuscas en Guatemala sin caos.",
    subtitle:
      "Convoca a tu grupo en Ciudad de Guatemala, Mixco o Carretera a El Salvador, confirma asistencia desde el navegador, arma equipos parejos y lleva el control de cuotas en quetzales.",
    localNote: "Precios claros en quetzales (GTQ): jugadores gratis siempre; Organizador BASIC desde Q10/mes.",
  },
  sv: {
    path: "/sv",
    countryCode: "SV",
    eyebrow: "Organizador de mascones y fútbol 5 en El Salvador.",
    h1: "Organiza tus mascones en El Salvador sin enredos.",
    subtitle:
      "Coordina tu mascón semanal en San Salvador, Santa Tecla o Antiguo Cuscatlán sin descargar apps: confirmaciones claras, lista de espera, equipos equilibrados y control de cuotas.",
    localNote: "Tus jugadores participan gratis siempre. Registro directo desde el navegador del celular.",
  },
};

const SOFTWARE_APP_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "F5 Manager",
  operatingSystem: "Web",
  applicationCategory: "SportsApplication",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "GTQ",
  },
  description:
    "Aplicación web para organizar partidos de fútbol 5, confirmar asistencia, armar equipos equilibrados y llevar el control de cuotas y estadísticas de grupos amateur.",
  url: `${SITE_ORIGIN}/`,
};

export const STATIC_PUBLIC_ROUTES = {
  "/": {
    title: "F5 Manager — Organiza tus partidos de Fútbol 5 entre amigos",
    description:
      "F5 Manager te ayuda a organizar partidos de fútbol 5: convocatorias, confirmaciones, equipos equilibrados, control de cuotas, campeonatos y estadísticas.",
    canonical: `${SITE_ORIGIN}/`,
    robots: "index, follow",
    hreflangs: REGIONAL_HREFLANGS,
    h1: REGIONAL_LANDING_COPY.intl.h1,
    lead: REGIONAL_LANDING_COPY.intl.subtitle,
    jsonLd: [SOFTWARE_APP_LD],
    priority: "1.0",
    changefreq: "weekly",
  },
  "/gt": {
    title: "F5 Manager Guatemala — App para organizar chamuscas de Fútbol 5",
    description:
      "Organiza tus chamuscas de fútbol 5 en Guatemala sin caos en WhatsApp: confirmaciones, equipos equilibrados, control de cuotas y estadísticas. Jugadores gratis.",
    canonical: `${SITE_ORIGIN}/gt`,
    robots: "index, follow",
    hreflangs: REGIONAL_HREFLANGS,
    h1: REGIONAL_LANDING_COPY.gt.h1,
    lead: REGIONAL_LANDING_COPY.gt.subtitle,
    jsonLd: [{ ...SOFTWARE_APP_LD, url: `${SITE_ORIGIN}/gt`, areaServed: "GT" }],
    priority: "0.95",
    changefreq: "weekly",
  },
  "/sv": {
    title: "F5 Manager El Salvador — App para organizar mascones de Fútbol 5",
    description:
      "Organiza tus mascones de fútbol 5 en El Salvador desde el navegador: lista de confirmados, equipos equilibrados, estadísticas y control de cuotas. Jugadores gratis.",
    canonical: `${SITE_ORIGIN}/sv`,
    robots: "index, follow",
    hreflangs: REGIONAL_HREFLANGS,
    h1: REGIONAL_LANDING_COPY.sv.h1,
    lead: REGIONAL_LANDING_COPY.sv.subtitle,
    jsonLd: [{ ...SOFTWARE_APP_LD, url: `${SITE_ORIGIN}/sv`, areaServed: "SV" }],
    priority: "0.95",
    changefreq: "weekly",
  },
  "/caracteristicas": {
    title: "Características — F5 Manager | Organizador de Fútbol 5",
    description:
      "Conoce todas las herramientas de F5 Manager: convocatorias, partidos semanales, equipos equilibrados, caja y cuotas, campeonatos y tarjetas FIFA.",
    canonical: `${SITE_ORIGIN}/caracteristicas`,
    robots: "index, follow",
    h1: "Características de F5 Manager",
    lead: "Herramientas diseñadas para organizadores de grupos semanales de fútbol 5.",
    priority: "0.85",
    changefreq: "monthly",
  },
  "/blog": {
    title: "Blog y Guías de Fútbol 5 — F5 Manager",
    description:
      "Guías prácticas para organizar chamuscas, mascones y partidos de fútbol 5: equipos equilibrados, control de asistencia, cuotas, campeonatos y estadísticas.",
    canonical: `${SITE_ORIGIN}/blog`,
    robots: "index, follow",
    h1: "Blog & Guías de Fútbol 5",
    lead: "Artículos prácticos para organizadores y jugadores de fútbol amateur en Guatemala, El Salvador y Latinoamérica.",
    priority: "0.9",
    changefreq: "weekly",
  },
  "/nosotros": {
    title: "Sobre Nosotros — F5 Manager | InnovAI Gt",
    description:
      "Conoce la historia y misión de F5 Manager, la plataforma web desarrollada por InnovAI Gt para simplificar el fútbol 5 amateur.",
    canonical: `${SITE_ORIGIN}/nosotros`,
    robots: "index, follow",
    h1: "Sobre F5 Manager",
    lead: "Software creado en Centroamérica para que los organizadores de fútbol 5 pasen menos tiempo coordinando y más tiempo jugando.",
    priority: "0.7",
    changefreq: "monthly",
  },
  "/faq": {
    title: "Preguntas Frecuentes — F5 Manager",
    description:
      "Resuelve tus dudas sobre F5 Manager: planes gratis para jugadores, suscripción Organizador BASIC, equipos equilibrados y gestión de cuotas.",
    canonical: `${SITE_ORIGIN}/faq`,
    robots: "index, follow",
    h1: "Preguntas Frecuentes sobre F5 Manager",
    lead: "Todo lo que necesitás saber sobre registro, planes, convocatorias y control de grupos.",
    priority: "0.75",
    changefreq: "monthly",
  },
  "/privacidad": {
    title: "Política de Privacidad — F5 Manager",
    description: "Política de privacidad, protección de datos, analítica sin PII y cookies de F5 Manager.",
    canonical: `${SITE_ORIGIN}/privacidad`,
    robots: "index, follow",
    h1: "Política de Privacidad",
    lead: "Cómo protegemos la información de los organizadores y jugadores de F5 Manager.",
    priority: "0.4",
    changefreq: "yearly",
  },
  "/terminos": {
    title: "Términos y Condiciones — F5 Manager",
    description: "Términos y condiciones de uso, suscripciones de organizadores y políticas de cancelación de F5 Manager.",
    canonical: `${SITE_ORIGIN}/terminos`,
    robots: "index, follow",
    h1: "Términos y Condiciones de Uso",
    lead: "Condiciones de uso del servicio F5 Manager para organizadores y jugadores.",
    priority: "0.4",
    changefreq: "yearly",
  },
  "/contacto": {
    title: "Contacto y Soporte — F5 Manager",
    description: "Contacta al equipo de F5 Manager para soporte técnico o consultas sobre tu grupo de fútbol 5.",
    canonical: `${SITE_ORIGIN}/contacto`,
    robots: "index, follow",
    h1: "Contacto y Soporte",
    lead: "Escribinos a soporte@f5manager.lat o enviá una solicitud directa desde el formulario.",
    priority: "0.5",
    changefreq: "yearly",
  },
};

export function getBlogPostMeta(slug) {
  const post = BLOG_POSTS.find((p) => p.slug === slug);
  if (!post) return null;
  const canonical = `${SITE_ORIGIN}/blog/${post.slug}`;
  return {
    title: post.metaTitle || `${post.title} — F5 Manager`,
    description: post.metaDescription || post.summary,
    canonical,
    robots: "index, follow",
    h1: post.title,
    lead: post.summary,
    post,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: post.title,
        description: post.metaDescription || post.summary,
        url: canonical,
        mainEntityOfPage: canonical,
        image: OG_IMAGE,
        author: { "@type": "Organization", name: "F5 Manager / InnovAI Gt" },
        publisher: {
          "@type": "Organization",
          name: "F5 Manager",
          logo: { "@type": "ImageObject", url: `${SITE_ORIGIN}/icon-512.png?v=2` },
        },
      },
    ],
    priority: "0.8",
    changefreq: "monthly",
  };
}

export function resolveRouteMeta(pathname) {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  if (STATIC_PUBLIC_ROUTES[clean]) {
    return STATIC_PUBLIC_ROUTES[clean];
  }
  const blogMatch = clean.match(/^\/blog\/([^/]+)$/);
  if (blogMatch) {
    const postMeta = getBlogPostMeta(decodeURIComponent(blogMatch[1]));
    if (postMeta) return postMeta;
    return {
      title: "Artículo no encontrado (404) — F5 Manager",
      description: "El artículo solicitado no existe en F5 Manager.",
      canonical: `${SITE_ORIGIN}/blog`,
      robots: "noindex, nofollow",
      is404: true,
    };
  }
  return {
    title: "F5 Manager — Panel de Grupo",
    description: "Gestión privada de partidos y grupos de fútbol 5 en F5 Manager.",
    canonical: `${SITE_ORIGIN}/`,
    robots: "noindex, nofollow",
  };
}

export function getAllPrerenderRoutes() {
  const routes = Object.entries(STATIC_PUBLIC_ROUTES).map(([path, meta]) => ({
    path,
    ...meta,
  }));
  for (const post of BLOG_POSTS) {
    const meta = getBlogPostMeta(post.slug);
    if (meta) {
      routes.push({ path: `/blog/${post.slug}`, ...meta });
    }
  }
  return routes;
}
