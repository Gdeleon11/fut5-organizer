import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { authErrorMessage } from "../authMessages.js";
import PlayerBadge from "../components/PlayerBadge.jsx";
import FifaCard, { calculateFifaStats } from "../components/FifaCard.jsx";
import SkillDistribution from "../components/SkillDistribution.jsx";
import ProfileForm from "../pages/ProfileForm.jsx";
import OnboardingCards from "../components/matchday/OnboardingCards.jsx";
import { validateStyle } from "../players/playerStyle.js";

// Recharts ResponsiveContainer needs ResizeObserver in jsdom
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub;
}

describe("Commercial Readiness — P0 auth messages & voseo", () => {
  it("translates OAuth provider disabled and access_denied into Spanish", () => {
    expect(authErrorMessage({ message: "Unsupported provider: provider is not enabled" })).toMatch(/Google no está habilitado/);
    expect(authErrorMessage({ message: "access_denied" })).toMatch(/canceló el inicio de sesión con Google/);
  });

  it("uses neutral Spanish (no voseo) in playerStyle validation", () => {
    const err = validateStyle({ attack: -1, defense: 0, passing: 0, pace: 0, goalkeeping: 0 }, "Forward");
    expect(err).toMatch(/usa un número entero/);
    expect(err).not.toMatch(/usá/);
  });
});

describe("Commercial Readiness — unrated player consistency (no invented OVR 70/60 or Plata)", () => {
  const unratedProfile = { id: "u1", full_name: "Carlos Mendoza", preferred_position: "Midfielder" };

  it("PlayerBadge shows 'Sin rating' instead of 'Cobre' when rating is null", () => {
    render(<PlayerBadge rating={null} />);
    expect(screen.getByText("Sin rating")).toBeTruthy();
    expect(screen.queryByText("Cobre")).toBeNull();
  });

  it("FifaCard shows unrated base state without invented 60 or silver class", () => {
    const { container } = render(<FifaCard profile={unratedProfile} ratingObj={null} playerSkills={[]} matchStats={[]} />);
    expect(container.querySelector(".fifa-card-container.unrated")).toBeTruthy();
    expect(container.querySelector(".fifa-card-container.silver")).toBeNull();
    expect(container.querySelector(".fifa-overall").textContent).toBe("—");
  });

  it("SkillDistribution shows 'Sin rating' and '—' when unrated, not Plata / 60", () => {
    render(<SkillDistribution profile={unratedProfile} ratingObj={null} playerSkills={[]} matchStats={[]} />);
    expect(screen.getByText("Sin rating")).toBeTruthy();
    expect(screen.queryByText("Plata")).toBeNull();
    expect(screen.queryByText("60")).toBeNull();
  });

  it("preserves calculateFifaStats formula unchanged when an official rating exists", () => {
    const ratingObj = { attack_rating: 4, midfield_rating: 4, defense_rating: 3, goalkeeper_rating: 2 };
    const stats = calculateFifaStats(unratedProfile, ratingObj, [], false, 3, []);
    expect(stats.overall).toBe(75);
    const { container } = render(<FifaCard profile={unratedProfile} ratingObj={ratingObj} playerSkills={[]} matchStats={[]} />);
    expect(container.querySelector(".fifa-card-container.silver")).toBeTruthy();
    expect(container.querySelector(".fifa-overall").textContent).toBe("75");
  });
});

describe("Commercial Readiness — P1 guided sports identity onboarding (ProfileForm complete)", () => {
  it("shows name, position pills, optional 10-point style, photo, and live initial FifaCard", async () => {
    const onSave = vi.fn().mockResolvedValue({});
    render(<ProfileForm initialProfile={{ id: "u1", full_name: "" }} mode="complete" onSave={onSave} />);

    expect(screen.getByText("Arma tu carta de jugador")).toBeTruthy();
    expect(screen.getByText("Tu carta inicial")).toBeTruthy();
    expect(screen.getByText("Autodeclarado")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Ej. Carlos Mendoza"), { target: { value: "Carlos Mendoza" } });
    fireEvent.click(screen.getByRole("radio", { name: /Delantero/ }));
    fireEvent.click(screen.getByRole("button", { name: /Guardar y continuar/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const [profilePayload, avatarFile, stylePayload] = onSave.mock.calls[0];
    expect(profilePayload).toMatchObject({ full_name: "Carlos Mendoza", preferred_position: "Forward" });
    expect(avatarFile).toBeNull();
    expect(stylePayload).toMatchObject({ attack: 5, defense: 1, passing: 2, pace: 2, goalkeeping: 0 });
  });

  it("allows skipping self-declared qualities and saves profile with stylePayload = null", async () => {
    const onSave = vi.fn().mockResolvedValue({});
    render(<ProfileForm initialProfile={{ id: "u1", full_name: "" }} mode="complete" onSave={onSave} />);

    fireEvent.change(screen.getByPlaceholderText("Ej. Carlos Mendoza"), { target: { value: "Luis Pérez" } });
    fireEvent.click(screen.getByRole("button", { name: "Omitir por ahora" }));
    fireEvent.click(screen.getByRole("button", { name: /Guardar y continuar/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][2]).toBeNull();
  });
});

describe("Commercial Readiness — P1 invitations & next step CTA", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows free player invite CTA + next step create match, without any 5% referral discount", () => {
    const onCreate = vi.fn();
    render(
      <OnboardingCards
        invite={{ groupName: "Fútbol Jueves", text: "Únete", link: "https://f5manager.lat/?group=abc" }}
        nextAction={{ label: "Crear primer partido", onClick: onCreate }}
      />,
    );
    expect(screen.getByText(/Invita jugadores gratis a «Fútbol Jueves»/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Enviar por WhatsApp/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Copiar enlace/ })).toBeTruthy();
    expect(screen.queryByText(/5%/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Crear primer partido/ }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
