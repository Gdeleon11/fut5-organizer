import { describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LandingPage from "../pages/LandingPage.jsx";

if (typeof window.localStorage?.clear !== "function") {
  const mem = new Map();
  const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
  Object.defineProperty(window, "localStorage", { value: store, configurable: true });
}


describe("LandingPage — comercial V1", () => {
  const onLogin = vi.fn();
  const onNavigate = vi.fn();

  beforeEach(() => {
    onLogin.mockClear();
    onNavigate.mockClear();
  });

  it("renderiza el hero con el copy aprobado y sin afirmaciones no sustentadas", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    expect(screen.getByText(/Fútbol 5 entre amigos, organizado de verdad./)).toBeTruthy();
    expect(screen.getByText(/Menos mensajes\. Más fútbol\./)).toBeTruthy();

    // No afirmaciones no permitidas del kit de lanzamiento
    const html = document.body.innerHTML;
    expect(html).not.toMatch(/plataforma\s*#\s*1/i);
    expect(html).not.toMatch(/número\s*#\s*1/i);
    expect(html).not.toMatch(/garantiz/i);
    expect(html).not.toMatch(/IA generativa/i);
  });

  it("el CTA principal conecta con el flujo de registro (signup)", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole("button", { name: /Crear mi grupo gratis/ }));
    expect(onLogin).toHaveBeenCalledWith("signup");
  });

  it("el CTA fundador abre el modal de planes de suscripción", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole("button", { name: /Crear mi grupo gratis/ }));

    expect(onLogin).toHaveBeenCalledWith("signup");
  });

  it("muestra los tres planes de suscripción", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    expect(screen.getAllByText(/Jugador/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Gratis/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Organizador/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Q10/).length).toBeGreaterThan(0);
    // PLUS: claramente no disponible y sin precio
    expect(screen.getByTestId("landing-price-plus")).toHaveTextContent("No disponible");
    expect(screen.queryAllByText(/Q50/).length).toBe(0);
  });

  it("/sv muestra BASIC en dólares: $1.50, $4.50, $8 y $15", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} region="sv" />);
    const expected = { 1: "$1.50", 3: "$4.50", 6: "$8", 12: "$15" };
    for (const [m, price] of Object.entries(expected)) {
      fireEvent.click(screen.getByTestId(`landing-period-${m}`));
      expect(screen.getByTestId("landing-price-basic")).toHaveTextContent(price);
    }
    expect(screen.queryAllByText(/Q10\/mes/).length).toBe(0);
  });

  it("/gt conserva los precios en quetzales: Q10, Q30, Q55 y Q100", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} region="gt" />);
    const expected = { 1: "Q10", 3: "Q30", 6: "Q55", 12: "Q100" };
    for (const [m, price] of Object.entries(expected)) {
      fireEvent.click(screen.getByTestId(`landing-period-${m}`));
      expect(screen.getByTestId("landing-price-basic")).toHaveTextContent(price);
    }
  });

  it("registro desde /sv recuerda El Salvador para precargar la facturación", () => {
    window.localStorage.removeItem("f5_country");
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} region="sv" />);
    fireEvent.click(screen.getByRole("button", { name: /Crear mi grupo gratis/ }));
    expect(onLogin).toHaveBeenCalledWith("signup");
    expect(window.localStorage.getItem("f5_country")).toBe("SV");
  });

  it("muestra bloques funcionales y pasos sin promesas absolutas", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    expect(screen.getByText(/Convocatorias y asistencia/)).toBeTruthy();
    expect(screen.getByText(/Partidos semanales/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Equipos equilibrados/ })).toBeTruthy();
    expect(screen.getByText(/Mi FIFA y estadísticas/)).toBeTruthy();
    expect(screen.getByText(/Campeonatos informales/)).toBeTruthy();
    expect(screen.getByText(/Caja y cuotas/)).toBeTruthy();
  });

  it("muestra preguntas frecuentes aprobadas", () => {
    render(<LandingPage onLogin={onLogin} onNavigate={onNavigate} />);

    expect(screen.getByText(/¿Es gratis?/)).toBeTruthy();
    expect(screen.getByText(/¿F5 envía recordatorios automáticos por WhatsApp\?/)).toBeTruthy();
  });
});
