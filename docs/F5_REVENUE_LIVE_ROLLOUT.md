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

## Rollback

1. Frontend/API: `vercel rollback dpl_EHdDwHUKfTu23iCS2gZgzD7h4Qaz` (or `vercel promote` the same deployment).
2. Recurrente: delete the LIVE webhook endpoint (`recurrente webhook-endpoints delete --profile f5-live --id ep_…`) and cancel any LIVE subscription created.
3. Vercel: `vercel env rm RECURRENTE_SECRET_KEY production`, same for `RECURRENTE_WEBHOOK_SECRET`, `RECURRENTE_ENV`.
4. Database (only if required; export `subscription_payments` first): `supabase/rollback/20261130_revenue_rollback.sql`. Commercial Launch V1 tables stay.

## Operating notes

- A plan never blocks a group: groups without a plan keep every feature; players never pay.
- `payment_webhook_events.payload` keeps the raw event (includes payer email/phone). Define a retention period.
- `expire_group_subscriptions()` is housekeeping only; the effective plan is computed by date in `group_plan`.
