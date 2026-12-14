#!/usr/bin/env bash
# Aplica la imitación de Supabase, las migraciones y los tests SQL sobre DATABASE_URL.
# Uso: DATABASE_URL=postgres://... supabase/tests/run.sh   (la base debe estar vacía)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${DATABASE_URL:?define DATABASE_URL}"
psql_run() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X "$@"; }
psql_run -f "$here/shim.sql"
for f in "$here"/../migrations/*.sql; do psql_run -f "$f"; done
status=0
for t in "$here"/*.test.sql; do
  if psql_run -f "$t"; then echo "ok   $(basename "$t")"; else echo "FAIL $(basename "$t")"; status=1; fi
done
exit $status
