import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { createMockDb, MOCK_SUPABASE_ORIGIN, mockSupabase } from "./mock-supabase.js";

test.use({ baseURL: "http://127.0.0.1:5175" });

const CAPTURE = process.env.CAPTURE === "1";
const SHOTS = path.resolve(process.cwd(), "../docs/commercial-readiness-qa");

async function shot(page, name) {
  if (!CAPTURE) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

async function blockOthers(context) {
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "http://127.0.0.1:5175" || u.hostname === "supabase.mock.test") return route.fallback();
    return route.abort();
  });
}

test("hides Google OAuth button when Supabase auth settings report google disabled", async ({ context, page }) => {
  await blockOthers(context);
  const db = createMockDb();
  db.googleEnabled = false;
  await mockSupabase(context, db);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Inicia sesión" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: /Continuar con Google/ })).toHaveCount(0);
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("unconfirmed email signup does not fire signup_complete (fires signup_start requested)", async ({ context, page }) => {
  const analyticsEvents = [];
  await context.route("**/api/analytics/events", async (route) => {
    analyticsEvents.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await blockOthers(context);
  const db = createMockDb();
  await mockSupabase(context, db);
  await context.route(`${MOCK_SUPABASE_ORIGIN}/auth/v1/signup**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "77777777-7777-4777-8777-777777777777",
        email: "pendiente@example.test",
        identities: [{ id: "x" }],
        confirmed_at: null,
      }),
    }),
  );

  await page.goto("/login?modo=registro");
  await page.getByLabel("Email").fill("pendiente@example.test");
  await page.getByLabel("Contraseña").fill("segura-123");
  await page.locator("form.auth-form button[type=submit]").click();
  await expect(page.getByRole("status").filter({ hasText: /Cuenta creada/ })).toBeVisible({ timeout: 15000 });

  expect(analyticsEvents.some((e) => e.event === "signup_complete")).toBe(false);
  expect(analyticsEvents.some((e) => e.event === "signup_start" && e.properties?.step === "email_requested")).toBe(true);
});

test("new user completes guided sports identity onboarding (profile + player_styles before group) and sees unrated FifaCard", async ({ context, page }) => {
  await blockOthers(context);
  const db = createMockDb();
  db.user.confirmed_at = "2026-12-08T10:00:00Z";
  db.profiles[0].full_name = "";
  db.profiles[0].nickname = null;
  db.group_members = [];
  await mockSupabase(context, db);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("jugador@example.test");
  await page.getByLabel("Contraseña").fill("mock-password-1");
  await page.locator("form.auth-form button[type=submit]").click();

  await expect(page.getByRole("heading", { name: "Arma tu carta de jugador" })).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".fifa-card-container.unrated")).toBeVisible();
  await expect(page.locator(".fifa-overall")).toHaveText("—");
  await page.getByPlaceholder("Ej. Carlos Mendoza").fill("Carlos Mendoza");
  await page.getByRole("radio", { name: /Delantero/ }).click();
  await shot(page, "1440-onboarding-identidad");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);

  await page.getByRole("button", { name: /Guardar y continuar/ }).click();
  await expect(page.getByRole("heading", { name: /Crea tu grupo|Encuentra tu grupo/ })).toBeVisible({ timeout: 15000 });

  // Both profile and player_styles persisted before having a group
  expect(db.writes.some((w) => w.table === "profiles" && w.body?.full_name === "Carlos Mendoza")).toBe(true);
  expect(db.writes.some((w) => w.table === "player_styles" && w.body?.attack === 5)).toBe(true);
});

for (const design of ["editorial", "command"]) {
  for (const vp of [
    { name: "1440x900", width: 1440, height: 900 },
    { name: "390x844", width: 390, height: 844 },
  ]) {
    test(`Mi FIFA (${design} @ ${vp.name}) has balanced layout, no OVR 70/60/Plata discrepancy when unrated, and no overflow`, async ({ context, page }) => {
      await blockOthers(context);
      const db = createMockDb({ design });
      db.group_members[0].role = "admin";
      db.matches = [];
      await mockSupabase(context, db);

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login");
      await page.getByLabel("Email").fill("jugador@example.test");
      await page.getByLabel("Contraseña").fill("mock-password-1");
      await page.locator("form.auth-form button[type=submit]").click();

      // Verify immediate invite + next step CTA on empty Partidos
      await expect(page.locator('[data-onboarding-card="invite"]')).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[data-onboarding-next="create-match"]')).toBeVisible();
      if (design === "editorial") {
        await shot(page, `${vp.name}-partidos-onboarding`);
      }

      // Navigate to Mi FIFA
      await page.goto("/perfil");
      await expect(page.locator('[data-view="mi-fifa"]')).toBeVisible({ timeout: 15000 });
      await expect(page.locator(".fifa-card-container.unrated")).toBeVisible();
      await expect(page.locator(".fifa-overall")).toHaveText("—");
      await expect(page.locator(".mf-account-zone")).toBeVisible();
      await expect(page.getByText("OVR 70")).toHaveCount(0);
      await expect(page.getByText("Plata")).toHaveCount(0);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow).toBe(false);
      await shot(page, `${vp.name}-mi-fifa-${design}`);
    });
  }
}
