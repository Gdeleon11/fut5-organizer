# F5 Manager — Revenue V1 LIVE rollout (BASIC Q10)

## Previous Production (rollback target)

| | |
|---|---|
| Deployment | `dpl_EHdDwHUKfTu23iCS2gZgzD7h4Qaz` (`fut5-organizer-iysp6j9jk-guillermo-de-leons-projects.vercel.app`) |
| Code | `e4c9b09` (Commercial Launch V1), branch `feat/f5-revenue-v1`, CLI deploy |
| Aliases | `f5manager.lat`, `fut5-organizer.vercel.app` |
| Database backup | `/Users/Macbook/Projects/fut5-organizer-backups/prod-20261130-pre-revenue/` — catalog (columns, constraints, policies, functions, indexes, grants, triggers, migrations) + data of all 44 `public` tables (2,603 rows, counts verified). Supabase has no physical backups/PITR on this project. |

## Database (Production `iijrkeshjpjmxdsclnmo`)

Applied 2026-11-30, in order, all additive:

1. `20261128000000_founder_leads` — Commercial Launch V1 (founder_leads, analytics_events, commercial_operators, public_api_rate_limits)
2. `20261129000001_subscriptions_v1`
3. `20261130000000_recurrente_payments`

Historical migrations were not re-run. Existing counts unchanged (7 groups, 76 members, 91 matches, 72 profiles, 788 attendances, 674 stats rows, 42 fines).

## Recurrente LIVE

- Business account only (the earlier personal account `ac_kc8x2iqr` is refused by the script).
- Dedicated key for F5 with **money movement disabled** (Configuración → Desarrolladores).
- `EXPECTED_ACCOUNT=ac_… PROFILE=f5-live scripts/recurrente/setup-live-production.sh`
  registers `https://f5manager.lat/api/subscriptions/webhook` and stores the three
  `RECURRENTE_*` variables in Vercel Production.
- `PLUS_LIVE_ENABLED = false` (api/_lib/recurrente.js): PLUS checkouts return 403 in LIVE.
- Bank transfer is enabled in code but has never been verified (Sandbox blocks it).

## Pilot gate (until the first real charge is verified)

- `BILLING_PILOT_GROUP_IDS` (server, enforced in `POST /api/subscriptions/checkout`) and
  `VITE_BILLING_PILOT_GROUP_IDS` (UI tab) = `00e93596-77dd-49fc-9282-5f1c1d052cfe` (Grupo Prueba).
- LIVE with the variable unset = nobody can buy (fail-closed). `*` opens billing to every admin.
- Opening commercially = set both to `*` and redeploy.

## Courtesy (prepared, NOT applied)

`supabase/ops/courtesy_30d_historical_groups.sql` — 30 days BASIC for the 7 historical groups,
idempotent, skips groups with a LIVE row, no fake payments. Rollback line included.

## Supabase Auth URLs (owner checks in Dashboard → Authentication → URL Configuration)

- Site URL: `https://f5manager.lat`
- Redirect URLs: `https://f5manager.lat/login` (password recovery) and `https://f5manager.lat/**`
  (Google/sign-up return to the current page: `/proof/…`, `/guest/…`, `/reserve/…`, `?group=`).
  No `localhost`, `*.vercel.app` or other-domain entries in Production.

## Deploy

`scripts/release/deploy-production.sh <sha>` — clean worktree of a pushed commit, tests, preflight of
the five Production variables, `vercel deploy --prod`.

## Current Production

| | |
|---|---|
| Deployment | `dpl_53ZHDJZX33P1HuGoK5BkjvVWgzNk` (`fut5-organizer-j4bef6oc7`) from commit `0f83737` |
| Previous revenue deploy | `dpl_ELh27VqdThnzyPUhAour9Qb3EGap` from `2f40376` (first LIVE charge) |
| First LIVE charge | `in_hevkxrkz` (legacy `pa_k6bcyao5`), Q10.00 GTQ, fee Q2.45, Grupo Prueba, BASIC until 2026-12-29, renewal cancelled by owner |

## Rollback

1. Frontend/API: `vercel rollback dpl_EHdDwHUKfTu23iCS2gZgzD7h4Qaz` (or `vercel promote` the same deployment).
2. Recurrente: delete the LIVE webhook endpoint (`recurrente webhook-endpoints delete --profile f5-live --id ep_…`) and cancel any LIVE subscription created.
3. Vercel: `vercel env rm RECURRENTE_SECRET_KEY production`, same for `RECURRENTE_WEBHOOK_SECRET`, `RECURRENTE_ENV`.
4. Database (only if required; export `subscription_payments` first): `supabase/rollback/20261130_revenue_rollback.sql`. Commercial Launch V1 tables stay.

## Operating notes

- A plan never blocks a group: groups without a plan keep every feature; players never pay.
- `payment_webhook_events.payload` keeps the raw event (includes payer email/phone). Define a retention period.
- `expire_group_subscriptions()` is housekeeping only; the effective plan is computed by date in `group_plan`.

## Revenue V1.1 — opening (requires owner approval; nothing below has run in Production)

Validated on Preview + Staging (Sandbox): 4 BASIC periods paid, activated, renewed with Test Clocks
at end-of-month / leap dates, cancelled, scheduled change, manipulated prices rejected.

Order:

1. Refresh the Production backup (same procedure as `prod-20261130-pre-revenue`).
2. Apply `supabase/migrations/20261201000000_revenue_multiperiod.sql` (additive; the running
   deployment keeps working: `apply_verified_payment` accepts the old 7-argument call).
   Record it in `supabase_migrations.schema_migrations`.
3. Backfill the real fee of the first LIVE charge:
   `UPDATE subscription_payments SET provider_fee_cents = 245 WHERE provider_payment_id = 'in_hevkxrkz' AND provider_fee_cents IS NULL;`
4. `scripts/release/deploy-production.sh <validated sha>` (pilot gate still = Grupo Prueba).
5. Smoke: home 200, forged webhook 401, checkout without session 401, landing period selector.
6. Apply `supabase/ops/courtesy_30d_historical_groups.sql` (marks the 6 historical groups without
   a LIVE row; skips Grupo Prueba's paid subscription).
7. Open BASIC: set `BILLING_PILOT_GROUP_IDS` and `VITE_BILLING_PILOT_GROUP_IDS` to `*` in Vercel
   Production and redeploy the same sha. `PLUS_LIVE_ENABLED` stays `false`.
8. Owner checks password recovery on f5manager.lat (request link → `/login` → new password).

Rollback V1.1: `vercel rollback` to the previous Production deployment; pilot gate back to the
Grupo Prueba id; courtesy rollback line in the ops script. Migration columns/views are additive
and can stay.

## Promo code F5-AMIGO30 — released 2026-11-30

Production: `dpl_DB9kv5RVy5VEsYPd86b711RJQUYz` from `5112190` (previous: `dpl_GPPUj5gRL5WZA9prjV8oHjUaUFEv`
from `e491509`). Both migrations applied and recorded; F5-AMIGO30 created unused (0/1). Smoke OK: home 200,
forged webhook 401, checkout without session 401, anon validate `valid: true`, anon list codes 401.
Same day: 5 abandoned groups deleted (13 rows, see `TAREA1_LIMPIEZA_GRUPOS.md`); Grupo Prueba left untouched.

Validated on Staging + Preview: atomic redemption (row lock), admin-only, new groups only (never
replaces or overwrites a paid row), BASIC courtesy 30 days (`provider='courtesy'`, $0, no
`provider_subscription_id`), no payment/ledger rows, paid MRR unchanged, conversion to 1/3/6/12 months.
Evidence: `supabase/tests/promo_codes.test.sql`, `frontend/scripts/qa-staging/promo-codes-suite.cjs`,
`frontend/scripts/qa-staging/promo-browser-flow.cjs`.

Order (single release):

1. Apply `supabase/migrations/20261130000001_promo_codes.sql`, then
   `supabase/migrations/20261201000001_promo_code_f5_amigo30.sql` (creates F5-AMIGO30: unused, 1 redemption,
   expires 2027-12-31). Record both in `supabase_migrations.schema_migrations`.
   Re-running never resets a used code (`ON CONFLICT DO NOTHING`).
2. `scripts/release/deploy-production.sh <validated sha>`.
3. Smoke without consuming the code: `rpc/validate_promo_code` as anon with `F5-AMIGO30` → `valid: true`;
   `select used_count from promo_codes where code='F5-AMIGO30'` → 0.
4. A promo group converts to paid only if `BILLING_PILOT_GROUP_IDS` allows it (`*` once BASIC is open).

Rollback: `vercel rollback` to the previous deployment; `UPDATE promo_codes SET is_active = false WHERE code = 'F5-AMIGO30';`.
Courtesy rows from codes are kept (no money involved).
