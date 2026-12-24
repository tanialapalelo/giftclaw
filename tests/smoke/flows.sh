#!/usr/bin/env bash
# Page-level checks for the local rehearsal stack (scripts/smoke-local.sh up).
# It adds one throwaway profile straight into the smoke database, requests the
# giver and receiver pages the way the two people would, and removes the
# profile again. It talks only to the giftclaw-smoke project.
#
#   tests/smoke/flows.sh
#
# The check that matters most: a receiver opening the play page must not make
# the giver's own dashboard fail afterwards (it once returned 500 because of a
# process-wide React taint on the giver's id), and the receiver's HTML must
# never contain the giver's private id.
#
#   SMOKE_BASE_URL  where the app listens (default http://127.0.0.1:3020)
#   DB_CONTAINER    the smoke database container (default giftclaw-smoke-db-1)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BASE="${SMOKE_BASE_URL:-http://127.0.0.1:3020}"
DB_CONTAINER="${DB_CONTAINER:-giftclaw-smoke-db-1}"

failures=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }

psql_db() { docker exec -i "$DB_CONTAINER" psql -U giftclaw_admin -d giftclaw -v ON_ERROR_STOP=1 -qAt "$@"; }
status() { curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || echo 000; }

row="$(psql_db -c "insert into friends (id, share_token, name, interests, hobbies, dislikes, theme, currency, updated_at)
  values (gen_random_uuid(), gen_random_uuid(), 'Flow Check', '{coffee}', '{hiking}', '{}', 'classic', 'IDR', now())
  returning id || '|' || share_token")" || {
  echo "could not insert a test profile. Is the stack up (scripts/smoke-local.sh up)?" >&2
  exit 1
}
friend_id="${row%%|*}"
share_token="${row##*|}"
cleanup() { psql_db -c "delete from friends where id = '$friend_id'" >/dev/null 2>&1 || true; }
trap cleanup EXIT

expect() {
  local label="$1" want="$2" got="$3"
  if [ "$got" = "$want" ]; then pass "$label ($got)"; else fail "$label: expected $want, got $got"; fi
}

expect "giver dashboard before the receiver visits" 200 "$(status "$BASE/friends/$friend_id")"
expect "giver gift ideas page" 200 "$(status "$BASE/friends/$friend_id/gifts")"

# The receiver opens the play page several times, and the giver reloads in
# between: the order that used to break.
for round in 1 2 3; do
  expect "receiver play page, round $round" 200 "$(status "$BASE/play/$share_token")"
  expect "giver dashboard right after the receiver, round $round" 200 "$(status "$BASE/friends/$friend_id")"
done

html="$(curl -sS --max-time 30 "$BASE/play/$share_token" 2>/dev/null || true)"
if [ -z "$html" ]; then
  fail "receiver page returned no body"
elif grep -q "$friend_id" <<<"$html"; then
  fail "receiver page contains the giver's private friend id"
else
  pass "receiver page does not contain the giver's private friend id"
fi
# The fake Gemini names every gift "Smoke gift N"
if [ -n "$html" ] && ! grep -q "Smoke gift" <<<"$html"; then
  pass "receiver page does not contain the gift names"
else
  fail "receiver page contains the gift names"
fi

# The giver's id must not work as a play link: it shows the same not-found page
# as any unknown link and reveals nothing about the profile. (The status is 200
# for unknown play links because loading.tsx streams the page shell before the
# not-found check runs, so the body is what is checked, not the status.)
id_page="$(curl -sS --max-time 30 "$BASE/play/$friend_id" 2>/dev/null || true)"
if grep -qi "page not found" <<<"$id_page" && ! grep -q "Flow Check" <<<"$id_page"; then
  pass "the giver's id is not accepted as a play link and reveals nothing"
else
  fail "the giver's id opened something other than the not-found page"
fi

expect "unknown profile is a 404" 404 "$(status "$BASE/friends/00000000-0000-4000-8000-000000000000")"
expect "malformed profile id is a 404" 404 "$(status "$BASE/friends/not-a-uuid")"
expect "health endpoint" 200 "$(status "$BASE/api/health")"
expect "maintenance endpoint refuses callers without the secret" 401 "$(status "$BASE/api/cron/maintenance")"

# The real maintenance script, using the settings file smoke-local.sh wrote for
# this stack. A dry run changes nothing even if retention were switched on.
smoke_settings="$REPO_DIR/.smoke/stack.env"
if out="$(ENV_FILE="$smoke_settings" "$REPO_DIR/scripts/maintenance.sh" --dry-run 2>&1)" && grep -q '"ok":true' <<<"$out"; then
  pass "scripts/maintenance.sh authenticates and runs (dry run)"
else
  fail "scripts/maintenance.sh did not succeed: $(head -c 200 <<<"$out")"
fi
if CRON_SECRET="not-the-secret" ENV_FILE="$smoke_settings" "$REPO_DIR/scripts/maintenance.sh" --dry-run >/dev/null 2>&1; then
  fail "scripts/maintenance.sh succeeded with a wrong secret"
else
  pass "scripts/maintenance.sh fails when the secret is wrong"
fi

echo
if [ "$failures" -eq 0 ]; then
  echo "all checks passed"
else
  echo "$failures check(s) failed"
  exit 1
fi
