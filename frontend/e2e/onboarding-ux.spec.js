import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { createMockDb, MOCK_SUPABASE_ORIGIN, mockSupabase } from "./mock-supabase.js";

/* Onboarding UX & Conversion: split layout, player vs organizer journeys, consistent
 * loading / error / confirmation states and the first-group screen. Mock Supabase only.
 * With CAPTURE=1 it also saves desktop and mobile screenshots to docs/onboarding-ux/. */
test.use({ baseURL: "http://127.0.0.1:5175" });

const CAPTURE = process.env.CAPTURE === "1";
const SHOTS = path.resolve(process.cwd(), "../docs/onboarding-ux");

async function shot(page, testInfo, name) {
  if (!CAPTURE) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const device = testInfo.project.name.includes("mobile") ? "movil" : "escritorio";
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${device}-${name}.png`), fullPage: true });
}

async function blockOthers(context) {
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "http://127.0.0.1:5175" || u.hostname === "supabase.mock.test") return route.fallback();
    return route.abort();
  });
}

async function mockSignup(context, db) {
  await context.route(`${MOCK_SUPABASE_ORIGIN}/auth/v1/signup**`, async (route) => {
    db.signups = (db.signups || 0) + 1;
    await new Promise((r) => setTimeout(r, 400)); // let the loading state render
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "77777777-7777-4777-8777-777777777777", email: "nuevo@example.test", identities: [{ id: "x" }], confirmed_at: null }) });
  });
}

test("login: split layout with the F5 claim, Google first and recovery link", async ({ context, page }, testInfo) => {
  await blockOthers(context);
  await mockSupabase(context);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Inicia sesión" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Menos mensajes\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar con Google/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "¿Olvidaste tu contraseña?" })).toBeVisible();
  await expect(page.locator(".f5a-roles")).toHaveCount(0);
  await shot(page, testInfo, "01-login");
});

test("login error and loading states are consistent", async ({ context, page }, testInfo) => {
  await blockOthers(context);
  const db = createMockDb();
  db.authError = "Invalid login credentials";
  await mockSupabase(context, db);
  await page.goto("/login");
  await page.getByLabel("Email").fill("nadie@example.test");
  await page.getByLabel("Contraseña").fill("incorrecta-1");
  await page.locator("form.auth-form button[type=submit]").click();
  await expect(page.getByRole("alert")).toHaveText("Email o contraseña incorrectos.");
  await shot(page, testInfo, "02-login-error");
});

test("signup separates player and organizer and confirms by email", async ({ context, page }, testInfo) => {
  await blockOthers(context);
  const db = createMockDb();
  await mockSupabase(context, db);
  await mockSignup(context, db);
  await page.goto("/login?modo=registro&utm_source=facebook&utm_campaign=sv_launch");
  await expect(page.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible({ timeout: 15000 });

  const organizer = page.getByRole("radio", { name: /Organizo un grupo/ });
  const player = page.getByRole("radio", { name: /Voy a jugar/ });
  await expect(organizer).toBeChecked();
  await expect(page.getByText(/Arma tu grupo en minutos/)).toBeVisible();
  await shot(page, testInfo, "03-registro-organizador");

  await page.locator('[data-intent="player"]').click();
  await expect(player).toBeChecked();
  await expect(page.getByText(/Gratis para siempre/)).toBeVisible();
  await shot(page, testInfo, "04-registro-jugador");

  await page.getByLabel("Email").fill("nuevo@example.test");
  await page.getByLabel("Contraseña").fill("segura-123");
  const submitBtn = page.locator("form.auth-form button[type=submit]");
  await submitBtn.click();
  await expect(submitBtn).toHaveAttribute("aria-busy", "true");
  await expect(submitBtn).toHaveText(/Creando tu cuenta/);
  await expect(page.getByRole("status").filter({ hasText: /Cuenta creada/ })).toBeVisible();
  expect(db.signups).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("f5_onboarding_intent"))).toBe("player");
  // UTMs captured on arrival stay available for the checkout attribution.
  expect(await page.evaluate(() => localStorage.getItem("f5_utm_attribution_v1"))).toContain("sv_launch");
  await shot(page, testInfo, "05-registro-confirmacion");
});

test("an invitation skips the role choice and keeps the invite context", async ({ context, page }, testInfo) => {
  await blockOthers(context);
  const db = createMockDb();
  db.publicGroups = [{ id: db.group.id, name: "Jueves Mock" }];
  await mockSupabase(context, db);
  await page.goto(`/login?group=${db.group.id}`);
  await expect(page.getByText(/Te invitaron a «Jueves Mock»/)).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".f5a-roles")).toHaveCount(0);
  await expect(page.locator("form.auth-form button[type=submit]")).toHaveText(/Crear mi cuenta/);
  await shot(page, testInfo, "06-invitacion");
});

test("password recovery keeps a neutral confirmation", async ({ context, page }, testInfo) => {
  await blockOthers(context);
  const db = createMockDb();
  await mockSupabase(context, db);
  await page.goto("/login");
  await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
  await expect(page.getByRole("heading", { name: "Recupera tu acceso" })).toBeVisible();
  await shot(page, testInfo, "07-recuperar");
  await page.getByLabel("Email").fill("nadie@example.test");
  await page.locator("form.auth-form button[type=submit]").click();
  await expect(page.getByText(/te enviamos un enlace/i)).toBeVisible();
  expect(db.recoverRequests).toBe(1);
  await shot(page, testInfo, "08-recuperar-enviado");
});

for (const intent of ["organizer", "player"]) {
  test(`first-group screen leads with the ${intent} path`, async ({ context, page }, testInfo) => {
    await blockOthers(context);
    const db = createMockDb();
    db.group_members = [];
    await mockSupabase(context, db);
    await context.addInitScript((v) => localStorage.setItem("f5_onboarding_intent", v), intent);
    await page.goto("/login");
    await page.getByLabel("Email").fill("jugador@example.test");
    await page.getByLabel("Contraseña").fill("mock-password-1");
    await page.locator("form.auth-form button[type=submit]").click();
    const paths = page.locator(".f5a-paths > section");
    await expect(paths.first()).toBeVisible({ timeout: 15000 });
    await expect(paths.first()).toHaveAttribute("data-path", intent === "player" ? "join" : "create");
    await expect(paths.first()).toHaveClass(/is-primary/);
    await expect(page.getByPlaceholder("Ej. F5-AMIGO30")).toBeVisible();
    await shot(page, testInfo, intent === "player" ? "10-primer-grupo-jugador" : "09-primer-grupo-organizador");
  });
}
