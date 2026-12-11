/**
 * F5 Manager — Plan del grupo (Revenue V1.1, Recurrente).
 *
 * Solo para administradores del grupo. Jugadores nunca pagan.
 * El retorno desde Recurrente NO acredita nada: solo consulta el estado que
 * el webhook verificado escribió en la base de datos.
 * Ningún período queda preseleccionado: el admin elige y ve el total antes de pagar.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import {
  BILLING_MARKETS,
  CURRENCY_LABELS,
  PERIODS,
  PERIOD_LABELS,
  addMonths,
  billingMarketFor,
  formatMoney,
  quote,
} from "../billing/pricing.js";
import { getStoredCountry } from "../locales/index.js";
import { track } from "../analytics.js";
import { getCheckoutAttributionPayload } from "../ga4.js";
import { hasMarketingConsent, trackMetaInitiateCheckout } from "../metaPixel.js";

const PLUS_PREVIEW = import.meta.env.VITE_BILLING_PLUS_PREVIEW === "true";

const box = { border: "1px solid var(--md-line-2, var(--border, rgba(255,255,255,.14)))", borderRadius: 14, padding: "1.1rem", background: "var(--md-surface, var(--surface-1, #111f15))" };
const btn = { padding: ".7rem 1rem", borderRadius: 11, fontWeight: 700, cursor: "pointer", border: "1.5px solid var(--md-line-2, var(--border, rgba(255,255,255,.2)))", background: "transparent", color: "inherit", fontFamily: "inherit", textTransform: "none", letterSpacing: 0 };
const primary = { ...btn, border: "none", background: "var(--md-accent, #39e55a)", color: "var(--md-accent-ink, #05200c)", fontWeight: 800 };
const muted = { fontSize: ".88rem", opacity: 0.82 };

function formatDate(value) {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(String(value).length <= 10 ? `${value}T12:00:00` : value);
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const CANCEL_TERMS =
  "Puedes cancelar la renovación cuando quieras desde esta pestaña. El plan sigue vigente hasta el final del período pagado; no hay reembolsos por períodos parciales.";

function PeriodOption({ q, selected, onSelect }) {
  const fmt = (c) => formatMoney(c, q.currency);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-testid={`period-${q.months}`}
      onClick={() => onSelect(q.months)}
      style={{
        ...box,
        textAlign: "left",
        cursor: "pointer",
        color: "inherit",
        fontFamily: "inherit",
        textTransform: "none",
        letterSpacing: 0,
        borderColor: selected ? "var(--md-accent, #39e55a)" : undefined,
        boxShadow: selected ? "0 0 0 1px var(--md-accent, #39e55a)" : undefined,
        background: selected ? "rgba(var(--md-accent-rgb, 57, 229, 90), 0.1)" : box.background,
        position: "relative",
      }}
    >
      {q.tagline && (
        <span style={{ position: "absolute", top: -10, right: 10, background: "var(--md-accent, #39e55a)", color: "var(--md-accent-ink, #05200c)", borderRadius: 999, padding: "2px 10px", fontSize: ".75rem", fontWeight: 800 }}>
          {q.tagline}
        </span>
      )}
      <strong>{q.label}</strong>
      <div style={{ fontSize: "1.4rem", fontWeight: 900 }}>{fmt(q.total)}</div>
      <div style={muted}>{q.months > 1 ? `equivale a ${fmt(q.monthlyEquivalent)}/mes` : "por mes"}</div>
      <div style={muted}>Se renueva {q.renewal}</div>
      <div style={{ ...muted, fontWeight: 700, color: q.savings > 0 ? "var(--md-accent, #39e55a)" : undefined }}>
        {q.savings > 0 ? `Ahorras ${fmt(q.savings)} (${q.savingsPct}%) vs. mensual` : q.months > 1 ? "Mismo precio que mensual" : ""}
      </div>
    </button>
  );
}

function PeriodPicker({ tier, currency = "GTQ", value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Período de facturación" style={{ display: "grid", gap: ".75rem", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", marginTop: 12 }}>
      {PERIODS.map((m) => (
        <PeriodOption key={m} q={quote(tier, m, currency)} selected={value === m} onSelect={onChange} />
      ))}
    </div>
  );
}

/**
 * The organizer confirms the group's country and the payment currency before
 * paying. Prefilled only from the organizer's own choice on the landing
 * (never from IP); nothing is charged until the box is checked.
 */
function MarketPicker({ market, onMarket, confirmed, onConfirm }) {
  const selected = BILLING_MARKETS.find((m) => m.code === market) || null;
  return (
    <div data-testid="billing-market" style={{ marginTop: 12 }}>
      <strong>¿Dónde está tu grupo?</strong>
      <div role="radiogroup" aria-label="País del grupo" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {BILLING_MARKETS.map((m) => (
          <button
            key={m.code}
            type="button"
            role="radio"
            aria-checked={market === m.code}
            data-testid={`market-${m.code}`}
            onClick={() => onMarket(m.code)}
            style={{
              ...btn,
              borderColor: market === m.code ? "var(--md-accent, #39e55a)" : undefined,
              background: market === m.code ? "rgba(var(--md-accent-rgb, 57, 229, 90), 0.12)" : "transparent",
            }}
          >
            {m.label} · {m.currency}
          </button>
        ))}
      </div>
      {selected && (
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 12, textTransform: "none", letterSpacing: 0, fontWeight: 500, fontSize: "0.92rem", lineHeight: 1.45, cursor: "pointer" }}>
          <input
            type="checkbox"
            data-testid="market-confirm"
            checked={confirmed}
            onChange={(e) => onConfirm(e.target.checked)}
            style={{ width: 20, height: 20, minHeight: 20, minWidth: 20, flex: "none", marginTop: 2, accentColor: "var(--md-accent, #39e55a)", cursor: "pointer" }}
          />
          <span>
            Confirmo que mi grupo está en <b>{selected.label}</b> y que pagaré en <b>{CURRENCY_LABELS[selected.currency]}</b>.
          </span>
        </label>
      )}
    </div>
  );
}

export default function GroupBillingPanel({ groupId, returnState = null, onPlanChange }) {
  const [plan, setPlan] = useState(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [period, setPeriod] = useState(null);
  const [changeTo, setChangeTo] = useState(null);
  const [market, setMarket] = useState(() => billingMarketFor(getStoredCountry()));
  const [marketConfirmed, setMarketConfirmed] = useState(false);
  const [verifying, setVerifying] = useState(returnState === "return");
  const pollRef = useRef(null);

  const refresh = useCallback(async () => {
    const [p, pays] = await Promise.all([api.getGroupPlan(groupId), api.listSubscriptionPayments(groupId)]);
    setPlan(p);
    setPayments(pays);
    onPlanChange?.(p);
    return p;
  }, [groupId, onPlanChange]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    refresh().finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (returnState !== "return") return undefined;
    let tries = 0;
    pollRef.current = setInterval(async () => {
      tries += 1;
      const p = await refresh();
      if ((p && !p.courtesy) || tries >= 20) {
        clearInterval(pollRef.current);
        setVerifying(false);
      }
    }, 3000);
    return () => clearInterval(pollRef.current);
  }, [returnState, refresh]);

  function chooseMarket(code) {
    setMarket(code);
    setMarketConfirmed(false);
  }

  async function startCheckout(method) {
    if (!period || !selectedMarket || !marketConfirmed) return;
    setError("");
    setBusy(method);
    try {
      const q = quote("basic", period, buyCurrency);
      track("begin_checkout", {
        currency: buyCurrency,
        value: Math.round(q.total) / 100,
        plan_tier: "basic",
        period_months: period,
        source: method,
      });
      const attribution = getCheckoutAttributionPayload();
      const { checkoutUrl, checkoutId } = await api.createSubscriptionCheckout({
        groupId,
        planTier: "basic",
        periodMonths: period,
        method,
        market: selectedMarket.code,
        currency: buyCurrency,
        marketingConsent: hasMarketingConsent(),
        ...(attribution ? { attribution } : {}),
      });
      if (checkoutUrl) {
        trackMetaInitiateCheckout({
          checkoutId,
          currency: buyCurrency,
          value: Math.round(q.total) / 100,
          planTier: "basic",
          periodMonths: period,
        });
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  async function cancelRenewal() {
    if (!window.confirm("¿Cancelar la renovación? El plan sigue activo hasta el final del período pagado.")) return;
    setError("");
    setBusy("cancel");
    try {
      await api.cancelGroupSubscription(groupId);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function schedule(months) {
    setError("");
    setNotice("");
    setBusy("schedule");
    try {
      const r = await api.scheduleSubscriptionPeriod(groupId, months);
      setNotice(
        r.scheduledPeriodMonths
          ? `Cambio programado: desde el ${formatDate(r.effectiveDate)} podrás pagar el período ${PERIOD_LABELS[r.scheduledPeriodMonths]} (${formatMoney(r.amountCents, r.currency || planCurrency)}). La renovación actual no se cobrará.`
          : "Se reactivó la renovación de tu período actual.",
      );
      setChangeTo(null);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  if (loading) return <div style={box}>Cargando plan…</div>;

  const paid = plan && !plan.courtesy;
  const planCurrency = plan?.currency || "GTQ";
  const fmtPlan = (c) => formatMoney(c, planCurrency);
  const selectedMarket = BILLING_MARKETS.find((m) => m.code === market) || null;
  const buyCurrency = selectedMarket?.currency || null;
  const q = period && buyCurrency ? quote("basic", period, buyCurrency) : null;
  const fmtBuy = (c) => formatMoney(c, buyCurrency || "GTQ");

  return (
    <div style={{ display: "grid", gap: "1rem" }} data-testid="group-billing">
      {verifying && !paid && (
        <div role="status" style={box}>Verificando el pago con Recurrente… el plan se activa solo cuando Recurrente lo confirma.</div>
      )}
      {returnState === "return" && !verifying && !paid && (
        <div role="status" style={box}>Todavía no recibimos la confirmación del pago. Si pagaste, el plan se activará en cuanto Recurrente la envíe.</div>
      )}
      {returnState === "cancelled" && !paid && <div role="status" style={box}>Pago cancelado. No se realizó ningún cobro.</div>}
      {error && <div role="alert" style={{ ...box, borderColor: "#ef4444", color: "#fca5a5" }}>{error}</div>}
      {notice && <div role="status" style={{ ...box, borderColor: "var(--md-accent, #39e55a)" }}>{notice}</div>}

      {paid ? (
        <div style={box} data-testid="group-plan-active">
          <strong>
            Plan {plan.plan_tier === "plus" ? "PLUS" : "BASIC"} {PERIOD_LABELS[plan.period_months || 1]} activo
          </strong>
          <span style={{ marginLeft: 8, ...muted }} data-testid="plan-currency">({planCurrency})</span>
          {plan.environment === "test" && <span style={{ marginLeft: 8, ...muted }}>(Sandbox TEST)</span>}
          <div style={{ marginTop: 6 }}>Vigente hasta el {formatDate(plan.valid_until)}.</div>
          {plan.status === "past_due" && <div style={muted}>Pago pendiente: Recurrente está reintentando el cobro.</div>}
          {plan.next_charge_cents && plan.next_charge_at ? (
            <div data-testid="next-charge">
              Próximo cobro: <b>{fmtPlan(plan.next_charge_cents)}</b> el {formatDate(plan.next_charge_at)} (se renueva {quote("basic", plan.period_months || 1, planCurrency)?.renewal}).
            </div>
          ) : (
            <div style={muted}>Sin renovación automática: no habrá más cobros.</div>
          )}
          {plan.scheduled_period_months && (
            <div data-testid="scheduled-change" style={{ marginTop: 6 }}>
              Cambio programado a <b>{PERIOD_LABELS[plan.scheduled_period_months]}</b> ({fmtPlan(quote("basic", plan.scheduled_period_months, planCurrency).total)}) desde el{" "}
              {formatDate(plan.valid_until)}. Ese día te pediremos el pago; no se cobrará la renovación actual.
            </div>
          )}
          <p style={{ ...muted, marginBottom: 0 }}>{CANCEL_TERMS}</p>

          {plan.recurring && ["active", "past_due"].includes(plan.status) && (
            <div style={{ marginTop: 12 }}>
              <strong>Cambiar período al finalizar el actual</strong>
              <PeriodPicker tier="basic" currency={planCurrency} value={changeTo} onChange={setChangeTo} />
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                {changeTo && (
                  <button type="button" style={primary} disabled={Boolean(busy)} onClick={() => schedule(changeTo)}>
                    {changeTo === (plan.period_months || 1)
                      ? "Mantener mi período actual"
                      : `Programar ${PERIOD_LABELS[changeTo]} (${fmtPlan(quote("basic", changeTo, planCurrency).total)}) desde el ${formatDate(plan.valid_until)}`}
                  </button>
                )}
                {!plan.cancel_at_period_end && (
                  <button type="button" style={btn} disabled={Boolean(busy)} onClick={cancelRenewal}>
                    {busy === "cancel" ? "Cancelando…" : "Cancelar renovación"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {plan?.courtesy && (
            <div role="status" style={box} data-testid="courtesy">
              Tu grupo tiene <b>cortesía BASIC</b> hasta el {formatDate(plan.valid_until)}. Si contratas ahora, el período pagado empieza hoy.
            </div>
          )}
          <div style={box} data-testid="plan-basic">
            <strong>Organizador BASIC</strong>
            <div style={muted}>Todas las herramientas del organizador. Los jugadores participan gratis.</div>
            <MarketPicker market={market} onMarket={chooseMarket} confirmed={marketConfirmed} onConfirm={setMarketConfirmed} />
            {buyCurrency ? (
              <PeriodPicker tier="basic" currency={buyCurrency} value={period} onChange={setPeriod} />
            ) : (
              <p style={{ ...muted, marginBottom: 0 }}>Elige el país de tu grupo para ver los precios en su moneda.</p>
            )}
            {q ? (
              <div data-testid="checkout-summary" style={{ marginTop: 12 }}>
                <div>
                  Pagas hoy <b>{fmtBuy(q.total)}</b> ({q.currency}) por {q.months === 1 ? "1 mes" : `${q.months} meses`}
                  {q.months > 1 ? ` (equivale a ${fmtBuy(q.monthlyEquivalent)}/mes)` : ""}.
                </div>
                <div>
                  Se renueva automáticamente {q.renewal} por <b>{fmtBuy(q.total)}</b>; próximo cobro aprox. el {formatDate(addMonths(new Date(), q.months))}.
                </div>
                <p style={{ ...muted, margin: "6px 0 10px" }}>{CANCEL_TERMS}</p>
                {!marketConfirmed && (
                  <p style={{ ...muted, margin: "0 0 8px" }} data-testid="market-confirm-hint">
                    Confirma el país de tu grupo y la moneda para continuar.
                  </p>
                )}
                <div style={{ display: "grid", gap: 8 }}>
                  <button type="button" style={primary} disabled={Boolean(busy) || !marketConfirmed} onClick={() => startCheckout("card")}>
                    {busy === "card" ? "Abriendo Recurrente…" : `Pagar ${fmtBuy(q.total)} con tarjeta`}
                  </button>
                  {buyCurrency === "GTQ" && (
                    <button type="button" style={btn} disabled={Boolean(busy) || !marketConfirmed} onClick={() => startCheckout("bank_transfer")}>
                      Pagar {fmtBuy(q.total)} por transferencia (sin renovación automática)
                    </button>
                  )}
                </div>
              </div>
            ) : (
              buyCurrency && <p style={{ ...muted, marginBottom: 0 }}>Elige un período para ver el total y las condiciones.</p>
            )}
          </div>
          <div style={{ ...box, opacity: PLUS_PREVIEW ? 1 : 0.75 }} data-testid="plan-plus" aria-disabled="true">
            <strong>Organizador PLUS</strong>{" "}
            <span data-testid="plus-unavailable" style={{ ...muted, fontWeight: 800 }}>— No disponible por ahora</span>
            <div style={muted}>Pensado para grupos que quieren su espacio sin anuncios. Todavía no se puede contratar.</div>
          </div>
        </>
      )}

      <p style={{ ...muted, margin: 0 }}>
        El pago se procesa en Recurrente; F5 Manager no guarda datos de tarjeta. Sin plan, tu grupo conserva todas sus funciones.
      </p>

      {payments.length > 0 && (
        <div style={box}>
          <strong>Pagos</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {payments.map((pay) => (
              <li key={pay.id}>
                {formatDate(pay.payment_date)} — {formatMoney(pay.amount_cents, pay.currency || "GTQ")} {pay.currency || "GTQ"} {pay.plan_tier.toUpperCase()} {PERIOD_LABELS[pay.period_months || 1]}
                {pay.is_renewal ? " (renovación)" : ""}
                {pay.environment === "test" ? " (TEST)" : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
