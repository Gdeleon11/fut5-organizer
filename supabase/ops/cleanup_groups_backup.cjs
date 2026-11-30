#!/usr/bin/env node
/**
 * READ-ONLY backup + exact impact counts for the group cleanup (TAREA1_LIMPIEZA_GRUPOS.md).
 * Only GET requests. Writes every affected row (rows that a DELETE of the 5 groups would
 * remove by cascade, and rows whose FK would be SET NULL) plus the full data of the 2 kept
 * groups to OUT_DIR, with per-file sha256 and a manifest.
 *
 *   PROJECT_REF=iijrkeshjpjmxdsclnmo OUT_DIR=../fut5-organizer-backups/prod-YYYYMMDD-pre-cleanup node supabase/ops/cleanup_groups_backup.cjs
 */
const { execSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const REF = process.env.PROJECT_REF;
const OUT = process.env.OUT_DIR;
if (!REF || !OUT) throw new Error("PROJECT_REF and OUT_DIR required");
const DELETE = {
  "535067ee-ab1b-424c-8231-6d40dfba4b8e": "Tinco",
  "c1e23d1d-4346-4b89-acdc-f43018bfa2a2": "Chamusca tinco",
  "708fafdd-1a27-4e79-b14c-2b231e3a3384": "Chamusca Tinco (708f)",
  "a099e8b6-a470-4e9a-b0cf-76884b40dd74": "Chamusca Tinco (a099)",
  "5e3ee36e-7ed7-4967-9ed1-f1c3b2ebcaf3": "Chamusca domingo",
};
const ARCHIVE = { "00e93596-77dd-49fc-9282-5f1c1d052cfe": "Grupo Prueba" };
const KEEP = { "ff77c66a-24d8-48a1-82f4-d1474867345e": "Mi chamusca" };

const k = JSON.parse(execSync(`supabase projects api-keys --project-ref ${REF} -o json`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const KEY = k.find((x) => x.name === "service_role").api_key;
const BASE = `https://${REF}.supabase.co/rest/v1`;
async function get(table, query) {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const res = await fetch(`${BASE}/${table}?${query}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${off}-${off + 999}` } });
    if (!res.ok) throw new Error(`${table}?${query.slice(0, 120)} (${query.length}): ${res.status} ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const inList = (ids) => `in.(${[...new Set(ids)].join(",")})`;
// get(table, "col=in.(…)" + optional "&rest") with the id list split in chunks of 100
async function getIn(table, col, list, rest = "") {
  const uniq = [...new Set(list)];
  const out = [];
  for (let i = 0; i < uniq.length; i += 100) out.push(...(await get(table, `${col}=${inList(uniq.slice(i, i + 100))}${rest}`)));
  return out;
}
const ids = (rows) => rows.map((r) => r.id);

async function impact(groupIds) {
  const g = inList(groupIds);
  const del = {}; // rows removed by cascade
  const nul = {}; // rows kept but with an FK set to NULL
  const direct = ["collection_payments", "collections", "court_reservations", "fines", "group_expenses", "group_members",
    "group_subscriptions", "group_tags", "guest_players", "match_corrections", "match_event_history", "match_events",
    "match_fee_payments", "match_fees", "match_mvp_votes", "match_player_stats", "match_postmatch", "match_validators",
    "matches", "player_ratings", "player_skills", "player_votes", "radar_group_bans", "radar_group_settings",
    "radar_listings", "radar_requests", "recurring_matches", "settings", "subscription_checkouts", "subscription_payments",
    "tournaments", "venues"];
  del.groups = await get("groups", `id=${g}`);
  for (const t of direct) del[t] = await get(t, `group_id=${g}`);
  const add = (t, rows) => { const seen = new Set(ids(del[t] || [])); del[t] = [...(del[t] || []), ...rows.filter((r) => !seen.has(r.id))]; };
  const m = ids(del.matches);
  if (m.length) {
    const mi = m;
    for (const t of ["attendances", "guest_players", "match_corrections", "match_event_history", "match_events", "match_fees",
      "match_mvp_votes", "match_player_stats", "match_postmatch", "match_stats", "match_validators", "radar_listings",
      "radar_match_access", "radar_requests", "teams"]) add(t, await getIn(t, "match_id", mi));
    nul["app_notifications.match_id"] = await getIn("app_notifications", "match_id", mi);
    nul["court_reservations.match_id"] = (await getIn("court_reservations", "match_id", mi)).filter((r) => !groupIds.includes(r.group_id));
    nul["fines.match_id"] = (await getIn("fines", "match_id", mi)).filter((r) => !groupIds.includes(r.group_id));
    nul["tournament_matches.match_id"] = await getIn("tournament_matches", "match_id", mi);
  }
  if (del.attendances?.length) nul["radar_requests.attendance_id"] = await getIn("radar_requests", "attendance_id", ids(del.attendances));
  if (del.guest_players?.length) {
    const gi = (ids(del.guest_players));
    add("match_player_stats", await getIn("match_player_stats", "guest_player_id", gi));
    add("team_members", await getIn("team_members", "guest_player_id", gi));
  }
  if (del.teams?.length) add("team_members", await getIn("team_members", "team_id", ids(del.teams)));
  if (del.collections?.length) add("collection_payments", await getIn("collection_payments", "collection_id", ids(del.collections)));
  if (del.match_events?.length) add("match_corrections", await getIn("match_corrections", "event_id", ids(del.match_events)));
  if (del.match_fees?.length) add("match_fee_payments", await getIn("match_fee_payments", "match_fee_id", ids(del.match_fees)));
  if (del.radar_listings?.length) {
    const li = (ids(del.radar_listings));
    add("radar_requests", await getIn("radar_requests", "listing_id", li));
    nul["app_notifications.listing_id"] = await getIn("app_notifications", "listing_id", li);
  }
  if (del.radar_requests?.length) {
    const ri = (ids(del.radar_requests));
    add("radar_match_access", await getIn("radar_match_access", "request_id", ri));
    nul["app_notifications.request_id"] = await getIn("app_notifications", "request_id", ri);
  }
  if (del.tournaments?.length) {
    const ti = (ids(del.tournaments));
    for (const t of ["tournament_matches", "tournament_standings", "tournament_teams"]) add(t, await getIn(t, "tournament_id", ti));
    if (del.tournament_teams.length) add("tournament_team_members", await getIn("tournament_team_members", "tournament_team_id", ids(del.tournament_teams)));
  }
  return { del, nul };
}

const lastActivity = (rows) => rows.reduce((a, r) => {
  const t = r.updated_at || r.created_at || r.recorded_at || null;
  return t && (!a || t > a) ? t : a;
}, null);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const manifest = { project: REF, taken_at: new Date().toISOString(), mode: "read-only REST GET", files: {}, counts: {} };
  const write = (name, data) => {
    const body = JSON.stringify(data, null, 1);
    fs.writeFileSync(path.join(OUT, name), body, { mode: 0o600 });
    manifest.files[name] = { rows: Array.isArray(data) ? data.length : null, sha256: crypto.createHash("sha256").update(body).digest("hex") };
  };

  const toDelete = await impact(Object.keys(DELETE));
  for (const [t, rows] of Object.entries(toDelete.del)) if (rows.length) write(`delete__${t}.json`, rows);
  for (const [t, rows] of Object.entries(toDelete.nul)) if (rows.length) write(`setnull__${t}.json`, rows);
  manifest.counts.delete_cascade = Object.fromEntries(Object.entries(toDelete.del).map(([t, r]) => [t, r.length]).filter(([, n]) => n));
  manifest.counts.delete_set_null = Object.fromEntries(Object.entries(toDelete.nul).map(([t, r]) => [t, r.length]).filter(([, n]) => n));
  manifest.counts.delete_total = Object.values(manifest.counts.delete_cascade).reduce((a, b) => a + b, 0);

  // Per group: owner, members, activity, money
  manifest.groups = {};
  for (const [id, label] of Object.entries({ ...DELETE, ...ARCHIVE, ...KEEP })) {
    const { del } = await impact([id]);
    const grp = del.groups[0];
    const all = Object.values(del).flat();
    manifest.groups[id] = {
      label, action: id in DELETE ? "delete" : id in ARCHIVE ? "archive" : "keep",
      name: grp?.name, owner_id: grp?.owner_id, created_at: grp?.created_at,
      members: del.group_members.length, active_members: del.group_members.filter((m) => m.is_active).length,
      matches: del.matches.length,
      last_activity: lastActivity(all),
      rows_total: all.length,
      subscription_payments: del.subscription_payments.length,
      subscription_checkouts: del.subscription_checkouts.length,
      group_subscriptions: del.group_subscriptions.map((x) => `${x.provider}/${x.status}/${x.valid_until}`),
      fines: del.fines.length, group_expenses: del.group_expenses.length, collections: del.collections.length,
    };
    if (!(id in DELETE)) for (const [t, rows] of Object.entries(del)) if (rows.length) write(`keep_${label.replace(/\W+/g, "_")}__${t}.json`, rows);
  }

  // Shared players: profiles of the 5 groups that also belong to other groups (profiles are never deleted)
  const delMembers = toDelete.del.group_members;
  const profs = [...new Set(delMembers.map((m) => m.profile_id))];
  const other = profs.length ? await getIn("group_members", "profile_id", profs, `&group_id=not.${inList(Object.keys(DELETE))}&select=profile_id,group_id,is_active`) : [];
  const shared = [...new Set(other.map((m) => m.profile_id))];
  manifest.shared_players = {
    profiles_in_deleted_groups: profs.length,
    also_in_other_groups: shared.length,
    their_rows_removed: {
      match_player_stats: toDelete.del.match_player_stats.filter((r) => shared.includes(r.player_id)).length,
      attendances: (toDelete.del.attendances || []).filter((r) => shared.includes(r.profile_id)).length,
      player_ratings: toDelete.del.player_ratings.filter((r) => shared.includes(r.profile_id)).length,
      fines: toDelete.del.fines.filter((r) => shared.includes(r.profile_id)).length,
    },
  };
  const owners = [...new Set(Object.values(manifest.groups).map((g) => g.owner_id).filter(Boolean))];
  manifest.owners = owners.length ? (await getIn("profiles", "id", owners, "&select=id,full_name,nickname")).map((p) => ({ id: p.id, name: p.full_name || p.nickname })) : [];

  fs.writeFileSync(path.join(OUT, "MANIFEST.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ counts: manifest.counts, groups: manifest.groups, shared_players: manifest.shared_players, owners: manifest.owners.map((o) => o.id), files: Object.keys(manifest.files).length }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
