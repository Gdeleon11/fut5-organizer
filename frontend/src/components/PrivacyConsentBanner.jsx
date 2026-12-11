import React, { useEffect, useState } from "react";
import { ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import {
  acceptAllConsent,
  CONSENT_CHANGED_EVENT,
  getConsentState,
  OPEN_PREFERENCES_EVENT,
  rejectNonEssentialConsent,
  saveConsentPreferences,
} from "../privacyConsent.js";

/**
 * Aviso compacto de privacidad y preferencias publicitarias/analíticas.
 * Nunca bloquea el registro, uso deportivo ni pago.
 */
export default function PrivacyConsentBanner({ onNavigate }) {
  const [state, setState] = useState(() => getConsentState());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analyticsDraft, setAnalyticsDraft] = useState(() => state.analytics);
  const [marketingDraft, setMarketingDraft] = useState(() => state.marketing);

  useEffect(() => {
    const sync = () => {
      const next = getConsentState();
      setState(next);
      setAnalyticsDraft(next.analytics);
      setMarketingDraft(next.marketing);
    };
    const handleOpen = () => {
      const current = getConsentState();
      setState(current);
      setAnalyticsDraft(current.analytics);
      setMarketingDraft(current.marketing);
      setPrefsOpen(true);
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, sync);
    window.addEventListener(OPEN_PREFERENCES_EVENT, handleOpen);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, sync);
      window.removeEventListener(OPEN_PREFERENCES_EVENT, handleOpen);
    };
  }, []);

  const handleAccept = () => {
    acceptAllConsent();
    setPrefsOpen(false);
  };

  const handleNecessaryOnly = () => {
    rejectNonEssentialConsent();
    setPrefsOpen(false);
  };

  const handleSavePrefs = (e) => {
    e.preventDefault();
    saveConsentPreferences({ analytics: analyticsDraft, marketing: marketingDraft });
    setPrefsOpen(false);
  };

  const handlePrivacyLink = (e) => {
    e.preventDefault();
    setPrefsOpen(false);
    if (onNavigate) {
      onNavigate("/privacidad");
    } else {
      window.history.pushState({}, "", "/privacidad");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };

  if (state.decided && !prefsOpen) return null;

  return (
    <>
      {!state.decided && !prefsOpen && (
        <aside
          className="f5-consent-bar"
          role="region"
          aria-label="Preferencias de privacidad y cookies"
        >
          <div className="f5-consent-bar-head">
            <ShieldCheck size={16} aria-hidden="true" className="f5-consent-icon" />
            <p className="f5-consent-text">
              Usamos cookies esenciales, analítica y medición de campañas para mejorar F5 Manager. Puedes cambiar o desactivar esto cuando quieras.{" "}
              <a href="/privacidad" onClick={handlePrivacyLink} className="f5-consent-link">
                Privacidad
              </a>
            </p>
          </div>
          <div className="f5-consent-actions">
            <button
              type="button"
              className="f5-consent-btn f5-consent-btn-ghost"
              onClick={() => {
                setAnalyticsDraft(state.analytics);
                setMarketingDraft(state.marketing);
                setPrefsOpen(true);
              }}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              Preferencias
            </button>
            <button
              type="button"
              className="f5-consent-btn f5-consent-btn-secondary"
              onClick={handleNecessaryOnly}
            >
              Solo necesarias
            </button>
            <button
              type="button"
              className="f5-consent-btn f5-consent-btn-primary"
              onClick={handleAccept}
            >
              Aceptar
            </button>
          </div>
        </aside>
      )}

      {prefsOpen && (
        <div
          className="f5-consent-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="f5-consent-modal-title"
        >
          <form className="f5-consent-modal" onSubmit={handleSavePrefs}>
            <div className="f5-consent-modal-head">
              <div className="f5-consent-modal-title-wrap">
                <ShieldCheck size={18} aria-hidden="true" className="f5-consent-icon" />
                <h2 id="f5-consent-modal-title">Preferencias de privacidad</h2>
              </div>
              <button
                type="button"
                className="f5-consent-close"
                aria-label="Cerrar preferencias"
                onClick={() => setPrefsOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <p className="f5-consent-modal-desc">
              Elige qué mediciones autorizas. Puedes cambiar estas opciones en cualquier momento sin afectar tu
              registro, tus partidos ni tus pagos.{" "}
              <a href="/privacidad" onClick={handlePrivacyLink} className="f5-consent-link">
                Ver política
              </a>
            </p>

            <div className="f5-consent-list">
              <div className="f5-consent-item">
                <div>
                  <strong>Esenciales</strong>
                  <span>Sesión, seguridad, grupos y pagos. Siempre activas.</span>
                </div>
                <span className="f5-consent-badge">Activa</span>
              </div>

              <label className="f5-consent-item f5-consent-toggle-row" htmlFor="f5-consent-analytics">
                <div>
                  <strong>Analítica (GA4)</strong>
                  <span>Mide navegación y uso del producto de forma agregada.</span>
                </div>
                <input
                  id="f5-consent-analytics"
                  type="checkbox"
                  checked={analyticsDraft}
                  onChange={(e) => setAnalyticsDraft(e.target.checked)}
                />
              </label>

              <label className="f5-consent-item f5-consent-toggle-row" htmlFor="f5-consent-marketing">
                <div>
                  <strong>Publicidad (Meta)</strong>
                  <span>Mide conversiones de campañas publicitarias. Puedes desactivarla en cualquier momento.</span>
                </div>
                <input
                  id="f5-consent-marketing"
                  type="checkbox"
                  checked={marketingDraft}
                  onChange={(e) => setMarketingDraft(e.target.checked)}
                />
              </label>
            </div>

            <div className="f5-consent-modal-actions">
              <button
                type="button"
                className="f5-consent-btn f5-consent-btn-secondary"
                onClick={handleNecessaryOnly}
              >
                Solo necesarias
              </button>
              <button
                type="submit"
                className="f5-consent-btn f5-consent-btn-ghost"
              >
                Guardar preferencias
              </button>
              <button
                type="button"
                className="f5-consent-btn f5-consent-btn-primary"
                onClick={handleAccept}
              >
                Aceptar
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
