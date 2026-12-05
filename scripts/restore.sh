#!/usr/bin/env bash
# Restore a dump into the live database (disaster recovery, or loading a dump
# from another database such as the old Supabase one).
#
#   scripts/restore.sh <dump-file>                 show the plan, change nothing
#   scripts/restore.sh --latest                    same, for the newest dump in R2
#   scripts/restore.sh <dump-file> --confirm-live  do it
#   add --start to start the app again afterwards (default: leave it stopped)
#
# How it stays safe: the dump is restored into a NEW side database first and
# checked there. Only then is the app stopped and the two databases swapped by
# rename. The old database is kept as giftclaw_before_restore_<timestamp> until
# you drop it by hand, so a restore can itself be undone by renaming back.
#
# After loading a dump that is older than the code (for example the Supabase
# import), start the app with scripts/deploy.sh <tag>, not --start: deploy runs
# `prisma migrate deploy` first, which applies any migrations the dump lacks.
#
# Settings (same names as backup.sh): DB_CONTAINER, PG_USER, BACKUP_PREFIX,
# BACKUP_BUCKET, R2_ENDPOINT, DOCKER_BIN, AWS_BIN. Also:
#   DATABASE        the live database name        (default giftclaw)
#   APP_ROLE        the app's database role       (default giftclaw)
#   APP_CONTAINER   the app container to stop     (default giftclaw-prod-app-1)
#   APP_PORT        loopback port for the health check after --start (default 3020)
set -euo pipefail
umask 077

DB_CONTAINER="${DB_CONTAINER:-giftclaw-prod-db-1}"
PG_USER="${PG_USER:-giftclaw_admin}"
APP_ROLE="${APP_ROLE:-giftclaw}"
DATABASE="${DATABASE:-giftclaw}"
APP_CONTAINER="${APP_CONTAINER:-giftclaw-prod-app-1}"
APP_PORT="${APP_PORT:-3020}"
BACKUP_PREFIX="${BACKUP_PREFIX:-giftclaw}"
DOCKER_BIN="${DOCKER_BIN:-docker}"
AWS_BIN="${AWS_BIN:-aws}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

CONFIRM=0
START=0
LATEST=0
DUMP=""
for arg in "$@"; do
  case "$arg" in
    --confirm-live) CONFIRM=1 ;;
    --start) START=1 ;;
    --latest) LATEST=1 ;;
    -h | --help)
      sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    -*)
      echo "unknown option: $arg" >&2
      exit 2
      ;;
    *) DUMP="$arg" ;;
  esac
done

if [ "$LATEST" -eq 0 ] && [ -z "$DUMP" ]; then
  echo "usage: $0 <dump-file> | --latest  [--confirm-live] [--start]" >&2
  exit 2
fi
if [ "$LATEST" -eq 1 ] && [ -n "$DUMP" ]; then
  echo "give either a dump file or --latest, not both" >&2
  exit 2
fi

# Database names go into SQL: plain identifiers only.
case "$DATABASE" in *[!a-z0-9_]* | "") echo "bad database name: $DATABASE" >&2; exit 2 ;; esac
case "$APP_ROLE" in *[!a-z0-9_]* | "") echo "bad role name: $APP_ROLE" >&2; exit 2 ;; esac

workdir="$(mktemp -d)"
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
psql_in() { "$DOCKER_BIN" exec -i "$DB_CONTAINER" psql -U "$PG_USER" -v ON_ERROR_STOP=1 "$@"; }

stamp="$(date -u +%Y%m%d%H%M%S)"
side="${DATABASE}_new_${stamp}"
before="${DATABASE}_before_restore_${stamp}"
side_created=0
swapped=0

cleanup() {
  # A side database that was never swapped in is a leftover: remove it.
  if [ "$side_created" -eq 1 ] && [ "$swapped" -eq 0 ]; then
    psql_in -d postgres -qc "drop database if exists \"$side\" with (force)" >/dev/null 2>&1 || true
    log "side database $side removed"
  fi
  rm -rf "$workdir"
}
trap cleanup EXIT

if [ "$LATEST" -eq 1 ]; then
  : "${BACKUP_BUCKET:?BACKUP_BUCKET is not set}"
  : "${R2_ENDPOINT:?R2_ENDPOINT is not set}"
  key="$("$AWS_BIN" s3api list-objects-v2 --endpoint-url "$R2_ENDPOINT" --bucket "$BACKUP_BUCKET" \
    --prefix "$BACKUP_PREFIX/$DATABASE/" --query 'sort_by(Contents,&LastModified)[-1].Key' --output text)"
  if [ -z "$key" ] || [ "$key" = "None" ]; then
    log "ERROR: no dump found under $BACKUP_PREFIX/$DATABASE/"
    exit 1
  fi
  log "downloading s3://$BACKUP_BUCKET/$key"
  "$AWS_BIN" s3 cp "s3://$BACKUP_BUCKET/$key" "$workdir/dump" --endpoint-url "$R2_ENDPOINT" --only-show-errors
  DUMP="$workdir/dump"
fi

[ -r "$DUMP" ] || { echo "cannot read $DUMP" >&2; exit 2; }

# The dump must be a readable archive that contains the friends table.
if ! listing="$("$DOCKER_BIN" exec -i "$DB_CONTAINER" pg_restore --list <"$DUMP")"; then
  echo "ERROR: $DUMP is not a readable pg_dump archive (custom format, -Fc)" >&2
  exit 1
fi
if ! grep -Eq 'TABLE( DATA)? public friends' <<<"$listing"; then
  echo "ERROR: the dump has no public.friends table: this does not look like a GiftClaw database" >&2
  exit 1
fi

if [ "$CONFIRM" -eq 0 ]; then
  log "PLAN (nothing was changed):"
  log "  1. restore the dump into a new side database next to $DATABASE and check it"
  log "  2. stop the app container $APP_CONTAINER"
  log "  3. rename $DATABASE to $before, then the side database to $DATABASE"
  if [ "$START" -eq 1 ]; then
    log "  4. start the app again and wait for /api/health"
  else
    log "  4. leave the app stopped (add --start, or run scripts/deploy.sh <tag>)"
  fi
  log "add --confirm-live to do it"
  exit 0
fi

log "creating side database $side"
psql_in -d postgres -qc "create database \"$side\" owner \"$APP_ROLE\""
side_created=1
psql_in -d postgres -qc "revoke all on database \"$side\" from public; grant connect on database \"$side\" to \"$APP_ROLE\""

# A dump made with `pg_dump --schema=public` (the Supabase export) carries its
# own CREATE SCHEMA public, which fails against the empty public schema that
# every new database starts with. The side database was created a moment ago,
# so its public schema is empty and safe to drop. Ordinary backups do not
# contain that statement and skip this.
if grep -Eq 'SCHEMA - public( |$)' <<<"$listing"; then
  log "the dump brings its own public schema: removing the empty one in $side first"
  psql_in -d "$side" -qc 'drop schema public'
fi

log "restoring the dump into $side"
"$DOCKER_BIN" exec -i "$DB_CONTAINER" pg_restore -U "$PG_USER" -d "$side" \
  --no-owner --no-privileges --role="$APP_ROLE" --exit-on-error <"$DUMP"

if [ "$(psql_in -d "$side" -Atc "select to_regclass('public.friends') is not null")" != "t" ]; then
  echo "ERROR: the restored database has no friends table" >&2
  exit 1
fi
log "restored row counts:"
for table in friends gift_suggestions game_results; do
  if [ "$(psql_in -d "$side" -Atc "select to_regclass('public.$table') is not null")" = "t" ]; then
    printf '  %-20s %s\n' "$table" "$(psql_in -d "$side" -Atc "select count(*) from public.\"$table\"")"
  fi
done

was_running=0
if [ -n "$("$DOCKER_BIN" ps -q --filter "name=^/${APP_CONTAINER}\$" 2>/dev/null || true)" ]; then
  was_running=1
  log "stopping the app container $APP_CONTAINER"
  "$DOCKER_BIN" stop "$APP_CONTAINER" >/dev/null
fi

log "swapping databases: $DATABASE -> $before, $side -> $DATABASE"
psql_in -d postgres -qc "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('$DATABASE', '$side') and pid <> pg_backend_pid()" >/dev/null
psql_in -d postgres -qc "alter database \"$DATABASE\" rename to \"$before\""
psql_in -d postgres -qc "alter database \"$side\" rename to \"$DATABASE\""
swapped=1

if [ "$START" -eq 1 ]; then
  if [ "$was_running" -eq 1 ] || [ -n "$("$DOCKER_BIN" ps -aq --filter "name=^/${APP_CONTAINER}\$" 2>/dev/null || true)" ]; then
    log "starting the app container $APP_CONTAINER"
    "$DOCKER_BIN" start "$APP_CONTAINER" >/dev/null
    healthy=0
    for _ in $(seq 1 45); do
      if curl -fs "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
        healthy=1
        break
      fi
      sleep 2
    done
    if [ "$healthy" -eq 1 ]; then
      log "healthy: the app is serving the restored data"
    else
      log "WARNING: /api/health did not answer in 90 seconds. Check: docker logs $APP_CONTAINER"
    fi
  else
    log "no app container named $APP_CONTAINER to start"
  fi
else
  log "the app was left stopped. Start it with scripts/deploy.sh <tag> (applies any newer migrations first)"
fi

log "restore finished. The previous database is kept as $before."
log "once you are sure, drop it:  docker exec $DB_CONTAINER psql -U $PG_USER -d postgres -c 'drop database \"$before\"'"
