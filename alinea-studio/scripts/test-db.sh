#!/usr/bin/env bash
# Prueba las migraciones y los permisos (RLS) en un Postgres local desechable.
# Requiere los binarios de PostgreSQL 15+ (initdb, pg_ctl, psql).
# Uso: npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."

PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then
  # initdb no se puede ejecutar como root
  id postgres >/dev/null 2>&1 || useradd -m postgres
  chown -R postgres "$TMP"
  RUN_AS="runuser -u postgres --"
fi
cleanup() { $RUN_AS pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT

$RUN_AS initdb -D "$TMP/data" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
$RUN_AS pg_ctl -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null

PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f db-tests/00_stubs_supabase.sql
for f in supabase/migrations/*.sql; do
  echo "→ migración $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
echo "→ pruebas"
"${PSQL[@]}" -f db-tests/10_permisos.sql 2>&1 | sed -e 's/^psql:[^ ]* NOTICE:  /  /' -e 's/^NOTICE:  /  /'
