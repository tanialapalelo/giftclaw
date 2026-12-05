#!/usr/bin/env bash
# Checks a deployed site from the outside and prints PASS or FAIL per check.
# Exits non-zero if any check fails.
#
#   scripts/verify-deploy.sh <hostname>            through public DNS (after the DNS switch)
#   scripts/verify-deploy.sh <hostname> --direct   from the server itself, before DNS points here
#
# --direct tells curl to connect to this machine (127.0.0.1) for the hostname
# and to accept the Cloudflare Origin certificate, which only Cloudflare
# trusts. Use it for the direct test in docs/runbooks/dns-cloudflare.md.
#
# The checks only read: no profile is created, nothing is changed.
set -uo pipefail

HOST="${1:-}"
DIRECT=0
[ "${2:-}" = "--direct" ] && DIRECT=1
if ! [[ "$HOST" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]]; then
  echo "usage: $0 <hostname> [--direct]" >&2
  exit 2
fi

CURL=(curl -sS --max-time 20)
if [ "$DIRECT" -eq 1 ]; then
  CURL+=(-k --resolve "$HOST:443:127.0.0.1" --resolve "$HOST:80:127.0.0.1")
fi

failures=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }

status() { "${CURL[@]}" -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || echo 000; }
headers() { "${CURL[@]}" -D - -o /dev/null "$@" 2>/dev/null | tr -d '\r'; }

expect_status() {
  local label="$1" want="$2"
  shift 2
  local got
  got="$(status "$@")"
  if [ "$got" = "$want" ]; then pass "$label ($got)"; else fail "$label: expected $want, got $got"; fi
}

expect_header() {
  local label="$1" pattern="$2" block="$3"
  if grep -Eiq "$pattern" <<<"$block"; then pass "$label"; else fail "$label (no match for: $pattern)"; fi
}

expect_no_header() {
  local label="$1" pattern="$2" block="$3"
  if grep -Eiq "$pattern" <<<"$block"; then fail "$label (found: $pattern)"; else pass "$label"; fi
}

expect_status "home page answers" 200 "https://$HOST/"
expect_status "health endpoint answers" 200 "https://$HOST/api/health"

health="$("${CURL[@]}" "https://$HOST/api/health" 2>/dev/null || true)"
if grep -Eq '"status":"(ok|degraded)"' <<<"$health"; then pass "health reports ok or degraded"; else fail "health body is not ok/degraded: $health"; fi
if grep -Eq '"status":"degraded"' <<<"$health"; then echo "WARN  Redis is down: rate limits are per-process only"; fi

h="$(headers "https://$HOST/")"
expect_header "HSTS is set" '^strict-transport-security: .*max-age=' "$h"
expect_header "nosniff is set" '^x-content-type-options: nosniff' "$h"
expect_header "framing is denied" '^x-frame-options: DENY' "$h"
expect_header "referrer policy is no-referrer" '^referrer-policy: no-referrer' "$h"
expect_header "a CSP is present" '^content-security-policy(-report-only)?: ' "$h"
expect_no_header "X-Powered-By is hidden" '^x-powered-by:' "$h"
expect_no_header "nginx version is hidden" '^server: nginx/' "$h"

expect_status "maintenance endpoint is not public" 404 "https://$HOST/api/cron/maintenance"
expect_status "image optimizer is not public" 404 "https://$HOST/_next/image?url=%2Ficon.svg&w=64&q=75"
expect_status "unknown profile is a 404" 404 "https://$HOST/friends/00000000-0000-4000-8000-000000000000"
expect_status "malformed profile id is a 404" 404 "https://$HOST/friends/not-a-uuid"

redirect="$(status "http://$HOST/")"
if [ "$redirect" = "301" ] || [ "$redirect" = "308" ]; then pass "http redirects to https ($redirect)"; else fail "http redirect: expected 301, got $redirect"; fi

echo
if [ "$failures" -eq 0 ]; then
  echo "all checks passed"
else
  echo "$failures check(s) failed"
  exit 1
fi
