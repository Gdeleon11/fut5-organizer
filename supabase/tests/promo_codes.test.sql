-- SQL assertions for promo codes (20261130000001 + 20261201000001).
-- Run through supabase/tests/run-revenue-sql-tests.sh (local throwaway DB),
-- after recurrente_payments.test.sql.
\set QUIET on

INSERT INTO public.groups (id, name) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'Promo nuevo'),
  ('d0000000-0000-4000-8000-000000000002', 'Promo pagado cancelado vigente'),
  ('d0000000-0000-4000-8000-000000000003', 'Promo pagado vencido'),
  ('d0000000-0000-4000-8000-000000000004', 'Promo conv 3'),
  ('d0000000-0000-4000-8000-000000000005', 'Promo conv 6'),
  ('d0000000-0000-4000-8000-000000000006', 'Promo conv 12');
INSERT INTO auth.users (id) VALUES
  ('d1000000-0000-4000-8000-000000000001'), ('d2000000-0000-4000-8000-000000000002');
INSERT INTO public.group_members (group_id, profile_id, role)
SELECT g, 'd1000000-0000-4000-8000-000000000001', 'super_admin'
  FROM unnest(ARRAY['d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002',
                    'd0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004',
                    'd0000000-0000-4000-8000-000000000005','d0000000-0000-4000-8000-000000000006']::uuid[]) g;
INSERT INTO public.group_members (group_id, profile_id, role) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000002', 'player');

INSERT INTO public.promo_codes (code, free_days, max_redemptions, expires_at, is_active) VALUES
  ('QA-OK-1', 30, 1, current_date + 10, true), ('QA-OK-2', 30, 1, current_date + 10, true),
  ('QA-OK-3', 30, 1, current_date + 10, true), ('QA-OK-4', 30, 1, current_date + 10, true),
  ('QA-OK-5', 30, 1, current_date + 10, true),
  ('QA-EXPIRED', 30, 1, current_date - 1, true), ('QA-OFF', 30, 1, current_date + 10, false);

-- Grants: anon may only validate; nobody but authenticated may redeem; no direct reads.
DO $$ BEGIN
  ASSERT has_function_privilege('anon', 'public.validate_promo_code(text)', 'EXECUTE'), 'anon validates';
  ASSERT NOT has_function_privilege('anon', 'public.redeem_promo_code(text, uuid)', 'EXECUTE'), 'anon cannot redeem';
  ASSERT has_function_privilege('authenticated', 'public.redeem_promo_code(text, uuid)', 'EXECUTE'), 'auth redeems';
  ASSERT NOT has_table_privilege('anon', 'public.promo_codes', 'SELECT'), 'anon cannot read table';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'promo_codes' AND cmd = 'SELECT'), 'no public select policy';
END $$;

-- validate: valid / unknown / expired / inactive / production code seeded unused
DO $$ BEGIN
  ASSERT (public.validate_promo_code(' f5-amigo30 ')->>'valid')::boolean, 'F5-AMIGO30 valid';
  ASSERT public.validate_promo_code('NOPE')->>'reason' = 'not_found', 'unknown';
  ASSERT public.validate_promo_code('QA-EXPIRED')->>'reason' = 'expired', 'expired';
  ASSERT public.validate_promo_code('QA-OFF')->>'reason' = 'not_found', 'inactive';
  ASSERT (SELECT used_count = 0 AND max_redemptions = 1 AND free_days = 30 AND plan_tier = 'basic'
            FROM public.promo_codes WHERE code = 'F5-AMIGO30'), 'F5-AMIGO30 config';
END $$;

-- Authorization
DO $$
DECLARE ok boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN PERFORM public.redeem_promo_code('QA-OK-1', 'd0000000-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'not_authenticated'; END;
  ASSERT ok, 'no session refused';
  PERFORM set_config('request.jwt.claim.sub', 'd2000000-0000-4000-8000-000000000002', true);
  BEGIN PERFORM public.redeem_promo_code('QA-OK-1', 'd0000000-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'not_group_admin'; END;
  ASSERT ok, 'player refused';
  BEGIN PERFORM public.redeem_promo_code('QA-OK-1', 'aaaaaaaa-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'not_group_admin'; END;
  ASSERT ok, 'non-member refused';
  PERFORM set_config('request.jwt.claim.sub', 'd1000000-0000-4000-8000-000000000001', true);
  BEGIN PERFORM public.redeem_promo_code('QA-EXPIRED', 'd0000000-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'promo_code_expired'; END;
  ASSERT ok, 'expired refused';
  BEGIN PERFORM public.redeem_promo_code('NOPE', 'd0000000-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'promo_code_not_found'; END;
  ASSERT ok, 'unknown refused';
  ASSERT NOT EXISTS (SELECT 1 FROM public.group_subscriptions WHERE group_id = 'd0000000-0000-4000-8000-000000000001'), 'nothing written';
  ASSERT (SELECT used_count FROM public.promo_codes WHERE code = 'QA-OK-1') = 0, 'not consumed';
END $$;

-- Successful redemption: BASIC courtesy, 30 days, no money, no MRR
DO $$
DECLARE r jsonb; s record; ok boolean;
  pays_before bigint := (SELECT count(*) FROM public.subscription_payments);
  mrr_before record;
BEGIN
  SELECT * INTO mrr_before FROM public.revenue_mrr WHERE environment = 'live';
  PERFORM set_config('request.jwt.claim.sub', 'd1000000-0000-4000-8000-000000000001', true);
  r := public.redeem_promo_code('qa-ok-1', 'd0000000-0000-4000-8000-000000000001');
  ASSERT (r->>'redeemed')::boolean, 'redeemed';
  SELECT * INTO s FROM public.group_subscriptions WHERE group_id = 'd0000000-0000-4000-8000-000000000001';
  ASSERT s.plan_tier = 'basic' AND s.status = 'active' AND s.provider = 'courtesy' AND s.environment = 'live', 'courtesy basic live';
  ASSERT s.valid_from = current_date AND s.valid_until = current_date + 30, '30 days';
  ASSERT s.amount_cents = 0 AND s.provider_subscription_id IS NULL AND NOT s.cancel_at_period_end, 'no charge, no renewal';
  ASSERT (SELECT count(*) FROM public.subscription_payments) = pays_before, 'no payment row';
  ASSERT NOT EXISTS (SELECT 1 FROM public.revenue_ledger WHERE group_id = s.group_id), 'not revenue';
  ASSERT (SELECT paying_groups IS NOT DISTINCT FROM COALESCE(mrr_before.paying_groups, 0)
             AND mrr_cents IS NOT DISTINCT FROM mrr_before.mrr_cents
             AND courtesy_groups = COALESCE(mrr_before.courtesy_groups, 0) + 1
            FROM public.revenue_mrr WHERE environment = 'live'), 'not MRR';
  ASSERT (SELECT used_count = 1 AND used_by = 'd1000000-0000-4000-8000-000000000001' FROM public.promo_codes WHERE code = 'QA-OK-1'), 'consumed';
  -- player of the group sees the plan (players never pay)
  PERFORM set_config('request.jwt.claim.sub', 'd2000000-0000-4000-8000-000000000002', true);
  ASSERT public.group_plan('d0000000-0000-4000-8000-000000000001')->>'plan_tier' = 'basic', 'player sees basic';
  ASSERT (public.group_plan('d0000000-0000-4000-8000-000000000001')->>'courtesy')::boolean, 'courtesy flag';
  ASSERT public.group_plan('d0000000-0000-4000-8000-000000000001')->>'next_charge_cents' IS NULL, 'no next charge';
  -- second use of the same code, and a second code on the same group
  PERFORM set_config('request.jwt.claim.sub', 'd1000000-0000-4000-8000-000000000001', true);
  BEGIN PERFORM public.redeem_promo_code('QA-OK-1', 'd0000000-0000-4000-8000-000000000004'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'promo_code_fully_redeemed'; END;
  ASSERT ok, 'used code refused';
  ASSERT public.validate_promo_code('QA-OK-1')->>'reason' = 'fully_redeemed', 'validate says used';
  BEGIN PERFORM public.redeem_promo_code('QA-OK-2', 'd0000000-0000-4000-8000-000000000001'); ok := false;
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'group_already_subscribed'; END;
  ASSERT ok, 'second courtesy on same group refused';
END $$;

-- A paid subscription can never be replaced (canceled-but-valid and expired)
INSERT INTO public.group_subscriptions (group_id, plan_tier, status, valid_from, valid_until, environment, provider,
                                        provider_subscription_id, period_months, amount_cents, cancel_at_period_end)
VALUES ('d0000000-0000-4000-8000-000000000002', 'basic', 'canceled', current_date - 1, current_date + 29, 'live', 'recurrente', 'su_paid', 1, 1000, true),
       ('d0000000-0000-4000-8000-000000000003', 'basic', 'expired',  current_date - 40, current_date - 10, 'live', 'recurrente', 'su_old', 1, 1000, false);
DO $$
DECLARE ok boolean; g uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', 'd1000000-0000-4000-8000-000000000001', true);
  FOREACH g IN ARRAY ARRAY['d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003']::uuid[] LOOP
    BEGIN PERFORM public.redeem_promo_code('QA-OK-2', g); ok := false;
    EXCEPTION WHEN OTHERS THEN ok := SQLERRM = 'group_already_subscribed'; END;
    ASSERT ok, 'paid group refused';
    ASSERT (SELECT provider = 'recurrente' AND amount_cents = 1000 FROM public.group_subscriptions WHERE group_id = g), 'paid row untouched';
  END LOOP;
  ASSERT (SELECT used_count FROM public.promo_codes WHERE code = 'QA-OK-2') = 0, 'code not consumed';
END $$;

-- Conversion: courtesy groups buy each of the four BASIC periods (1/3/6/12)
DO $$
DECLARE r jsonb; s record; i int := 0; g uuid; m int; c uuid; cents int; before record;
BEGIN
  SELECT * INTO before FROM public.revenue_mrr WHERE environment = 'live';
  PERFORM set_config('request.jwt.claim.sub', 'd1000000-0000-4000-8000-000000000001', true);
  PERFORM public.redeem_promo_code('QA-OK-3', 'd0000000-0000-4000-8000-000000000004');
  PERFORM public.redeem_promo_code('QA-OK-4', 'd0000000-0000-4000-8000-000000000005');
  PERFORM public.redeem_promo_code('QA-OK-5', 'd0000000-0000-4000-8000-000000000006');
  FOR g, m, cents IN SELECT * FROM (VALUES
      ('d0000000-0000-4000-8000-000000000001'::uuid, 1, 1000), ('d0000000-0000-4000-8000-000000000004'::uuid, 3, 3000),
      ('d0000000-0000-4000-8000-000000000005'::uuid, 6, 5500), ('d0000000-0000-4000-8000-000000000006'::uuid, 12, 10000)) v LOOP
    i := i + 1;
    c := gen_random_uuid();
    INSERT INTO public.subscription_checkouts (id, group_id, plan_tier, method, amount_cents, environment, provider_checkout_id, period_months)
    VALUES (c, g, 'basic', 'card_recurring', cents, 'live', 'ch_promo_' || i, m);
    r := public.apply_verified_payment(c, 'in_promo_' || i, 'su_promo_' || i, cents, 'GTQ',
                                       now() + make_interval(months => m), 'msg_promo_' || i);
    SELECT * INTO s FROM public.group_subscriptions WHERE group_id = g AND environment = 'live';
    ASSERT s.provider = 'recurrente' AND s.period_months = m AND s.amount_cents = cents, 'converted ' || m;
    ASSERT s.valid_until >= current_date + 30, 'courtesy time never shortened ' || m;
    ASSERT s.provider_subscription_id = 'su_promo_' || i, 'recurring linked ' || m;
  END LOOP;
  -- before: 1 courtesy (QA-OK-1); +3 redeemed here; all 4 convert to paying
  ASSERT (SELECT paying_groups = before.paying_groups + 4 AND courtesy_groups = before.courtesy_groups - 1
            FROM public.revenue_mrr WHERE environment = 'live'), 'converted groups are paying';
END $$;

\echo 'promo_codes.test.sql: all assertions passed'
