#!/usr/bin/env bash
# Runs the revenue migrations + SQL assertions on a throwaway local database.
# Usage: PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres supabase/tests/run-revenue-sql-tests.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="f5_revenue_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
P="psql -X -q -v ON_ERROR_STOP=1 -d $DB"
Q="env PGOPTIONS=-cclient_min_messages=warning $P"
$Q -f supabase/tests/_supabase_stub.sql >/dev/null
$Q -f supabase/migrations/20261129000001_subscriptions_v1.sql >/dev/null
$Q -f supabase/migrations/20261130000000_recurrente_payments.sql >/dev/null
$Q -f supabase/migrations/20261130000000_recurrente_payments.sql >/dev/null # idempotent re-run
$Q -f supabase/migrations/20261201000000_revenue_multiperiod.sql >/dev/null
$Q -f supabase/migrations/20261201000000_revenue_multiperiod.sql >/dev/null # idempotent re-run
$P -f supabase/tests/recurrente_payments.test.sql
echo "SQL revenue tests: OK"
