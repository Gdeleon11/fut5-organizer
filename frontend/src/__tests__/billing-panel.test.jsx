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

beforeEach(() => {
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
});

describe("GroupBillingPanel — no plan", () => {
  it("shows the 4 periods with totals, does NOT preselect, then shows the full summary", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    render(<GroupBillingPanel groupId="g1" />);
    await screen.findByTestId("plan-basic");
    for (const m of [1, 3, 6, 12]) expect(screen.getByTestId(`period-${m}`)).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByTestId("checkout-summary")).toBeNull();
    expect(screen.queryByText(/con tarjeta/)).toBeNull();
    expect(screen.getByTestId("period-12")).toHaveTextContent("Paga 10 meses. Disfruta 12");
    expect(screen.getByTestId("period-12")).toHaveTextContent("Ahorrás Q20 (17%)");
    expect(screen.getByTestId("period-6")).toHaveTextContent("Ahorrás Q5 (8%)");
    expect(screen.getByTestId("period-3")).toHaveTextContent("Mismo precio que mensual");

    fireEvent.click(screen.getByTestId("period-12"));
    const summary = screen.getByTestId("checkout-summary");
    expect(summary).toHaveTextContent("Pagás hoy Q100 por 12 meses");
    expect(summary).toHaveTextContent("Se renueva automáticamente cada año por Q100");
    expect(summary).toHaveTextContent("Podés cancelar la renovación");
    expect(screen.getByRole("button", { name: "Pagar Q100 con tarjeta" })).toBeInTheDocument();
  });

  it("sends only planTier + periodMonths to the server", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    apiMock.createSubscriptionCheckout.mockRejectedValue(new Error("stop"));
    render(<GroupBillingPanel groupId="g1" />);
    fireEvent.click(await screen.findByTestId("period-6"));
    fireEvent.click(screen.getByRole("button", { name: "Pagar Q55 con tarjeta" }));
    await waitFor(() => expect(apiMock.createSubscriptionCheckout).toHaveBeenCalledWith({ groupId: "g1", planTier: "basic", periodMonths: 6, method: "card" }));
  });

  it("PLUS is 'Próximamente' with no checkout button", async () => {
    apiMock.getGroupPlan.mockResolvedValue(null);
    render(<GroupBillingPanel groupId="g1" />);
    const plus = await screen.findByTestId("plan-plus");
    expect(plus).toHaveTextContent("Próximamente");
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
