-- SQL assertions for 20261130000000_recurrente_payments.sql
-- Run through supabase/tests/run-revenue-sql-tests.sh (local throwaway DB).
\set QUIET on

INSERT INTO public.groups (id, name) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Grupo A'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Grupo B'),
  ('cccccccc-0000-4000-8000-000000000003', 'Grupo histórico');
INSERT INTO auth.users (id) VALUES
  ('11111111-0000-4000-8000-000000000001'), ('22222222-0000-4000-8000-000000000002');
INSERT INTO public.group_members (group_id, profile_id, role) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'admin'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'player');

INSERT INTO public.subscription_checkouts (id, group_id, plan_tier, method, amount_cents, environment, provider_checkout_id) VALUES
  ('c0000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-000000000001', 'basic', 'card_recurring', 1000, 'test', 'ch_basic'),
  ('c0000000-0000-4000-8000-00000000000b', 'bbbbbbbb-0000-4000-8000-000000000002', 'plus',  'card_recurring', 5000, 'test', 'ch_plus'),
  ('c0000000-0000-4000-8000-00000000000c', 'cccccccc-0000-4000-8000-000000000003', 'basic', 'bank_transfer', 1000, 'test', 'ch_bank');

-- 1. BASIC Q10 first payment activates the group until the provider period end
DO $$
DECLARE r jsonb; s record;
BEGIN
  r := public.apply_verified_payment('c0000000-0000-4000-8000-00000000000a', 'in_1', 'su_A', 1000, 'GTQ',
         now() + interval '30 days', 'msg_1');
  ASSERT (r->>'duplicate')::boolean = false, 'first payment must apply';
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  ASSERT s.status = 'active' AND s.plan_tier = 'basic' AND s.environment = 'test', 'basic active';
  ASSERT s.valid_until = ((now() + interval '30 days') AT TIME ZONE 'America/Guatemala')::date, 'valid_until = period end';
  ASSERT s.provider_subscription_id = 'su_A', 'subscription linked';
  ASSERT (SELECT status FROM public.subscription_checkouts WHERE id = 'c0000000-0000-4000-8000-00000000000a') = 'paid';
  RAISE NOTICE 'ok 1 basic activation';
END $$;

-- 2. Duplicate delivery of the same provider payment is a no-op
DO $$
DECLARE r jsonb;
BEGIN
  r := public.apply_verified_payment('c0000000-0000-4000-8000-00000000000a', 'in_1', 'su_A', 1000, 'GTQ',
         now() + interval '30 days', 'msg_1_retry');
  ASSERT (r->>'duplicate')::boolean = true, 'duplicate flagged';
  ASSERT (SELECT count(*) FROM public.subscription_payments WHERE group_id = 'aaaaaaaa-0000-4000-8000-000000000001') = 1;
  RAISE NOTICE 'ok 2 duplicate';
END $$;

-- 3. Amount that does not match the server-side checkout is rejected
DO $$
BEGIN
  BEGIN
    PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000a', 'in_forged', 'su_A', 100, 'GTQ', NULL, 'm');
    ASSERT false, 'amount mismatch must raise';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'amount_mismatch', SQLERRM;
  END;
  ASSERT NOT EXISTS (SELECT 1 FROM public.subscription_payments WHERE provider_payment_id = 'in_forged');
  RAISE NOTICE 'ok 3 amount mismatch';
END $$;

-- 4. Renewal extends to the new period end
DO $$
DECLARE s record;
BEGIN
  PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000a', 'in_2', 'su_A', 1000, 'GTQ',
          now() + interval '61 days', 'msg_2');
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  ASSERT s.valid_until = ((now() + interval '61 days') AT TIME ZONE 'America/Guatemala')::date, 'renewed';
  ASSERT (SELECT count(*) FROM public.subscription_payments WHERE group_id = s.group_id) = 2;
  RAISE NOTICE 'ok 4 renewal';
END $$;

-- 5. PLUS Q50 on group B; ad-free only for B; cross-group isolation
DO $$
DECLARE p jsonb;
BEGIN
  PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000b', 'in_plus', 'su_B', 5000, 'GTQ',
          now() + interval '30 days', 'msg_p');
  PERFORM set_config('request.jwt.claim.sub', '22222222-0000-4000-8000-000000000002', true);
  p := public.group_plan('bbbbbbbb-0000-4000-8000-000000000002');
  ASSERT p->>'plan_tier' = 'plus' AND (p->>'ad_free')::boolean, 'B member sees plus/ad_free';
  ASSERT public.group_plan('aaaaaaaa-0000-4000-8000-000000000001') IS NULL, 'non-member of A sees nothing';
  PERFORM set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
  p := public.group_plan('aaaaaaaa-0000-4000-8000-000000000001');
  ASSERT p->>'plan_tier' = 'basic' AND NOT (p->>'ad_free')::boolean, 'A is basic, not ad-free';
  ASSERT public.group_plan('bbbbbbbb-0000-4000-8000-000000000002') IS NULL, 'A admin cannot read B';
  RAISE NOTICE 'ok 5 plus + isolation';
END $$;

-- 6. Cancellation keeps paid time; a stale/foreign subscription id cannot touch it
DO $$
DECLARE r jsonb; s record;
BEGIN
  r := public.sync_subscription_status('c0000000-0000-4000-8000-00000000000a', 'su_OTHER', 'canceled', true, NULL);
  ASSERT (r->>'updated')::int = 0, 'foreign subscription ignored';
  r := public.sync_subscription_status('c0000000-0000-4000-8000-00000000000a', 'su_A', 'canceled', true, NULL);
  ASSERT (r->>'updated')::int = 1;
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  ASSERT s.status = 'canceled' AND s.valid_until > current_date, 'canceled but paid through period';
  PERFORM set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', true);
  ASSERT public.group_plan(s.group_id)->>'plan_tier' = 'basic', 'still effective until valid_until';
  RAISE NOTICE 'ok 6 cancel';
END $$;

-- 7. Past due → effective until valid_until; expiry after it
DO $$
BEGIN
  PERFORM public.sync_subscription_status('c0000000-0000-4000-8000-00000000000b', 'su_B', 'past_due', false, NULL);
  UPDATE public.group_subscriptions SET valid_until = current_date - 1 WHERE group_id = 'bbbbbbbb-0000-4000-8000-000000000002';
  PERFORM set_config('request.jwt.claim.sub', '22222222-0000-4000-8000-000000000002', true);
  ASSERT public.group_plan('bbbbbbbb-0000-4000-8000-000000000002') IS NULL, 'expired plan not effective';
  ASSERT public.expire_group_subscriptions() = 1, 'one row expired';
  ASSERT (SELECT status FROM public.group_subscriptions WHERE group_id = 'bbbbbbbb-0000-4000-8000-000000000002') = 'expired';
  RAISE NOTICE 'ok 7 expiry';
END $$;

-- 8. User-initiated bank transfer renewals stack one month each
DO $$
DECLARE s record;
BEGIN
  PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000c', 'in_bt1', NULL, 1000, 'GTQ', NULL, 'b1');
  PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000c', 'in_bt2', NULL, 1000, 'GTQ', NULL, 'b2');
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'cccccccc-0000-4000-8000-000000000003';
  ASSERT s.valid_until = (current_date + interval '2 months')::date, 'two months stacked: ' || s.valid_until;
  ASSERT s.provider_subscription_id IS NULL;
  RAISE NOTICE 'ok 8 bank transfer stacking';
END $$;

-- 9. Clients cannot credit payments or read the webhook log
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000a', 'in_x', NULL, 1000, 'GTQ', NULL, 'x');
    ASSERT false, 'authenticated must not execute apply_verified_payment';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.payment_webhook_events;
    ASSERT false, 'authenticated must not read webhook events';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.group_subscriptions (group_id, plan_tier, valid_until, environment)
    VALUES ('cccccccc-0000-4000-8000-000000000003', 'plus', current_date + 365, 'live');
    ASSERT false, 'authenticated must not self-activate';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'ok 9 privileges';
END $$;
RESET ROLE;

-- 10. Admin of A sees only A's checkouts through RLS
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-0000-4000-8000-000000000001', false) \g /dev/null
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.subscription_checkouts) = 1, 'RLS: only own group checkouts';
  ASSERT (SELECT count(*) FROM public.subscription_payments) = 2, 'RLS: only own group payments';
  RAISE NOTICE 'ok 10 rls';
END $$;
RESET ROLE;

-- 11. Courtesy row (provider='courtesy') then a real payment: never shortens, records payment
DO $$
DECLARE s record;
BEGIN
  INSERT INTO public.groups (id, name) VALUES ('dddddddd-0000-4000-8000-000000000004', 'Cortesía');
  INSERT INTO public.group_subscriptions (group_id, plan_tier, status, valid_from, valid_until, environment, provider)
  VALUES ('dddddddd-0000-4000-8000-000000000004', 'basic', 'active', current_date, current_date + 30, 'test', 'courtesy');
  INSERT INTO public.subscription_checkouts (id, group_id, plan_tier, method, amount_cents, environment, provider_checkout_id)
  VALUES ('c0000000-0000-4000-8000-00000000000d', 'dddddddd-0000-4000-8000-000000000004', 'basic', 'card_recurring', 1000, 'test', 'ch_court');
  PERFORM public.apply_verified_payment('c0000000-0000-4000-8000-00000000000d', 'in_court', 'su_court', 1000, 'GTQ', now() + interval '10 days', 'mc');
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'dddddddd-0000-4000-8000-000000000004';
  ASSERT s.valid_until = current_date + 30, 'courtesy not shortened: ' || s.valid_until;
  ASSERT s.provider = 'recurrente' AND s.provider_subscription_id = 'su_court' AND s.status = 'active';
  ASSERT (SELECT count(*) FROM public.subscription_payments WHERE group_id = s.group_id) = 1;
  RAISE NOTICE 'ok 11 courtesy then paid';
END $$;
