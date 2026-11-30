/**
 * Display copy of the server price catalog (api/_lib/recurrente.js).
 * The server is the only source of truth for charges; a test asserts both match.
 * GTQ cents, per group. No extra discounts.
 */
export const PERIODS = [1, 3, 6, 12];
export const PERIOD_LABELS = { 1: "Mensual", 3: "Trimestral", 6: "Semestral", 12: "Anual" };
export const RENEWAL_TEXT = { 1: "cada mes", 3: "cada 3 meses", 6: "cada 6 meses", 12: "cada año" };
export const PRICES = {
  basic: { 1: 1000, 3: 3000, 6: 5500, 12: 10000 },
  plus: { 1: 5000, 3: 15000, 6: 27500, 12: 50000 },
};
export const ANNUAL_TAGLINE = "Paga 10 meses. Disfruta 12";

export function formatQ(cents) {
  const q = cents / 100;
  return `Q${Number.isInteger(q) ? q : q.toFixed(2)}`;
}

/** Totals, monthly equivalent and real savings vs paying monthly. */
export function quote(tier, months) {
  const prices = PRICES[tier];
  if (!prices || !prices[months]) return null;
  const total = prices[months];
  const monthlyBaseline = prices[1] * months;
  const savings = monthlyBaseline - total;
  return {
    tier,
    months,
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
