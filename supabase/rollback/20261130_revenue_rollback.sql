-- =============================================================================
-- ROLLBACK — Revenue V1 (20261129000001 + 20261130000000)
--
-- Only if the LIVE rollout must be undone. Additive objects only: no existing
-- group, player, match or statistic is touched. Export subscription_payments
-- first — they are financial records.
--
-- Commercial Launch V1 (20261128000000: founder_leads, analytics_events,
-- commercial_operators, public_api_rate_limits) is NOT dropped here: the
-- landing that is already live depends on it.
-- =============================================================================
BEGIN;
DROP FUNCTION IF EXISTS public.apply_verified_payment(uuid, text, text, integer, text, timestamptz, text);
DROP FUNCTION IF EXISTS public.sync_subscription_status(uuid, text, text, boolean, timestamptz);
DROP FUNCTION IF EXISTS public.expire_group_subscriptions();
DROP FUNCTION IF EXISTS public.group_plan(uuid);
DROP TABLE IF EXISTS public.payment_webhook_events;
DROP TABLE IF EXISTS public.subscription_checkouts;
DROP TABLE IF EXISTS public.subscription_payments;
DROP TABLE IF EXISTS public.group_subscriptions;
DELETE FROM supabase_migrations.schema_migrations WHERE version IN ('20261129000001', '20261130000000');
COMMIT;
