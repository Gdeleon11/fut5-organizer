#!/usr/bin/env node
/**
 * Recurrente SANDBOX ↔ Preview ↔ Supabase STAGING end-to-end QA.
 * Staging only (ylynjvssjlmhzgmhkrsd). Never Production. Never LIVE keys.
 *
 *   node recurrente-sandbox-suite.cjs setup            synthetic users + groups A/B/H
 *   node recurrente-sandbox-suite.cjs checkout A basic  create hosted checkout (prints URL)
 *   node recurrente-sandbox-suite.cjs negatives        authz / pricing checks against Preview
 *   node recurrente-sandbox-suite.cjs status           evidence from Staging
 *   node recurrente-sandbox-suite.cjs cancel A         cancel at period end
 *   node recurrente-sandbox-suite.cjs renewal-setup    group R + Test Clock customer + Q10 checkout
 *   node recurrente-sandbox-suite.cjs renewal-advance  move the clock past the period end (real renewal charge)
 *   node recurrente-sandbox-suite.cjs cleanup          delete synthetic users/groups
 *
 * State (test passwords, ids) is kept in $QA_STATE (outside the repo).
 */
const { execSync } = require("node:child_process");
const fs = require("node:fs");

const STAGING_REF = "ylynjvssjlmhzgmhkrsd";
const BASE_URL = `https://${STAGING_REF}.supabase.co`;
const PREVIEW = process.env.PREVIEW_URL || "https://fut5-revenue-sandbox.vercel.app";
const STATE = process.env.QA_STATE;
if (!STATE) throw new Error("Set QA_STATE to a path outside the repo.");

const sh = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const keys = (() => {
  const k = JSON.parse(sh(`supabase projects api-keys --project-ref ${STAGING_REF} -o json`));
  return { anon: k.find((x) => x.name === "anon").api_key, sr: k.find((x) => x.name === "service_role").api_key };
})();
const bypass = () => {
  const p = JSON.parse(sh("vercel api /v9/projects/fut5-organizer"));
  return Object.entries(p.protectionBypass || {}).find(([, v]) => v.scope === "automation-bypass")[0];
};
const load = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {});
const save = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 });

async function sb(path, { method = "GET", bearer, body, prefer, key = keys.sr } = {}) {
  const headers = { apikey: key, Authorization: `Bearer ${bearer || key}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await res.text();
  let data; try { data = t ? JSON.parse(t) : null; } catch { data = t; }
  return { status: res.status, ok: res.ok, data };
}
async function login(u) {
  const r = await sb("/auth/v1/token?grant_type=password", { method: "POST", key: keys.anon, body: { email: u.email, password: u.password } });
  if (!r.ok) throw new Error(`login ${u.email} failed`);
  return r.data.access_token;
}
async function preview(path, jwt, body) {
  const res = await fetch(`${PREVIEW}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-vercel-protection-bypass": bypass(), ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(body),
  });
  let data; try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const ROLES = { adminA: ["A", "super_admin"], playerA: ["A", "player"], adminB: ["B", "admin"], adminH: ["H", "admin"] };

async function setup() {
  const s = load();
  if (s.groups) return console.log("already set up", s.groups);
  const password = `RcQa!${Date.now()}Stg`;
  s.users = {};
  for (const tag of Object.keys(ROLES)) {
    const email = `rc-qa-${tag.toLowerCase()}-${Date.now()}@f5staging.test`;
    const u = await sb("/auth/v1/admin/users", { method: "POST", body: { email, password, email_confirm: true, user_metadata: { full_name: `QA ${tag}` } } });
    if (!u.ok) throw new Error(`create ${tag}: ${JSON.stringify(u.data)}`);
    await sb("/rest/v1/profiles", { method: "POST", prefer: "resolution=merge-duplicates", body: { id: u.data.id, full_name: `QA ${tag}`, nickname: `QA_${tag}`, is_active: true } });
    s.users[tag] = { id: u.data.id, email, password };
  }
  s.groups = {};
  for (const [g, owner, name] of [["A", "adminA", "QA Pago BASIC"], ["B", "adminB", "QA Pago PLUS"], ["H", "adminH", "QA Grupo histórico sin plan"]]) {
    const r = await sb("/rest/v1/groups", { method: "POST", prefer: "return=representation", body: { name: `${name} ${Date.now()}`, owner_id: s.users[owner].id } });
    if (!r.ok) throw new Error(`group ${g}: ${JSON.stringify(r.data)}`);
    s.groups[g] = r.data[0].id;
  }
  const members = Object.entries(ROLES).map(([tag, [g, role]]) => ({ group_id: s.groups[g], profile_id: s.users[tag].id, role, is_active: true }));
  const m = await sb("/rest/v1/group_members", { method: "POST", body: members });
  if (!m.ok) throw new Error(`members: ${JSON.stringify(m.data)}`);
  save(s);
  console.log(JSON.stringify({ groups: s.groups, users: Object.fromEntries(Object.entries(s.users).map(([k, v]) => [k, v.id])) }, null, 2));
}

async function checkout(group = "A", planTier = "basic", method = "card", period = "1") {
  const s = load();
  const admin = { A: "adminA", B: "adminB", H: "adminH" }[group] || "adminH";
  const r = await preview("/api/subscriptions/checkout", await login(s.users[admin]), { groupId: s.groups[group], planTier, method, periodMonths: Number(period), amountCents: 1 });
  console.log(JSON.stringify({ status: r.status, ...r.data }, null, 2));
}

async function negatives() {
  const s = load();
  const out = [];
  const t = async (label, expect, fn) => { const r = await fn(); out.push({ label, expect, got: r.status, pass: r.status === expect, error: r.data?.error }); };
  await t("player of A cannot buy", 403, async () => preview("/api/subscriptions/checkout", await login(s.users.playerA), { groupId: s.groups.A, planTier: "basic" }));
  await t("admin of B cannot buy for A", 403, async () => preview("/api/subscriptions/checkout", await login(s.users.adminB), { groupId: s.groups.A, planTier: "basic" }));
  await t("no session", 401, async () => preview("/api/subscriptions/checkout", null, { groupId: s.groups.A, planTier: "basic" }));
  await t("bank transfer refused in Sandbox", 409, async () => preview("/api/subscriptions/checkout", await login(s.users.adminH), { groupId: s.groups.H, planTier: "basic", method: "bank_transfer" }));
  await t("player cannot cancel", 403, async () => preview("/api/subscriptions/cancel", await login(s.users.playerA), { groupId: s.groups.A }));
  await t("admin of B cannot cancel A", 403, async () => preview("/api/subscriptions/cancel", await login(s.users.adminB), { groupId: s.groups.A }));
  // Direct client writes must be impossible (RLS / grants)
  const jwt = await login(s.users.adminH);
  await t("admin cannot self-activate via REST", 403, async () => {
    const r = await sb("/rest/v1/group_subscriptions", { method: "POST", key: keys.anon, bearer: jwt, body: { group_id: s.groups.H, plan_tier: "plus", valid_until: "2099-01-01", environment: "test" } });
    return { status: r.status === 401 ? 403 : r.status, data: r.data };
  });
  await t("admin cannot call apply_verified_payment", 403, async () => {
    const r = await sb("/rest/v1/rpc/apply_verified_payment", { method: "POST", key: keys.anon, bearer: jwt, body: { p_checkout_id: "00000000-0000-4000-8000-000000000000", p_provider_payment_id: "x", p_provider_subscription_id: null, p_amount_cents: 1000, p_currency: "GTQ", p_period_end: null, p_event_id: "x" } });
    return { status: [401, 404].includes(r.status) ? 403 : r.status, data: r.data };
  });
  console.table(out);
}

async function status() {
  const s = load();
  const ids = Object.values(s.groups).join(",");
  const q = (t, sel, extra = "") => sb(`/rest/v1/${t}?select=${sel}&group_id=in.(${ids})${extra}`).then((r) => r.data);
  const label = Object.fromEntries(Object.entries(s.groups).map(([k, v]) => [v, k]));
  const tag = (rows) => (rows || []).map((r) => ({ group: label[r.group_id], ...r, group_id: undefined }));
  console.log("== group_subscriptions"); console.table(tag(await q("group_subscriptions", "group_id,plan_tier,period_months,amount_cents,status,valid_until,provider_subscription_id,cancel_at_period_end,scheduled_period_months,current_period_end")));
  console.log("== subscription_payments"); console.table(tag(await q("subscription_payments", "group_id,period_months,amount_cents,provider_fee_cents,is_renewal,provider_payment_id,validity_period_start,validity_period_end")));
  console.log("== subscription_checkouts"); console.table(tag(await q("subscription_checkouts", "group_id,plan_tier,method,amount_cents,status,provider_checkout_id,provider_subscription_id,paid_at", "&order=created_at")));
  const ev = await sb(`/rest/v1/payment_webhook_events?select=svix_id,event_type,outcome,error,received_at,processed_at&environment=eq.test&order=received_at.desc&limit=25`);
  console.log("== payment_webhook_events (test)"); console.table(ev.data);
  // Effective plan as seen by members (players included) and cross-group visibility
  const view = {};
  for (const tagU of ["adminA", "playerA", "adminB", "adminH"]) {
    const jwt = await login(s.users[tagU]);
    view[tagU] = {};
    for (const g of ["A", "B", "H"]) {
      const r = await sb("/rest/v1/rpc/group_plan", { method: "POST", key: keys.anon, bearer: jwt, body: { p_group_id: s.groups[g] } });
      view[tagU][g] = r.data ? `${r.data.plan_tier}${r.data.ad_free ? "+adfree" : ""}/${r.data.status}` : "—";
    }
  }
  console.log("== group_plan (rows = viewer, cols = group)"); console.table(view);
  // Free player access: player of A reads its group, members and can write own attendance-free data
  const pj = await login(s.users.playerA);
  const g = await sb(`/rest/v1/groups?select=id,name&id=eq.${s.groups.A}`, { key: keys.anon, bearer: pj });
  const gm = await sb(`/rest/v1/group_members?select=profile_id,role&group_id=eq.${s.groups.A}`, { key: keys.anon, bearer: pj });
  const pay = await sb(`/rest/v1/subscription_payments?select=id&group_id=eq.${s.groups.A}`, { key: keys.anon, bearer: pj });
  console.log("== player A access", { group_visible: g.data?.length === 1, members_visible: gm.data?.length, payments_visible_to_player: pay.data?.length ?? pay.status });
}

async function cancel(group = "A") {
  const s = load();
  const admin = { A: "adminA", B: "adminB", H: "adminH" }[group];
  const r = await preview("/api/subscriptions/cancel", await login(s.users[admin]), { groupId: s.groups[group] });
  console.log(JSON.stringify({ status: r.status, ...r.data }));
}

const rc = (args, data) => {
  const argv = [...args.split(" "), "--sandbox", "--compact", ...(data ? ["--data", JSON.stringify(data)] : [])];
  const out = require("node:child_process").execFileSync("recurrente", argv, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const d = JSON.parse(out);
  if (!d.ok) throw new Error(`recurrente ${args}: ${JSON.stringify(d.error)}`);
  return d.data;
};

const PRICE = { 1: 1000, 3: 3000, 6: 5500, 12: 10000 };
const LABEL = { 1: "Mensual", 3: "Trimestral", 6: "Semestral", 12: "Anual" };

/**
 * Sandbox-only: the same server-side row + metadata the checkout endpoint
 * writes, plus a Test Clock customer frozen at `frozenAt` (end-of-month /
 * leap-year dates). Recurrente requires a customer for Test Clocks and our
 * endpoint does not take one, so the checkout is created here.
 */
async function renewalSetup(period = "1", frozenAt = new Date().toISOString()) {
  const s = load();
  const months = Number(period);
  if (!PRICE[months]) throw new Error("period must be 1|3|6|12");
  if (rc("test credentials").environment !== "sandbox") throw new Error("not sandbox");
  const key = `P${months}`;
  const g = await sb("/rest/v1/groups", { method: "POST", prefer: "return=representation", body: { name: `QA ${LABEL[months]} ${Date.now()}`, owner_id: s.users.adminH.id } });
  s.groups[key] = g.data[0].id;
  await sb("/rest/v1/group_members", { method: "POST", body: { group_id: s.groups[key], profile_id: s.users.adminH.id, role: "admin", is_active: true } });
  const clock = rc("test-clocks create", { name: `f5-${key}-${Date.now()}`, frozen_at: frozenAt });
  const customer = rc("customers create", { email: `rc-qa-${key.toLowerCase()}-${Date.now()}@f5staging.test`, full_name: `QA ${LABEL[months]}`, test_clock_id: clock.id });
  const row = (await sb("/rest/v1/subscription_checkouts", { method: "POST", prefer: "return=representation", body: { group_id: s.groups[key], plan_tier: "basic", method: "card_recurring", amount_cents: PRICE[months], currency: "GTQ", period_months: months, environment: "test", created_by: s.users.adminH.id, status: "pending" } })).data[0];
  const metadata = { f5_checkout_id: row.id, group_id: s.groups[key], plan_tier: "basic", period_months: String(months), environment: "test" };
  const ch = rc("checkouts create", {
    items: [{ name: `F5 Manager BASIC ${LABEL[months]} — QA`, amount_in_cents: PRICE[months], currency: "GTQ", quantity: 1, charge_type: "recurring", billing_interval: "month", billing_interval_count: months, payment_method_types: ["card"], metadata }],
    customer_id: customer.id, metadata,
    success_url: `${PREVIEW}/?billing=return&f5c=${row.id}`, cancel_url: `${PREVIEW}/?billing=cancelled&f5c=${row.id}`,
  });
  await sb(`/rest/v1/subscription_checkouts?id=eq.${row.id}`, { method: "PATCH", body: { provider_checkout_id: ch.id } });
  s.renewals = { ...(s.renewals || {}), [key]: { clock: clock.id, customer: customer.id, checkout: ch.id, frozen_at: clock.frozen_at, months } };
  save(s);
  console.log(JSON.stringify({ key, group: s.groups[key], testClock: clock.id, frozenAt: clock.frozen_at, amount: PRICE[months], checkoutUrl: ch.checkout_url }));
}

async function renewalAdvance(key = "P1") {
  const s = load();
  const r = s.renewals[key];
  const ch = rc(`checkouts get --id ${r.checkout}`);
  const subId = ch.payment?.paymentable?.id;
  const sub = rc(`subscriptions get --id ${subId}`);
  const target = new Date(new Date(sub.current_period_end).getTime() + 2 * 86400e3).toISOString();
  rc(`test-clocks advance --id ${r.clock}`, { frozen_at: target });
  for (let i = 0; i < 60; i++) {
    const c = rc(`test-clocks get --id ${r.clock}`);
    if (c.status === "ready") break;
    await new Promise((res) => setTimeout(res, 3000));
  }
  const after = rc(`subscriptions get --id ${subId}`);
  console.log(JSON.stringify({ key, subscription: subId, start: sub.current_period_start, firstEnd: sub.current_period_end, secondEnd: after.current_period_end, status: after.status }));
}

async function cleanup() {
  const s = load();
  for (const id of Object.values(s.groups || {})) await sb(`/rest/v1/groups?id=eq.${id}`, { method: "DELETE" });
  for (const u of Object.values(s.users || {})) await sb(`/auth/v1/admin/users/${u.id}`, { method: "DELETE" });
  fs.rmSync(STATE, { force: true });
  console.log("cleanup done");
}

const [cmd, ...args] = process.argv.slice(2);
({ setup, checkout, negatives, status, cancel, cleanup, "renewal-setup": renewalSetup, "renewal-advance": renewalAdvance })[cmd]?.(...args).catch((e) => { console.error(e.message); process.exit(1); })
  ?? console.log("commands: setup | checkout <A|B|H> <basic|plus> [card|bank_transfer] | negatives | status | cancel <A|B> | cleanup");
