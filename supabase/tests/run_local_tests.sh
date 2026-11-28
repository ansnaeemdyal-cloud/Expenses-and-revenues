#!/usr/bin/env bash
# يشغّل الـ migrations والاختبارات على قاعدة Postgres محلية فارغة
# الاستخدام: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run_local_tests.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
DB=shops_test
psql -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB" -c "create database $DB"
for r in anon authenticated service_role; do psql -q -c "do \$\$ begin create role $r nologin; exception when duplicate_object then null; end \$\$;" ; done
psql -v ON_ERROR_STOP=1 -q -d $DB -f <(grep -v '^create role' "$DIR/00_supabase_stub.sql")
for f in "$DIR"/../migrations/*.sql; do
  echo "→ $(basename "$f")"
  PGOPTIONS="-c client_min_messages=warning" psql -v ON_ERROR_STOP=1 -q -d $DB -f "$f"
done
psql -v ON_ERROR_STOP=1 -q -d $DB -f "$DIR/99_rls_tests.sql"
