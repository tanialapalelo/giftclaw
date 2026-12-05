#!/usr/bin/env bash
# shellcheck disable=SC2016  # single quotes are intentional: the container shell expands the variables
# Export the old Supabase database to a dump file, to be loaded into the new
# Postgres with scripts/restore.sh. Repeatable: run it as often as you like
# (a rehearsal first, the real one at cutover).
#
#   SOURCE_DATABASE_URL='postgresql://...:5432/postgres' scripts/export-supabase.sh preflight
#   SOURCE_DATABASE_URL='postgresql://...:5432/postgres' scripts/export-supabase.sh dump
#
# SOURCE_DATABASE_URL is the Supabase DIRECT connection string (port 5432, not
# the pooler on 6543), supplied by you when you run this. It is never stored in
# the repo and never passed on a command line: it travels to the dump tool as
# an environment variable, and if it is unset the script asks for it with a
# hidden prompt. Do not put it in a file.
#
#   preflight   connects, prints the server version and row counts of the three
#               tables, and the migrations Supabase has already applied. Writes
#               nothing.
#   dump        writes <DUMP_DIR>/supabase-<timestamp>.dump (custom format, only
#               the public schema, no owners or grants) and a .counts file next
#               to it with the row counts at dump time, mode 0600.
#
# The tools (pg_dump, psql) run in a postgres container, so nothing needs to be
# installed and the client is always at least as new as the server. A dump
# contains friends' names, notes and interests: keep it private, and delete it
# after the cutover is verified (docs/runbooks/migrate-from-supabase.md).
#
#   DUMP_DIR       where dumps go (default ./migration, created with mode 0700)
#   PG_TOOLS_IMAGE the image providing pg_dump and psql (default postgres:17.12-bookworm)
#   DOCKER_BIN     the docker command (default docker; tests swap it)
set -euo pipefail
umask 077

DUMP_DIR="${DUMP_DIR:-./migration}"
PG_TOOLS_IMAGE="${PG_TOOLS_IMAGE:-postgres:17.12-bookworm}"
DOCKER_BIN="${DOCKER_BIN:-docker}"
# Extra `docker run` options, used by tests to join a Docker network.
read -r -a DOCKER_RUN_EXTRA <<<"${DOCKER_RUN_EXTRA:-}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

case "${1:-}" in
  preflight | dump) mode="$1" ;;
  -h | --help)
    sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "usage: $0 preflight | dump" >&2
    exit 2
    ;;
esac

if [ -z "${SOURCE_DATABASE_URL:-}" ]; then
  [ -t 0 ] || { echo "SOURCE_DATABASE_URL is not set and there is no terminal to ask on" >&2; exit 2; }
  read -rsp "Supabase direct connection string (hidden): " SOURCE_DATABASE_URL
  echo
fi
export SOURCE_DATABASE_URL

# Runs a command inside the tools container. The connection string is passed by
# NAME (-e SOURCE_DATABASE_URL), so its value is never on a command line.
tools() {
  "$DOCKER_BIN" run --rm -i "${DOCKER_RUN_EXTRA[@]}" -e SOURCE_DATABASE_URL "$PG_TOOLS_IMAGE" "$@"
}
src_psql() {
  tools sh -c 'exec psql "$SOURCE_DATABASE_URL" -v ON_ERROR_STOP=1 -qAt "$@"' sh "$@"
}

counts_sql="select 'friends', count(*) from public.friends
union all select 'gift_suggestions', count(*) from public.gift_suggestions
union all select 'game_results', count(*) from public.game_results"

log "connecting to the source database"
version="$(src_psql -c 'show server_version')" || {
  echo "ERROR: could not connect. Check the connection string (direct, port 5432) and that this host can reach it." >&2
  exit 1
}
log "source server version: $version"

if [ "$mode" = "preflight" ]; then
  log "row counts:"
  src_psql -F ' ' -c "$counts_sql" | awk '{printf "  %-20s %s\n", $1, $2}'
  log "migrations the source has already applied:"
  if [ "$(src_psql -c "select to_regclass('public._prisma_migrations') is not null")" = "t" ]; then
    src_psql -c "select migration_name from public._prisma_migrations where finished_at is not null order by migration_name" | sed 's/^/  /'
  else
    echo "  (no _prisma_migrations table: the schema was not created by Prisma migrate)"
  fi
  log "preflight finished. Nothing was written."
  exit 0
fi

mkdir -p "$DUMP_DIR"
chmod 700 "$DUMP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$DUMP_DIR/supabase-$stamp.dump"
counts="$dump.counts"

# Counts first, then the dump. Writes are expected to be frozen already (see
# the runbook), so the two agree; verify compares against these numbers.
src_psql -F ' ' -c "$counts_sql" >"$counts"

log "dumping the public schema to $dump"
if ! tools sh -c 'exec pg_dump "$SOURCE_DATABASE_URL" --format=custom --schema=public --no-owner --no-privileges' >"$dump"; then
  rm -f "$dump" "$counts"
  echo "ERROR: pg_dump failed. No partial file was kept." >&2
  exit 1
fi

if [ ! -s "$dump" ] || ! tools pg_restore --list <"$dump" >/dev/null; then
  rm -f "$dump" "$counts"
  echo "ERROR: the dump is empty or unreadable. No partial file was kept." >&2
  exit 1
fi

log "dump written: $dump ($(wc -c <"$dump" | tr -d ' ') bytes)"
log "row counts at dump time (kept in $counts):"
awk '{printf "  %-20s %s\n", $1, $2}' "$counts"
log "next: scripts/restore.sh $dump --confirm-live"
