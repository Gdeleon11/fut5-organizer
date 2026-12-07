/**
 * Display copy of the server price catalogs (api/_lib/recurrente.js).
 * The server is the only source of truth for charges; a test asserts both match.
 * Cents of each currency, per group. No extra discounts.
 *  - GTQ: Guatemala. USD: international (El Salvador first). PLUS: not for sale.
 */
export const PERIODS = [1, 3, 6, 12];
export const PERIOD_LABELS = { 1: "Mensual", 3: "Trimestral", 6: "Semestral", 12: "Anual" };
export const RENEWAL_TEXT = { 1: "cada mes", 3: "cada 3 meses", 6: "cada 6 meses", 12: "cada año" };
export const CATALOGS = {
  GTQ: {
    basic: { 1: 1000, 3: 3000, 6: 5500, 12: 10000 },
    plus: { 1: 5000, 3: 15000, 6: 27500, 12: 50000 },
  },
  USD: {
    basic: { 1: 150, 3: 450, 6: 800, 12: 1500 },
  },
};
/** GTQ catalog (backwards compatible). */
export const PRICES = CATALOGS.GTQ;

/** Markets the organizer confirms before paying: Guatemala -> GTQ, the rest -> USD. */
export const BILLING_MARKETS = [
  { code: "GT", label: "Guatemala", currency: "GTQ" },
  { code: "SV", label: "El Salvador", currency: "USD" },
  { code: "OTHER", label: "Otro país", currency: "USD" },
];
export const CURRENCY_LABELS = { GTQ: "quetzales (GTQ)", USD: "dólares (USD)" };

export function currencyForCountry(code) {
  return String(code || "").toUpperCase() === "GT" ? "GTQ" : "USD";
}

/** Billing market for a stored/landing country code (HN, CR... fold into OTHER). */
export function billingMarketFor(code) {
  const c = String(code || "").toUpperCase();
  if (!c) return null;
  return BILLING_MARKETS.some((m) => m.code === c) ? c : "OTHER";
}

export function formatMoney(cents, currency = "GTQ") {
  const v = cents / 100;
  const n = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return currency === "USD" ? `$${n}` : `Q${n}`;
}
export const ANNUAL_TAGLINE = "Paga 10 meses. Disfruta 12";

export function formatQ(cents) {
  return formatMoney(cents, "GTQ");
}

/** Totals, monthly equivalent and real savings vs paying monthly. */
export function quote(tier, months, currency = "GTQ") {
  const prices = CATALOGS[currency]?.[tier];
  if (!prices || !prices[months]) return null;
  const total = prices[months];
  const monthlyBaseline = prices[1] * months;
  const savings = monthlyBaseline - total;
  return {
    tier,
    months,
    currency,
    label: PERIOD_LABELS[months],
    total,
    monthlyEquivalent: Math.round(total / months),
    renewal: RENEWAL_TEXT[months],
    savings,
    savingsPct: savings > 0 ? Math.round((savings / monthlyBaseline) * 100) : 0,
    tagline: months === 12 ? ANNUAL_TAGLINE : null,
  };
}

/** Approximate next charge date (the provider's date is authoritative after payment). */
export function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}
