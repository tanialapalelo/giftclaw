#!/bin/bash
# Runs once, the first time the Postgres data directory is created (the
# official image runs everything in /docker-entrypoint-initdb.d then).
#
# Creates the unprivileged `giftclaw` role the app and the migrations connect
# as, and makes it the owner of the `giftclaw` database. The bootstrap
# superuser (POSTGRES_USER) stays for backups and restores only.
#
# The app role owns its tables, so Row Level Security (enabled by an early
# migration, a Supabase-era safeguard) does not apply to it: table owners
# bypass RLS unless it is forced.
set -euo pipefail

: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"

# -v pw=... plus :'pw' lets psql quote the password safely, whatever it holds.
psql -v ON_ERROR_STOP=1 -v pw="$APP_DB_PASSWORD" \
  --username "$POSTGRES_USER" --dbname postgres <<'SQL'
CREATE ROLE giftclaw LOGIN PASSWORD :'pw'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
ALTER DATABASE giftclaw OWNER TO giftclaw;
REVOKE ALL ON DATABASE giftclaw FROM PUBLIC;
GRANT CONNECT ON DATABASE giftclaw TO giftclaw;
SQL
