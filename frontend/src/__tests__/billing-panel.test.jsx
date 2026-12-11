import { describe, expect, it, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const apiMock = {
  getGroupPlan: vi.fn(),
  listSubscriptionPayments: vi.fn(),
  createSubscriptionCheckout: vi.fn(),
  scheduleSubscriptionPeriod: vi.fn(),
  cancelGroupSubscription: vi.fn(),
};
vi.mock("../api.js", () => ({ api: apiMock }));

const { default: GroupBillingPanel } = await import("../components/GroupBillingPanel.jsx");
const { quote } = await import("../billing/pricing.js");

if (typeof window.localStorage?.clear !== "function") {
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
  Object.defineProperty(window, "localStorage", { value: store, configurable: true });
}


beforeEach(() => {
  window.localStorage.removeItem("f5_country");
  window.localStorage.removeItem("f5_marketing_consent");
  window.localStorage.removeItem("f5_analytics_consent");
  Object.values(apiMock).forEach((f) => f.mockReset());
  apiMock.listSubscriptionPayments.mockResolvedValue([]);
});

describe("pricing quotes", () => {
  it("monthly equivalent and real savings vs monthly", () => {
    expect(quote("basic", 3)).toMatchObject({ total: 3000, monthlyEquivalent: 1000, savings: 0 });
    expect(quote("basic", 6)).toMatchObject({ total: 5500, monthlyEquivalent: 917, savings: 500, savingsPct: 8 });
    expect(quote("basic", 12)).toMatchObject({ total: 10000, monthlyEquivalent: 833, savings: 2000, savingsPct: 17, tagline: "Paga 10 meses. Disfruta 12" });
    expect(quote("plus", 12)).toMatchObject({ total: 50000, savings: 10000 });
  });
  it("USD catalog: $1.50 / $4.50 / $8 / $15, no PLUS in USD", () => {
    expect(quote("basic", 1, "USD")).toMatchObject({ total: 150, currency: "USD" });
    expect(quote("basic", 3, "USD")).toMatchObject({ total: 450, savings: 0 });
    expect(quote("basic", 6, "USD")).toMatchObject({ total: 800, savings: 100, savingsPct: 11 });
    expect(quote("basic", 12, "USD")).toMatchObject({ total: 1500, savings: 300, savingsPct: 17, tagline: "Paga 10 meses. Disfruta 12" });
    expect(quote("plus", 1, "USD")).toBeNull();
  });

});

describe("GroupBillingPanel — no plan", () => {
  it("shows the 4 periods with totals, does NOT preselect, then shows the full summary", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    render(<GroupBillingPanel groupId="g1" />);
    await screen.findByTestId("plan-basic");
    // nothing priced until the organizer picks the group's country
    expect(screen.queryByTestId("period-1")).toBeNull();
    fireEvent.click(screen.getByTestId("market-GT"));
    for (const m of [1, 3, 6, 12]) expect(screen.getByTestId(`period-${m}`)).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByTestId("checkout-summary")).toBeNull();
    expect(screen.queryByText(/con tarjeta/)).toBeNull();
    expect(screen.getByTestId("period-12")).toHaveTextContent("Paga 10 meses. Disfruta 12");
    expect(screen.getByTestId("period-12")).toHaveTextContent("Ahorras Q20 (17%)");
    expect(screen.getByTestId("period-6")).toHaveTextContent("Ahorras Q5 (8%)");
    expect(screen.getByTestId("period-3")).toHaveTextContent("Mismo precio que mensual");

    fireEvent.click(screen.getByTestId("period-12"));
    const summary = screen.getByTestId("checkout-summary");
    expect(summary).toHaveTextContent("Pagas hoy Q100 (GTQ) por 12 meses");
    expect(summary).toHaveTextContent("Se renueva automáticamente cada año por Q100");
    expect(summary).toHaveTextContent("Puedes cancelar la renovación");
    expect(screen.getByRole("button", { name: "Pagar Q100 con tarjeta" })).toBeDisabled();
    fireEvent.click(screen.getByTestId("market-confirm"));
    expect(screen.getByRole("button", { name: "Pagar Q100 con tarjeta" })).toBeEnabled();
  });

  it("sends only planTier + periodMonths to the server", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    apiMock.createSubscriptionCheckout.mockRejectedValue(new Error("stop"));
    render(<GroupBillingPanel groupId="g1" />);
    fireEvent.click(await screen.findByTestId("market-GT"));
    fireEvent.click(screen.getByTestId("market-confirm"));
    fireEvent.click(screen.getByTestId("period-6"));
    fireEvent.click(screen.getByRole("button", { name: "Pagar Q55 con tarjeta" }));
    await waitFor(() =>
      expect(apiMock.createSubscriptionCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: "g1", planTier: "basic", periodMonths: 6, method: "card", market: "GT", currency: "GTQ", marketingConsent: true }),
      ),
    );
  });

  it("omits marketing consent and Meta attribution when user explicitly opted out", async () => {
    window.localStorage.setItem("f5_marketing_consent", "denied");
    apiMock.getGroupPlan.mockResolvedValue(null);
    apiMock.createSubscriptionCheckout.mockRejectedValue(new Error("stop"));
    render(<GroupBillingPanel groupId="g1" />);
    fireEvent.click(await screen.findByTestId("market-GT"));
    fireEvent.click(screen.getByTestId("market-confirm"));
    fireEvent.click(screen.getByTestId("period-6"));
    fireEvent.click(screen.getByRole("button", { name: "Pagar Q55 con tarjeta" }));
    await waitFor(() =>
      expect(apiMock.createSubscriptionCheckout).toHaveBeenCalledWith({
        groupId: "g1",
        planTier: "basic",
        periodMonths: 6,
        method: "card",
        market: "GT",
        currency: "GTQ",
        marketingConsent: false,
      }),
    );
  });

  it("El Salvador pays in USD, card only, after confirming market and currency", async () => {
    window.localStorage.setItem("f5_country", "SV"); // prefilled from the /sv visit, still needs confirmation
    apiMock.getGroupPlan.mockResolvedValue(null);
    apiMock.createSubscriptionCheckout.mockRejectedValue(new Error("stop"));
    render(<GroupBillingPanel groupId="g1" />);
    expect(await screen.findByTestId("market-SV")).toHaveAttribute("aria-checked", "true");
    const expected = { 1: "$1.50", 3: "$4.50", 6: "$8", 12: "$15" };
    for (const [m, price] of Object.entries(expected)) expect(screen.getByTestId(`period-${m}`)).toHaveTextContent(price);
    fireEvent.click(screen.getByTestId("period-3"));
    expect(screen.getByTestId("checkout-summary")).toHaveTextContent("Pagas hoy $4.50 (USD) por 3 meses");
    expect(screen.queryByText(/por transferencia/)).toBeNull();
    const pay = screen.getByRole("button", { name: "Pagar $4.50 con tarjeta" });
    expect(pay).toBeDisabled();
    fireEvent.click(pay);
    expect(apiMock.createSubscriptionCheckout).not.toHaveBeenCalled();
    expect(screen.getByTestId("market-confirm").closest("label")).toHaveTextContent("El Salvador");
    expect(screen.getByTestId("market-confirm").closest("label")).toHaveTextContent("dólares (USD)");
    fireEvent.click(screen.getByTestId("market-confirm"));
    fireEvent.click(pay);
    await waitFor(() =>
      expect(apiMock.createSubscriptionCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: "g1", planTier: "basic", periodMonths: 3, method: "card", market: "SV", currency: "USD", marketingConsent: true }),
      ),
    );
  });

  it("changing the market resets the confirmation", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    render(<GroupBillingPanel groupId="g1" />);
    fireEvent.click(await screen.findByTestId("market-SV"));
    fireEvent.click(screen.getByTestId("market-confirm"));
    fireEvent.click(screen.getByTestId("market-GT"));
    expect(screen.getByTestId("market-confirm")).not.toBeChecked();
  });

  it("PLUS is clearly unavailable with no checkout button", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    render(<GroupBillingPanel groupId="g1" />);
    const plus = await screen.findByTestId("plan-plus");
    expect(plus).toHaveTextContent("No disponible por ahora");
    expect(plus).not.toHaveTextContent("Q50");
    expect(plus.querySelector("button")).toBeNull();
  });
});

describe("GroupBillingPanel — paid plan", () => {
  const paid = { plan_tier: "basic", status: "active", valid_until: "2026-12-29", recurring: true, courtesy: false, period_months: 1, next_charge_cents: 1000, next_charge_at: "2026-12-30T04:46:29Z", cancel_at_period_end: false, environment: "live" };
  it("shows period, next charge date and amount, and the cancellation terms", async () => {
    apiMock.getGroupPlan.mockResolvedValue(paid);
    render(<GroupBillingPanel groupId="g1" />);
    expect(await screen.findByTestId("group-plan-active")).toHaveTextContent("Plan BASIC Mensual activo");
    expect(screen.getByTestId("next-charge")).toHaveTextContent("Próximo cobro: Q10");
    expect(screen.getByText(/no hay reembolsos por períodos parciales/)).toBeInTheDocument();
  });
  it("schedules the annual period from the end date instead of charging now", async () => {
    apiMock.getGroupPlan.mockResolvedValue(paid);
    apiMock.scheduleSubscriptionPeriod.mockResolvedValue({ scheduledPeriodMonths: 12, effectiveDate: "2026-12-29", amountCents: 10000 });
    render(<GroupBillingPanel groupId="g1" />);
    fireEvent.click(await screen.findByTestId("period-12"));
    fireEvent.click(screen.getByRole("button", { name: /Programar Anual \(Q100\)/ }));
    await waitFor(() => expect(apiMock.scheduleSubscriptionPeriod).toHaveBeenCalledWith("g1", 12));
    expect(apiMock.createSubscriptionCheckout).not.toHaveBeenCalled();
  });
  it("a USD subscription keeps showing and scheduling in USD", async () => {
    apiMock.getGroupPlan.mockResolvedValue({ ...paid, currency: "USD", next_charge_cents: 150 });
    render(<GroupBillingPanel groupId="g1" />);
    expect(await screen.findByTestId("next-charge")).toHaveTextContent("Próximo cobro: $1.50");
    expect(screen.getByTestId("plan-currency")).toHaveTextContent("USD");
    fireEvent.click(screen.getByTestId("period-12"));
    expect(screen.getByRole("button", { name: /Programar Anual \(\$15\)/ })).toBeInTheDocument();
  });
  it("shows an existing scheduled change", async () => {
    apiMock.getGroupPlan.mockResolvedValue({ ...paid, cancel_at_period_end: true, next_charge_cents: null, scheduled_period_months: 12 });
    render(<GroupBillingPanel groupId="g1" />);
    expect(await screen.findByTestId("scheduled-change")).toHaveTextContent("Cambio programado a Anual (Q100)");
  });
  it("courtesy groups see the courtesy end date and can still subscribe", async () => {
    apiMock.getGroupPlan.mockResolvedValue({ plan_tier: "basic", status: "active", valid_until: "2026-12-30", courtesy: true, recurring: false });
    render(<GroupBillingPanel groupId="g1" />);
    expect(await screen.findByTestId("courtesy")).toHaveTextContent("cortesía BASIC");
    expect(screen.getByTestId("plan-basic")).toBeInTheDocument();
  });
});
