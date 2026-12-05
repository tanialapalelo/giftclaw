#!/usr/bin/env bash
# Runs scripts/backup.sh, restore-drill.sh, restore.sh and export-supabase.sh
# against a real, throwaway Postgres in Docker. Nothing is mocked except R2
# (a folder, via tests/scripts/fake-aws.sh) and the "Supabase" source (a second
# database on the same throwaway server, loaded with deliberately messy data).
#
#   tests/scripts/run.sh        (or: pnpm test:scripts; needs Docker)
#
# The database starts from the repo's own db/init script, so the two roles
# (a superuser for backups, an unprivileged app role that owns the data) match
# the production stack. The schema is built from prisma/migrations/*.sql. The
# container, network and temp files are removed at the end. No host port is
# opened and nothing outside these names is touched.
#
#   PG_IMAGE   the Postgres image (default postgres:17.12-bookworm, as compose.prod.yml)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_IMAGE="${PG_IMAGE:-postgres:17.12-bookworm}"
NAME="giftclaw-scripts-test-db"
NET="giftclaw-scripts-test-net"

failures=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }
out=""
expect() { # expect <label> <want> <got>
  if [ "$2" = "$3" ]; then
    pass "$1"
  else
    fail "$1: expected '$2', got '$3'"
    # Show what the last script printed, so a failure explains itself.
    [ -n "$out" ] && printf '      last output:\n%s\n' "$(tail -n 12 <<<"$out" | sed 's/^/        /')"
  fi
}
contains() { # contains <label> <text> <needle>
  if grep -qF -- "$3" <<<"$2"; then pass "$1"; else fail "$1: output lacks '$3'"; fi
}
lacks() { # lacks <label> <text> <needle>
  if [ -z "$2" ]; then fail "$1: there was no output to inspect"; return; fi
  if grep -qF -- "$3" <<<"$2"; then fail "$1: output contains '$3'"; else pass "$1"; fi
}

command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }

work="$(mktemp -d)"
cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker network rm "$NET" >/dev/null 2>&1 || true

admin_pw="$(openssl rand -hex 16)"
app_pw="$(openssl rand -hex 16)"

docker network create "$NET" >/dev/null || exit 1
docker run -d --name "$NAME" --network "$NET" \
  -e POSTGRES_USER=giftclaw_admin -e POSTGRES_PASSWORD="$admin_pw" -e POSTGRES_DB=giftclaw \
  -e APP_DB_PASSWORD="$app_pw" \
  -v "$REPO_DIR/db/init:/docker-entrypoint-initdb.d:ro" \
  "$PG_IMAGE" >/dev/null || exit 1

# The first-run init script runs on a temporary server that listens on the
# socket only, so wait for the real one (TCP) before starting.
ready=0
for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -h 127.0.0.1 -U giftclaw_admin -d giftclaw >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" -eq 1 ] || { echo "Postgres did not become ready" >&2; docker logs "$NAME" 2>&1 | tail -20 >&2; exit 1; }

adm() { docker exec -i "$NAME" psql -U giftclaw_admin -v ON_ERROR_STOP=1 -qAt "$@"; }
app() { docker exec -i "$NAME" psql -U giftclaw -v ON_ERROR_STOP=1 -qAt "$@"; }

migrations=("$REPO_DIR"/prisma/migrations/*/migration.sql)
apply_migrations() { # apply_migrations <db> <runner: app|adm> <count|all>
  local db="$1" runner="$2" limit="$3" n=0 f
  for f in "${migrations[@]}"; do
    [ "$limit" = all ] || [ "$n" -lt "$limit" ] || break
    "$runner" -d "$db" -f - <"$f" >/dev/null || { echo "migration failed: $f" >&2; return 1; }
    n=$((n + 1))
  done
}
counts() { app -d "${1:-giftclaw}" -c "select (select count(*) from friends), (select count(*) from gift_suggestions), (select count(*) from game_results)"; }
db_exists() { adm -d postgres -c "select count(*) from pg_database where datname = '$1'"; }

apply_migrations giftclaw app all || exit 1

# Five friends, a cached suggestion set each, and four grabs.
app -d giftclaw -c "insert into friends (id, share_token, name, interests, hobbies, dislikes, updated_at)
  select gen_random_uuid(), gen_random_uuid(), 'Friend ' || g, '{a}', '{b}', '{}', now() from generate_series(1, 5) g" || exit 1
app -d giftclaw -c "insert into gift_suggestions (id, friend_id, suggestions, model_version)
  select gen_random_uuid(), id, '[]'::jsonb, 'test' from friends" || exit 1
app -d giftclaw -c "insert into game_results (id, friend_id, session_id, grab_index, gift_snapshot)
  select gen_random_uuid(), f.id, gen_random_uuid(), i, '{}'::jsonb
  from (select id from friends order by name limit 2) f, generate_series(1, 2) i" || exit 1
expect "test data is in place (friends|suggestions|grabs)" "5|5|4" "$(counts)"

# Settings every script shares.
export DB_CONTAINER="$NAME" PG_USER=giftclaw_admin
export FAKE_R2_DIR="$work/r2" AWS_BIN="$REPO_DIR/tests/scripts/fake-aws.sh"
export BACKUP_BUCKET=test-bucket R2_ENDPOINT=https://r2.example.invalid
mkdir -p "$FAKE_R2_DIR"
objects() { find "$FAKE_R2_DIR" -type f | wc -l | tr -d ' '; }

echo
echo "== backup.sh"
out="$("$REPO_DIR/scripts/backup.sh" --dry-run 2>&1)"
rc=$?
expect "dry run exits 0" 0 "$rc"
contains "dry run says nothing was dumped" "$out" "nothing was dumped or uploaded"
expect "dry run uploads nothing" 0 "$(objects)"

out="$("$REPO_DIR/scripts/backup.sh" 2>&1)"
rc=$?
expect "backup exits 0" 0 "$rc"
expect "backup uploads exactly one object" 1 "$(objects)"
dump="$(find "$FAKE_R2_DIR" -type f | head -n 1)"
contains "the object is under <prefix>/<database>/" "$dump" "/test-bucket/giftclaw/giftclaw/"
if docker exec -i "$NAME" pg_restore --list <"$dump" >/dev/null 2>&1; then pass "the uploaded object is a readable pg_dump archive"; else fail "the uploaded object is not a readable archive"; fi

out="$(DB_CONTAINER=no-such-container "$REPO_DIR/scripts/backup.sh" 2>&1)"
rc=$?
expect "a backup that cannot dump exits 1" 1 "$rc"
contains "it says so" "$out" "FAILED"
expect "and uploads nothing new" 1 "$(objects)"

out="$(BACKUP_BUCKET='' "$REPO_DIR/scripts/backup.sh" 2>&1)"
rc=$?
if [ "$rc" -ne 0 ]; then pass "a missing bucket setting is refused"; else fail "a missing bucket setting was accepted"; fi

echo
echo "== restore-drill.sh"
out="$("$REPO_DIR/scripts/restore-drill.sh" "$dump" giftclaw 2>&1)"
rc=$?
expect "drill from a local dump passes" 0 "$rc"
contains "it reports success" "$out" "restore drill passed"
expect "the scratch database is gone afterwards" 0 "$(db_exists giftclaw_restore)"

out="$("$REPO_DIR/scripts/restore-drill.sh" --latest giftclaw 2>&1)"
rc=$?
expect "drill from the newest dump in R2 passes" 0 "$rc"

app -d giftclaw -c "insert into friends (id, share_token, name, interests, hobbies, dislikes, updated_at)
  values (gen_random_uuid(), gen_random_uuid(), 'Late arrival', '{}', '{}', '{}', now())" || exit 1
out="$("$REPO_DIR/scripts/restore-drill.sh" --latest giftclaw 2>&1)"
rc=$?
expect "the drill fails when the live data has drifted from the dump" 1 "$rc"
contains "and marks the table that differs" "$out" "DIFF"
expect "the scratch database is still removed after a failure" 0 "$(db_exists giftclaw_restore)"
app -d giftclaw -c "delete from friends where name = 'Late arrival'" >/dev/null

echo
echo "== restore.sh"
out="$("$REPO_DIR/scripts/restore.sh" --latest 2>&1)"
rc=$?
expect "without --confirm-live it only shows the plan" 0 "$rc"
contains "the plan is printed" "$out" "PLAN (nothing was changed)"
expect "the plan changes no data" "5|5|4" "$(counts)"

# Disaster: all profiles gone. Then restore from the newest backup.
app -d giftclaw -c "delete from friends" >/dev/null
expect "after the simulated disaster the tables are empty" "0|0|0" "$(counts)"
out="$("$REPO_DIR/scripts/restore.sh" --latest --confirm-live 2>&1)"
rc=$?
expect "restore --confirm-live exits 0" 0 "$rc"
expect "the data is back" "5|5|4" "$(counts)"
before="$(adm -d postgres -c "select datname from pg_database where datname like 'giftclaw_before_restore_%'")"
if [ -n "$before" ]; then pass "the replaced database is kept as $before"; else fail "no giftclaw_before_restore_* database was kept"; fi
expect "the app role owns the restored tables" giftclaw "$(adm -d giftclaw -c "select tableowner from pg_tables where tablename = 'friends'")"
expect "the app role can still connect to the restored database" t "$(adm -d postgres -c "select has_database_privilege('giftclaw', 'giftclaw', 'CONNECT')")"
expect "the restored database is owned by the app role" giftclaw "$(adm -d postgres -c "select pg_get_userbyid(datdba) from pg_database where datname = 'giftclaw'")"
expect "the side database used during the swap is gone" 0 "$(adm -d postgres -c "select count(*) from pg_database where datname like 'giftclaw_new_%'")"

# A dump that is not GiftClaw's must be refused, and nothing may change.
adm -d postgres -c "create table not_giftclaw (i int)" >/dev/null
docker exec "$NAME" pg_dump -U giftclaw_admin -Fc postgres >"$work/other.dump" 2>/dev/null
out="$("$REPO_DIR/scripts/restore.sh" "$work/other.dump" --confirm-live 2>&1)"
rc=$?
expect "a dump without a friends table is refused" 1 "$rc"
contains "with a clear reason" "$out" "does not look like a GiftClaw database"
echo "this is not a dump" >"$work/garbage.dump"
out="$("$REPO_DIR/scripts/restore.sh" "$work/garbage.dump" --confirm-live 2>&1)"
rc=$?
expect "a file that is not an archive is refused" 1 "$rc"
expect "refused restores change nothing" "5|5|4" "$(counts)"

echo
echo "== export-supabase.sh and the migrations a legacy database still needs"
# The "Supabase" database: only the first seven migrations were applied, and it
# holds the kind of data older versions of the app allowed.
adm -d postgres -c "create database legacy_src" >/dev/null || exit 1
apply_migrations legacy_src adm 7 || exit 1
adm -d legacy_src -c "
  create table public._prisma_migrations (migration_name text, finished_at timestamptz);
  insert into public._prisma_migrations select name, now() from unnest(array[
    '20260502054025_init','20260503181432_add_share_token','20260505201145_add_game_results',
    '20260508000000_add_valid_until','20260606000000_remove_edit_pin_hash',
    '20260617000000_add_currency_to_friend','20260627000000_enable_rls']) as name;
  insert into friends (id, share_token, name, interests, hobbies, dislikes, updated_at)
    select ('00000000-0000-4000-8000-00000000000' || g)::uuid, gen_random_uuid(), 'Legacy ' || g, '{x}', '{y}', '{}', now()
    from generate_series(1, 4) g;
  -- friend 1: two grabs that both claim to be grab 1 (two browser tabs)
  insert into game_results (id, friend_id, session_id, grab_index, gift_snapshot, created_at) values
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', gen_random_uuid(), 1, '{}', now() - interval '2 hours'),
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', gen_random_uuid(), 1, '{}', now() - interval '1 hour');
  -- friend 2: five grabs, more than the cap of three that exists today
  insert into game_results (id, friend_id, session_id, grab_index, gift_snapshot, created_at)
    select gen_random_uuid(), '00000000-0000-4000-8000-000000000002', gen_random_uuid(), i, '{}', now() - (i || ' minutes')::interval
    from generate_series(1, 5) i;
  -- friend 3: two cached suggestion sets, an old one and a new one
  insert into gift_suggestions (id, friend_id, suggestions, model_version, created_at) values
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000003', '[\"old\"]', 'm', now() - interval '3 days'),
    (gen_random_uuid(), '00000000-0000-4000-8000-000000000003', '[\"new\"]', 'm', now());
" >/dev/null || { echo "could not build the legacy database" >&2; exit 1; }

export DUMP_DIR="$work/migration" PG_TOOLS_IMAGE="$PG_IMAGE" DOCKER_RUN_EXTRA="--network $NET"
export SOURCE_DATABASE_URL="postgresql://giftclaw_admin:${admin_pw}@${NAME}:5432/legacy_src"

out="$("$REPO_DIR/scripts/export-supabase.sh" preflight 2>&1)"
rc=$?
expect "preflight exits 0" 0 "$rc"
contains "preflight shows the source row counts" "$out" "friends"
contains "preflight lists the migrations the source already has" "$out" "20260627000000_enable_rls"
lacks "preflight does not list a migration the source lacks" "$out" "20261005000000_add_indexes_unique_gift_cache"
contains "preflight says it wrote nothing" "$out" "Nothing was written"
if [ ! -d "$DUMP_DIR" ]; then pass "preflight created no dump folder"; else fail "preflight created $DUMP_DIR"; fi
lacks "the connection password is not printed" "$out" "$admin_pw"

out="$(SOURCE_DATABASE_URL="postgresql://u:p@no-such-host.invalid:5432/db" "$REPO_DIR/scripts/export-supabase.sh" preflight 2>&1)"
rc=$?
expect "an unreachable source exits 1" 1 "$rc"
contains "with a hint about the connection string" "$out" "could not connect"

out="$("$REPO_DIR/scripts/export-supabase.sh" dump 2>&1)"
rc=$?
expect "dump exits 0" 0 "$rc"
lacks "the dump output does not print the password" "$out" "$admin_pw"
supa="$(find "$DUMP_DIR" -name 'supabase-*.dump' | head -n 1)"
if [ -s "$supa" ]; then pass "a dump file was written"; else fail "no dump file was written"; fi
mode="$(stat -c '%a' "$supa" 2>/dev/null || stat -f '%Lp' "$supa")"
expect "the dump file is private (0600)" 600 "$mode"
mode="$(stat -c '%a' "$DUMP_DIR" 2>/dev/null || stat -f '%Lp' "$DUMP_DIR")"
expect "the dump folder is private (0700)" 700 "$mode"
contains "row counts were recorded next to the dump" "$(cat "$supa.counts")" "friends 4"

out="$("$REPO_DIR/scripts/restore.sh" "$supa" --confirm-live 2>&1)"
rc=$?
expect "the legacy dump restores into the live database" 0 "$rc"
expect "legacy data is live (friends|suggestions|grabs)" "4|2|7" "$(counts)"

# What `prisma migrate deploy` would now apply: exactly the two newest files
# (the first seven are recorded as applied in the restored database).
for f in "${migrations[@]:7}"; do
  if app -d giftclaw -f - <"$f" >/dev/null 2>"$work/mig.err"; then pass "legacy data accepts $(basename "$(dirname "$f")")"; else fail "$(basename "$(dirname "$f")") failed on legacy data: $(head -c 300 "$work/mig.err")"; fi
done
expect "duplicate grab numbers were renumbered (friend 1)" "1,2" "$(app -d giftclaw -c "select string_agg(grab_index::text, ',' order by grab_index) from game_results where friend_id = '00000000-0000-4000-8000-000000000001'")"
expect "only the newest cached suggestion set was kept (friend 3)" '["new"]' "$(app -d giftclaw -c "select suggestions::text from gift_suggestions where friend_id = '00000000-0000-4000-8000-000000000003'")"
expect "one suggestion set per friend now" 1 "$(app -d giftclaw -c "select max(c) from (select count(*) c from gift_suggestions group by friend_id) s")"
expect "no friend's grabs were deleted (friend 2 keeps all five)" 5 "$(app -d giftclaw -c "select count(*) from game_results where friend_id = '00000000-0000-4000-8000-000000000002'")"
expect "the range check stays unvalidated while old rows break it" f "$(app -d giftclaw -c "select convalidated from pg_constraint where conname = 'game_results_grab_index_range'")"
expect "the unique indexes exist" 2 "$(app -d giftclaw -c "select count(*) from pg_indexes where indexname in ('game_results_friend_id_grab_index_key', 'gift_suggestions_friend_id_key')")"

echo
echo "== procedures from docs/runbooks/restore.md"
# "Look inside a backup without touching live data": the same four steps.
adm -d postgres -c "create database peek owner giftclaw" >/dev/null
docker exec -i "$NAME" pg_restore -U giftclaw_admin -d peek --no-owner --no-privileges --role=giftclaw <"$dump" >/dev/null 2>&1
expect "a backup can be opened in a scratch database" 5 "$(adm -d peek -c 'select count(*) from friends')"
adm -d postgres -c "drop database peek with (force)" >/dev/null
expect "the scratch database can be dropped" 0 "$(db_exists peek)"

# "Undo a restore": the legacy restore above was the last swap, so undoing it
# must bring back the data that was live before it (5|5|4).
latest_before="$(adm -d postgres -c "select datname from pg_database where datname like 'giftclaw_before_restore_%' order by datname desc limit 1")"
adm -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'giftclaw'" >/dev/null
adm -d postgres -c 'alter database "giftclaw" rename to "giftclaw_rejected"' >/dev/null
adm -d postgres -c "alter database \"$latest_before\" rename to \"giftclaw\"" >/dev/null
expect "undoing a restore brings back the previous data" "5|5|4" "$(counts)"
expect "the rejected restore is kept for inspection" "4" "$(app -d giftclaw_rejected -c 'select count(*) from friends' 2>/dev/null || adm -d giftclaw_rejected -c 'select count(*) from friends')"

echo
if [ "$failures" -eq 0 ]; then
  echo "all checks passed"
else
  echo "$failures check(s) failed"
  exit 1
fi
