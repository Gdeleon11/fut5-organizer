#!/usr/bin/env node
/**
 * Promo codes (F5-AMIGO30) — Supabase STAGING end-to-end QA over real HTTP.
 * Staging only (ylynjvssjlmhzgmhkrsd). Never Production. Never consumes F5-AMIGO30.
 *
 *   QA_STATE=/path/outside/repo.json node promo-codes-suite.cjs run       full suite
 *   QA_STATE=... PREVIEW_URL=https://… node promo-codes-suite.cjs checkout  conversion: 4 BASIC periods (Sandbox)
 *   QA_STATE=... node promo-codes-suite.cjs cleanup                        delete synthetic users/groups/codes
 */
const { execSync } = require("node:child_process");
const fs = require("node:fs");

const STAGING_REF = "ylynjvssjlmhzgmhkrsd";
const BASE_URL = `https://${STAGING_REF}.supabase.co`;
const STATE = process.env.QA_STATE;
if (!STATE) throw new Error("Set QA_STATE to a path outside the repo.");

const sh = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const keys = (() => {
  const k = JSON.parse(sh(`supabase projects api-keys --project-ref ${STAGING_REF} -o json`));
  return { anon: k.find((x) => x.name === "anon").api_key, sr: k.find((x) => x.name === "service_role").api_key };
})();
const load = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {});
const save = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 });
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

async function sb(path, { method = "GET", bearer, body, prefer, key = keys.sr } = {}) {
  const headers = { apikey: key, Authorization: `Bearer ${bearer || key}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await res.text();
  let data; try { data = t ? JSON.parse(t) : null; } catch { data = t; }
  return { status: res.status, ok: res.ok, data };
}
const rpc = (fn, body, bearer, key = keys.anon) => sb(`/rest/v1/rpc/${fn}`, { method: "POST", key, bearer, body });
async function login(u) {
  const r = await sb("/auth/v1/token?grant_type=password", { method: "POST", key: keys.anon, body: { email: u.email, password: u.password } });
  if (!r.ok) throw new Error(`login ${u.email} failed`);
  return r.data.access_token;
}

const TAG = Date.now();
async function setup() {
  const s = load();
  if (s.users) return s;
  const password = `PcQa!${TAG}Stg`;
  s.users = {};
  for (const tag of ["admin", "player", "outsider"]) {
    const email = `promo-qa-${tag}-${TAG}@f5staging.test`;
    const u = await sb("/auth/v1/admin/users", { method: "POST", body: { email, password, email_confirm: true, user_metadata: { full_name: `QA Promo ${tag}` } } });
    if (!u.ok) throw new Error(`create ${tag}: ${JSON.stringify(u.data)}`);
    await sb("/rest/v1/profiles", { method: "POST", prefer: "resolution=merge-duplicates", body: { id: u.data.id, full_name: `QA Promo ${tag}`, nickname: `QAP_${tag}`, is_active: true } });
    s.users[tag] = { id: u.data.id, email, password };
  }
  // N = new group, P = paid (canceled, still valid), C1..C10 = concurrency, S = same-group race
  const names = ["N", "P", "S", ...Array.from({ length: 10 }, (_, i) => `C${i + 1}`)];
  const r = await sb("/rest/v1/groups", { method: "POST", prefer: "return=representation",
    body: names.map((n) => ({ name: `QA Promo ${n} ${TAG}`, owner_id: s.users.admin.id })) });
  if (!r.ok) throw new Error(`groups: ${JSON.stringify(r.data)}`);
  s.groups = Object.fromEntries(r.data.map((g) => [g.name.split(" ")[2], g.id]));
  const members = Object.values(s.groups).map((g) => ({ group_id: g, profile_id: s.users.admin.id, role: "super_admin", is_active: true }));
  members.push({ group_id: s.groups.N, profile_id: s.users.player.id, role: "player", is_active: true });
  const m = await sb("/rest/v1/group_members", { method: "POST", body: members });
  if (!m.ok) throw new Error(`members: ${JSON.stringify(m.data)}`);
  const exp = addDays(today(), 30);
  s.codes = { ok: `QA-PROMO-${TAG}`, race: `QA-RACE-${TAG}`, expired: `QA-EXP-${TAG}`, paid: `QA-PAID-${TAG}`,
    same: Array.from({ length: 5 }, (_, i) => `QA-SAME${i}-${TAG}`) };
  const codes = [
    { code: s.codes.ok, expires_at: exp }, { code: s.codes.race, expires_at: exp }, { code: s.codes.paid, expires_at: exp },
    { code: s.codes.expired, expires_at: addDays(today(), -1) }, ...s.codes.same.map((code) => ({ code, expires_at: exp })),
  ].map((c) => ({ ...c, plan_tier: "basic", free_days: 30, max_redemptions: 1, campaign_id: "qa", is_active: true }));
  const c = await sb("/rest/v1/promo_codes", { method: "POST", body: codes });
  if (!c.ok) throw new Error(`codes: ${JSON.stringify(c.data)}`);
  // Paid group: a Recurrente subscription canceled at period end but still valid (like Grupo Prueba)
  const p = await sb("/rest/v1/group_subscriptions", { method: "POST", body: {
    group_id: s.groups.P, plan_tier: "basic", status: "canceled", valid_from: today(), valid_until: addDays(today(), 20),
    environment: "live", provider: "recurrente", provider_subscription_id: `su_qa_${TAG}`, period_months: 1, amount_cents: 1000, cancel_at_period_end: true } });
  if (!p.ok) throw new Error(`paid row: ${JSON.stringify(p.data)}`);
  save(s);
  return s;
}

const code = (r) => String(r.data?.message || r.data?.error || "");
const snapshot = () => JSON.parse(sh(`supabase db query --linked "select (select count(*) from public.subscription_payments) payments, (select count(*) from public.revenue_ledger) ledger, (select json_agg(m) from public.revenue_mrr m) mrr, (select used_count from public.promo_codes where code='F5-AMIGO30') amigo_used"`)).rows[0];

async function run() {
  const s = await setup();
  const out = [];
  const t = (label, pass, detail = "") => out.push({ label, pass: !!pass, detail: String(detail).slice(0, 90) });
  const before = snapshot();
  const admin = await login(s.users.admin), player = await login(s.users.player), outsider = await login(s.users.outsider);

  // Validation (anon, as the landing does)
  let r = await rpc("validate_promo_code", { p_code: "f5-amigo30" });
  t("anon validates F5-AMIGO30 (no consumption)", r.data?.valid === true, JSON.stringify(r.data));
  r = await rpc("validate_promo_code", { p_code: "NO-EXISTE" }); t("invalid code", r.data?.reason === "not_found", r.data?.reason);
  r = await rpc("validate_promo_code", { p_code: s.codes.expired }); t("expired code", r.data?.reason === "expired", r.data?.reason);
  // Table not readable / writable from clients
  r = await sb("/rest/v1/promo_codes?select=code", { key: keys.anon }); t("anon cannot list codes", r.status === 401 || (Array.isArray(r.data) && r.data.length === 0), r.status);
  r = await sb("/rest/v1/promo_codes?select=code", { key: keys.anon, bearer: admin }); t("authenticated cannot list codes", Array.isArray(r.data) && r.data.length === 0, JSON.stringify(r.data));
  r = await sb(`/rest/v1/promo_codes?code=eq.${s.codes.ok}`, { method: "PATCH", key: keys.anon, bearer: admin, prefer: "return=representation", body: { max_redemptions: 99 } });
  t("authenticated cannot edit codes", Array.isArray(r.data) ? r.data.length === 0 : !r.ok, r.status);
  // Authorization
  r = await rpc("redeem_promo_code", { p_code: s.codes.ok, p_group_id: s.groups.N });
  t("anon cannot redeem", !r.ok && r.status !== 200, `${r.status} ${code(r)}`);
  r = await rpc("redeem_promo_code", { p_code: s.codes.ok, p_group_id: s.groups.N }, player);
  t("player of the group cannot redeem", code(r).includes("not_group_admin"), code(r));
  r = await rpc("redeem_promo_code", { p_code: s.codes.ok, p_group_id: s.groups.N }, outsider);
  t("user outside the group cannot redeem", code(r).includes("not_group_admin"), code(r));
  r = await rpc("redeem_promo_code", { p_code: s.codes.expired, p_group_id: s.groups.N }, admin);
  t("expired code refused", code(r).includes("promo_code_expired"), code(r));
  r = await rpc("redeem_promo_code", { p_code: "NO-EXISTE", p_group_id: s.groups.N }, admin);
  t("invalid code refused", code(r).includes("promo_code_not_found"), code(r));
  // Paid subscription cannot be replaced
  r = await rpc("redeem_promo_code", { p_code: s.codes.paid, p_group_id: s.groups.P }, admin);
  t("paid (canceled, valid) group refused", code(r).includes("group_already_subscribed"), code(r));
  r = await sb(`/rest/v1/group_subscriptions?group_id=eq.${s.groups.P}&select=provider,amount_cents,status,provider_subscription_id`);
  t("paid row untouched", r.data.length === 1 && r.data[0].provider === "recurrente" && r.data[0].amount_cents === 1000, JSON.stringify(r.data));
  // Real redemption
  r = await rpc("redeem_promo_code", { p_code: s.codes.ok.toLowerCase(), p_group_id: s.groups.N }, admin);
  t("admin redeems on new group", r.data?.redeemed === true, JSON.stringify(r.data));
  s.redeemResult = r.data;
  r = await sb(`/rest/v1/group_subscriptions?group_id=eq.${s.groups.N}&select=*`);
  const row = r.data[0];
  s.redeemRow = row;
  t("BASIC courtesy row", row && row.plan_tier === "basic" && row.provider === "courtesy" && row.status === "active", JSON.stringify(row && { p: row.provider, t: row.plan_tier }));
  t("exactly 30 days", row && row.valid_from === today() && row.valid_until === addDays(today(), 30), `${row?.valid_from}→${row?.valid_until}`);
  t("no card/charge/renewal", row && row.amount_cents === 0 && !row.provider_subscription_id && !row.provider_checkout_id && !row.cancel_at_period_end, "");
  r = await rpc("group_plan", { p_group_id: s.groups.N }, player);
  t("player sees BASIC courtesy, no next charge", r.data?.plan_tier === "basic" && r.data?.courtesy === true && r.data?.next_charge_cents == null, JSON.stringify(r.data));
  r = await rpc("redeem_promo_code", { p_code: s.codes.ok, p_group_id: s.groups.C1 }, admin);
  t("used code refused", code(r).includes("promo_code_fully_redeemed"), code(r));
  r = await rpc("validate_promo_code", { p_code: s.codes.ok }); t("validate reports used", r.data?.reason === "fully_redeemed", r.data?.reason);
  // Concurrency 1: one code, 10 groups, 10 simultaneous requests
  const cgroups = Array.from({ length: 10 }, (_, i) => s.groups[`C${i + 1}`]);
  const race = await Promise.all(cgroups.map((g) => rpc("redeem_promo_code", { p_code: s.codes.race, p_group_id: g }, admin)));
  const wins = race.filter((x) => x.data?.redeemed === true).length;
  const losses = race.filter((x) => code(x).includes("promo_code_fully_redeemed")).length;
  t("race same code x10: exactly 1 redemption", wins === 1 && losses === 9, `wins=${wins} fully_redeemed=${losses}`);
  r = await sb(`/rest/v1/group_subscriptions?group_id=in.(${cgroups.join(",")})&select=group_id`);
  t("race same code: exactly 1 courtesy row", r.data.length === 1, r.data.length);
  r = await sb(`/rest/v1/promo_codes?code=eq.${s.codes.race}&select=used_count`);
  t("race same code: used_count = 1", r.data[0].used_count === 1, r.data[0].used_count);
  // Concurrency 2: one group, 5 different codes simultaneously
  const race2 = await Promise.all(s.codes.same.map((c) => rpc("redeem_promo_code", { p_code: c, p_group_id: s.groups.S }, admin)));
  const wins2 = race2.filter((x) => x.data?.redeemed === true).length;
  r = await sb(`/rest/v1/promo_codes?code=in.(${s.codes.same.join(",")})&select=used_count`);
  const used2 = r.data.reduce((a, x) => a + x.used_count, 0);
  t("race same group x5 codes: 1 redemption, 1 code consumed", wins2 === 1 && used2 === 1, `wins=${wins2} consumed=${used2} errs=${race2.map(code).filter(Boolean).map((e) => e.slice(0, 30)).join("|")}`);
  // Money
  const after = snapshot();
  t("no payments / no ledger rows added", after.payments === before.payments && after.ledger === before.ledger, `${before.payments}->${after.payments}`);
  const live = (x) => (x.mrr || []).find((m) => m.environment === "live") || {};
  t("paid MRR unchanged (live)", live(after).mrr_cents === live(before).mrr_cents && live(after).paying_groups === live(before).paying_groups + 0,
    `mrr ${live(before).mrr_cents}->${live(after).mrr_cents} paying ${live(before).paying_groups}->${live(after).paying_groups} courtesy ${live(before).courtesy_groups}->${live(after).courtesy_groups}`);
  t("F5-AMIGO30 never consumed", after.amigo_used === 0, after.amigo_used);
  save(s);
  console.table(out);
  const failed = out.filter((x) => !x.pass).length;
  console.log(failed ? `FAILED: ${failed}` : `ALL ${out.length} PASSED`);
  process.exitCode = failed ? 1 : 0;
}

async function checkout() {
  const s = load();
  const PREVIEW = process.env.PREVIEW_URL;
  if (!PREVIEW) throw new Error("Set PREVIEW_URL");
  const bypass = (() => {
    const p = JSON.parse(sh("vercel api /v9/projects/fut5-organizer"));
    return Object.entries(p.protectionBypass || {}).find(([, v]) => v.scope === "automation-bypass")[0];
  })();
  const jwt = await login(s.users.admin);
  for (const months of [1, 3, 6, 12]) {
    const res = await fetch(`${PREVIEW}/api/subscriptions/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-protection-bypass": bypass, Authorization: `Bearer ${jwt}` },
      body: JSON.stringify({ groupId: s.groups.N, planTier: "basic", method: "card", periodMonths: months }),
    });
    const data = await res.json().catch(() => null);
    console.log(JSON.stringify({ months, status: res.status, hasCheckoutUrl: !!(data?.checkoutUrl || data?.url), error: data?.error }));
  }
}

async function cleanup() {
  const s = load();
  if (!s.groups) return console.log("nothing to clean");
  const ids = Object.values(s.groups).join(",");
  for (const t of ["subscription_checkouts", "group_subscriptions", "group_members", "settings"]) await sb(`/rest/v1/${t}?group_id=in.(${ids})`, { method: "DELETE" });
  await sb(`/rest/v1/groups?id=in.(${ids})`, { method: "DELETE" });
  await sb(`/rest/v1/promo_codes?campaign_id=eq.qa`, { method: "DELETE" });
  for (const u of Object.values(s.users)) {
    await sb(`/rest/v1/profiles?id=eq.${u.id}`, { method: "DELETE" });
    await sb(`/auth/v1/admin/users/${u.id}`, { method: "DELETE" });
  }
  fs.unlinkSync(STATE);
  console.log("cleaned");
}

const cmd = process.argv[2];
({ run, checkout, cleanup }[cmd] || (() => console.log("usage: run | checkout | cleanup")))().catch((e) => { console.error(e); process.exit(1); });
