import { useEffect } from "react";
import { resolveRouteMeta } from "./routesMeta.js";
import { trackGa4PageView } from "../ga4.js";
import { trackMetaPageView } from "../metaPixel.js";

function upsertMeta(attrName, attrValue, content) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function syncHreflangs(hreflangs = []) {
  if (typeof document === "undefined") return;
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
  for (const item of hreflangs) {
    const link = document.createElement("link");
    link.setAttribute("rel", "alternate");
    link.setAttribute("hreflang", item.hreflang);
    link.setAttribute("href", item.href);
    document.head.appendChild(link);
  }
}

export function useRouteSeo(pathname) {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const cleanPath = (pathname || (typeof window !== "undefined" ? window.location.pathname : "/")).replace(/\/+$/, "") || "/";
    const meta = resolveRouteMeta(cleanPath);

    document.title = meta.title;
    upsertMeta("name", "description", meta.description);
    upsertMeta("name", "robots", meta.robots || "index, follow");
    upsertMeta("property", "og:title", meta.title);
    upsertMeta("property", "og:description", meta.description);
    upsertMeta("property", "og:url", meta.canonical);
    upsertMeta("name", "twitter:title", meta.title);
    upsertMeta("name", "twitter:description", meta.description);
    upsertCanonical(meta.canonical);
    syncHreflangs(meta.hreflangs || []);

    trackGa4PageView(cleanPath, meta.title);
    trackMetaPageView(cleanPath);
  }, [pathname]);
}
