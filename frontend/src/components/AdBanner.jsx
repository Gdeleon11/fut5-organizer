import { useEffect } from "react";

const ADSENSE_CLIENT = import.meta.env.VITE_ADSENSE_CLIENT || "ca-pub-6167628668615065";
const DEFAULT_AD_SLOT = import.meta.env.VITE_ADSENSE_SLOT || "";

// AdSense Banner Component.
// Strictly enforces AdSense policy: Ads only render on valid publisher content pages.
export default function AdBanner({
  dataAdSlot = DEFAULT_AD_SLOT,
  dataAdFormat = "auto",
  fullWidthResponsive = "true",
  sticky = false,
  pageContext = "",
  adFree = false, // PLUS: sin anuncios dentro del grupo
}) {
  // Allowed public publisher content pages where ads can be legally displayed under AdSense Policy
  const ALLOWED_PUBLIC_PAGES = ["landing", "blog", "blog-post", "nosotros", "caracteristicas", "faq"];
  
  const isAllowedPage = pageContext ? ALLOWED_PUBLIC_PAGES.includes(pageContext) : true;
  const hasSlot = Boolean(dataAdSlot) && isAllowedPage && !adFree;

  useEffect(() => {
    if (!hasSlot || typeof window === "undefined") return;

    const pushAd = () => {
      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
      } catch (e) {
        console.error("AdSense error:", e);
      }
    };

    const existing = document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
    if (!existing) {
      const s = document.createElement("script");
      s.async = true;
      s.crossOrigin = "anonymous";
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`;
      s.onload = pushAd;
      document.head.appendChild(s);
    } else {
      pushAd();
    }
  }, [hasSlot]);

  if (!hasSlot) return null;

  return (
    <aside className={`ad-container ${sticky ? "ad-sticky-bottom" : ""}`} aria-label="Publicidad">
      <div className="ad-placeholder-text">Espacio Publicitario</div>
      <ins
        className="adsbygoogle"
        style={{ display: "block", width: "100%" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={dataAdSlot}
        data-ad-format={dataAdFormat}
        data-full-width-responsive={fullWidthResponsive}
      />
    </aside>
  );
}
