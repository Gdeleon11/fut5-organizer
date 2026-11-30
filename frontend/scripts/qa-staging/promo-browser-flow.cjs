#!/usr/bin/env node
/**
 * Real browser flow on a Preview wired to Supabase STAGING:
 * landing → validate promo code → signup intent → magic-link login → create group with code.
 *   BROWSER_STATE=<json with email/code/link> PREVIEW_URL=https://… SHOTS=<dir> node promo-browser-flow.cjs
 * The Vercel automation bypass header is added only to Preview requests and never printed.
 */
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const PREVIEW = process.env.PREVIEW_URL;
const st = JSON.parse(fs.readFileSync(process.env.BROWSER_STATE, "utf8"));
const SHOTS = process.env.SHOTS;
fs.mkdirSync(SHOTS, { recursive: true });
const bypass = (() => {
  const p = JSON.parse(execSync("vercel api /v9/projects/fut5-organizer", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  return Object.entries(p.protectionBypass || {}).find(([, v]) => v.scope === "automation-bypass")[0];
})();
const host = new URL(PREVIEW).host;
const log = (...a) => console.log(...a);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(`https://${host}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "x-vercel-protection-bypass": bypass } }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && console.log("console.error", m.text().slice(0, 200)));
  page.on("requestfailed", (r) => console.log("requestfailed", r.method(), r.url().split("?")[0], r.failure()?.errorText));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`), fullPage: false });

  // 1. Landing: validate code anonymously
  await page.goto(PREVIEW, { waitUntil: "networkidle" });
  const promo = page.getByPlaceholder("Código promocional (opcional)");
  await promo.scrollIntoViewIfNeeded();
  await promo.fill("NO-EXISTE-123");
  await page.getByRole("button", { name: "Validar código" }).click();
  await page.getByText(/no existe o no está disponible/).waitFor({ timeout: 15000 });
  log("landing invalid code → error shown");
  await shot("01-landing-codigo-invalido");
  await promo.fill(st.code);
  await page.getByRole("button", { name: "Validar código" }).click();
  await page.getByText(/Código válido: 30 días gratis en plan Básico/).waitFor({ timeout: 15000 });
  log("landing valid code → '30 días gratis en plan Básico'");
  await shot("02-landing-codigo-valido");
  // Signup intent persists the validated code for group creation
  const signup = page.getByRole("button", { name: "Crear mi grupo gratis" }).first();
  await signup.click();
  const saved = await page.evaluate(() => localStorage.getItem("fut5_promo_code"));
  log("code persisted for signup:", saved === st.code);

  // 2. Login: magic-link token for the synthetic user verified against Staging Auth
  //    (Staging's redirect allow-list has no Preview URL), session loaded as supabase-js stores it.
  const REF = "ylynjvssjlmhzgmhkrsd", SB = `https://${REF}.supabase.co`;
  const keys = JSON.parse(execSync(`supabase projects api-keys --project-ref ${REF} -o json`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  const sr = keys.find((x) => x.name === "service_role").api_key, anon = keys.find((x) => x.name === "anon").api_key;
  const gl = await (await fetch(`${SB}/auth/v1/admin/generate_link`, { method: "POST", headers: { apikey: sr, Authorization: `Bearer ${sr}`, "Content-Type": "application/json" }, body: JSON.stringify({ type: "magiclink", email: st.email }) })).json();
  const session = await (await fetch(`${SB}/auth/v1/verify`, { method: "POST", headers: { apikey: anon, "Content-Type": "application/json" }, body: JSON.stringify({ type: "magiclink", token_hash: gl.hashed_token || gl.properties?.hashed_token }) })).json();
  if (!session.access_token) throw new Error("verify failed");
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [`sb-${REF}-auth-token`, JSON.stringify(session)]);
  await page.goto(PREVIEW, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot("03-tras-login");
  if (await page.getByText(/Completá tu perfil/i).count()) {
    await page.getByLabel(/Teléfono/i).fill("55550100"); // synthetic QA value
    await page.getByRole("button", { name: /^Entrar$/i }).click();
    await page.waitForTimeout(3500);
    await shot("03b-tras-perfil");
    console.log("after profile:", (await page.locator("body").innerText()).slice(0, 400).replace(/\s+/g, " "));
  }
  const nameInput = page.getByPlaceholder("Ej. Chamusca de los miércoles").first();
  await nameInput.waitFor({ timeout: 20000 });
  const prefilled = await page.getByPlaceholder("Ej. F5-AMIGO30").first().inputValue();
  log("onboarding promo field prefilled:", prefilled === st.code, prefilled);
  await nameInput.fill(`QA Browser Promo ${Date.now()}`);
  await shot("04-onboarding-con-codigo");
  await page.getByRole("button", { name: "Crear grupo" }).first().click();
  await page.getByText(/Código aplicado: 30 días de BASIC gratis/).waitFor({ timeout: 25000 });
  log("group created → 'Código aplicado: 30 días de BASIC gratis'");
  await shot("05-grupo-creado-codigo-aplicado");
  log("page errors:", errors.length ? errors : "none");
  await browser.close();
})().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
