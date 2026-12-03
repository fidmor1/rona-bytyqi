#!/usr/bin/env bash
# Creates a throw-away PostgreSQL database with a Supabase-compatible auth stub
# and applies every migration. Used by `npm run test:db`.
set -euo pipefail
cd "$(dirname "$0")/.."
DB_URL="${TEST_DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/postgres}"
DB_NAME="${TEST_DATABASE_NAME:-rona_test}"
ADMIN_URL="${DB_URL%/*}/postgres"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB_NAME with (force)" -c "create database $DB_NAME"
TARGET="${DB_URL%/*}/$DB_NAME"
psql "$TARGET" -v ON_ERROR_STOP=1 -q -f tests/db/supabase-stub.sql
for f in supabase/migrations/*.sql; do
  psql "$TARGET" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null
  echo "applied $(basename "$f")"
done
