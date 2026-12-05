#!/usr/bin/env bash
# shellcheck disable=SC2016  # single quotes are intentional: the inner shell expands the variables
# Tests deploy/nginx/giftclaw.conf.example against a real nginx 1.24 (the
# version in Ubuntu 24.04), in front of the local rehearsal app.
#
#   scripts/smoke-local.sh up      # the app this test puts nginx in front of
#   tests/nginx/check.sh
#   tests/nginx/check.sh --config-only   # just parse the config (no stack needed; used in CI)
#
# What it does: starts an nginx container on the rehearsal stack's private
# Docker network (no host port is opened), points the site's upstream at the
# app container, and sends requests from inside the nginx container. It checks
# the config parses, the headers, the closed paths, the HTTPS redirect, gzip,
# the body size limit, the rate limit, and the privacy of the access log. It
# also checks the real-address rule both ways: a forged CF-Connecting-IP is
# ignored from an address that is not a Cloudflare range, and honoured from one
# that is. The container and its temporary files are removed at the end.
#
#   NGINX_IMAGE   the image to test with (default nginx:1.24.0)
#   SMOKE_NETWORK the rehearsal network (default giftclaw-smoke_public)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NGINX_IMAGE="${NGINX_IMAGE:-nginx:1.24.0}"
NETWORK="${SMOKE_NETWORK:-giftclaw-smoke_public}"
NAME="giftclaw-nginx-check"
HOST="giftclaw.madebytl.com"

failures=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failures=$((failures + 1)); }
check() { # check <label> <command...>: pass when the command succeeds
  local label="$1"
  shift
  if "$@"; then pass "$label"; else fail "$label"; fi
}

CONFIG_ONLY=0
case "${1:-}" in
  --config-only) CONFIG_ONLY=1 ;;
  "") ;;
  *)
    echo "usage: $0 [--config-only]" >&2
    exit 2
    ;;
esac

if [ "$CONFIG_ONLY" -eq 0 ]; then
  docker network inspect "$NETWORK" >/dev/null 2>&1 || {
    echo "network $NETWORK not found. Start the rehearsal stack first: scripts/smoke-local.sh up" >&2
    exit 1
  }
fi

work="$(mktemp -d)"
cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

mkdir -p "$work/ssl" "$work/snippets" "$work/conf.d"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$HOST" \
  -keyout "$work/ssl/origin.key" -out "$work/ssl/origin.pem" 2>/dev/null || {
  echo "could not create a test certificate" >&2
  exit 1
}
chmod 644 "$work/ssl/origin.key" # the container's nginx user must read it; this key is thrown away

# Phase 1: no trusted ranges, like a request that does not come from Cloudflare.
printf 'real_ip_header CF-Connecting-IP;\n' >"$work/snippets/cloudflare-realip.conf"

if [ "$CONFIG_ONLY" -eq 1 ]; then
  # The file exactly as shipped, parsed by the real nginx. Nothing is started.
  cp "$REPO_DIR/deploy/nginx/giftclaw.conf.example" "$work/conf.d/giftclaw.conf"
  if docker run --rm \
    -v "$work/conf.d/giftclaw.conf:/etc/nginx/conf.d/giftclaw.conf:ro" \
    -v "$work/ssl:/etc/nginx/ssl/giftclaw:ro" \
    -v "$work/snippets:/etc/nginx/snippets:ro" \
    "$NGINX_IMAGE" nginx -t; then
    pass "the shipped config passes nginx -t"
    exit 0
  fi
  fail "the shipped config does not pass nginx -t"
  exit 1
fi

# Only the upstream address changes: on the rehearsal network the app is "app:3000".
sed 's#server 127.0.0.1:3020;#server app:3000;#' "$REPO_DIR/deploy/nginx/giftclaw.conf.example" >"$work/conf.d/giftclaw.conf"

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --network "$NETWORK" \
  -v "$work/conf.d/giftclaw.conf:/etc/nginx/conf.d/giftclaw.conf:ro" \
  -v "$work/ssl:/etc/nginx/ssl/giftclaw:ro" \
  -v "$work/snippets:/etc/nginx/snippets:ro" \
  "$NGINX_IMAGE" >/dev/null || {
  echo "could not start nginx" >&2
  exit 1
}
sleep 2

in_nginx() { docker exec "$NAME" "$@"; }
# curl from inside the container: connects to itself, sends the real host name.
hcurl() { in_nginx curl -sk --max-time 20 --resolve "$HOST:443:127.0.0.1" --resolve "$HOST:80:127.0.0.1" "$@"; }

# Stop here, with nginx's own message, if it did not start or the config is bad.
# Without this, checks that assert something is ABSENT would pass on empty output.
if [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" != true ]; then
  echo "nginx did not start. Its output:" >&2
  docker logs "$NAME" 2>&1 | tail -20 >&2
  exit 1
fi
if ! in_nginx nginx -t 2>"$work/nginx-t.txt"; then
  echo "nginx -t failed:" >&2
  cat "$work/nginx-t.txt" >&2
  exit 1
fi
pass "the config passes nginx -t"

home_headers="$(hcurl -D - -o /dev/null "https://$HOST/" | tr -d '\r')"
[ -n "$home_headers" ] || { echo "no response from nginx for the home page" >&2; exit 1; }
count() { grep -ci "^$1:" <<<"$home_headers"; }
check "home page answers 200" grep -q '^HTTP/[0-9.]* 200' <<<"$home_headers"
check "HSTS is set once, without includeSubDomains" bash -c '[ "$(grep -ci "^strict-transport-security:" <<<"$1")" = 1 ] && ! grep -qi "includeSubDomains" <<<"$1"' _ "$home_headers"
for h in x-content-type-options x-frame-options referrer-policy; do
  n="$(count "$h")"
  if [ "$n" = 1 ]; then pass "$h appears exactly once"; else fail "$h appears $n times"; fi
done
check "the app's CSP passes through" grep -qi '^content-security-policy:' <<<"$home_headers"
check "the server version is hidden" bash -c '! grep -qi "^server: nginx/" <<<"$1"' _ "$home_headers"
check "X-Powered-By is absent" bash -c '! grep -qi "^x-powered-by:" <<<"$1"' _ "$home_headers"

expect_code() { # expect_code <label> <want> <url>
  local got
  got="$(hcurl -o /dev/null -w '%{http_code}' "$3")"
  if [ "$got" = "$2" ]; then pass "$1 ($got)"; else fail "$1: expected $2, got $got"; fi
}
expect_code "/api/cron/ is closed" 404 "https://$HOST/api/cron/maintenance"
expect_code "the image optimizer is closed" 404 "https://$HOST/_next/image?url=%2Ficon.svg&w=64&q=75"
expect_code "hidden paths are closed" 404 "https://$HOST/.git/config"
expect_code "/api/health is reachable" 200 "https://$HOST/api/health"

redirect="$(hcurl -D - -o /dev/null "http://$HOST/some/path?x=1" | tr -d '\r')"
check "http redirects to the same path on https" bash -c 'grep -q "^HTTP/[0-9.]* 301" <<<"$1" && grep -qi "^location: https://giftclaw.madebytl.com/some/path?x=1" <<<"$1"' _ "$redirect"

css="$(hcurl "https://$HOST/" | grep -o '/_next/static/[^"]*\.css' | head -1)"
check "stylesheets are gzip-compressed" bash -c 'curl_out="$(docker exec "$1" curl -sk --max-time 20 --resolve "$2:443:127.0.0.1" -H "Accept-Encoding: gzip" -D - -o /dev/null "https://$2$3" | tr -d "\r")"; grep -qi "^content-encoding: gzip" <<<"$curl_out"' _ "$NAME" "$HOST" "$css"

# --- the access log ---------------------------------------------------------
uuid="12345678-aaaa-4bbb-8ccc-1234567890ab"
hcurl -o /dev/null "https://$HOST/play/$uuid?a=1" -H "Referer: https://other.example/friends/$uuid" -H "CF-Connecting-IP: 203.0.113.9"
log="$(in_nginx cat /var/log/nginx/giftclaw.access.log)"
line="$(grep '/play/' <<<"$log" | tail -1)"
check "the access log hides the UUID in the path" bash -c 'grep -q "/play/<id>?a=1" <<<"$1" && ! grep -q "$2" <<<"$1"' _ "$line" "$uuid"
check "the access log does not record the Referer" bash -c '[ -n "$1" ] && ! grep -qi "other.example" <<<"$1"' _ "$log"
check "the access log zeroes the end of the address" bash -c 'grep -q "^127\.0\.0\.0 " <<<"$1"' _ "$line"
check "a forged CF-Connecting-IP is ignored when the sender is not Cloudflare" bash -c '[ -n "$1" ] && ! grep -q "203\.0\.113" <<<"$1"' _ "$line"

# --- phase 2: the sender IS a trusted range ------------------------------------
printf 'set_real_ip_from 127.0.0.1;\nreal_ip_header CF-Connecting-IP;\n' >"$work/snippets/cloudflare-realip.conf"
in_nginx nginx -s reload >/dev/null 2>&1
sleep 1
hcurl -o /dev/null "https://$HOST/play/$uuid" -H "CF-Connecting-IP: 203.0.113.9"
line="$(in_nginx cat /var/log/nginx/giftclaw.access.log | grep '/play/' | tail -1)"
check "CF-Connecting-IP is used when the sender is a trusted range" bash -c 'grep -q "^203\.0\.113\.0 " <<<"$1"' _ "$line"

# --- limits (last: they leave this address rate-limited for a few seconds) --------
big="$(in_nginx sh -c "head -c 300000 /dev/zero | curl -sk --max-time 20 --resolve $HOST:443:127.0.0.1 -o /dev/null -w '%{http_code}' --data-binary @- https://$HOST/")"
if [ "$big" = 413 ]; then pass "a 300 KB body is refused (413)"; else fail "a 300 KB body gave '$big'"; fi

codes="$(in_nginx sh -c "for i in \$(seq 1 80); do curl -sk -o /dev/null -w '%{http_code}\n' --resolve $HOST:443:127.0.0.1 -X POST https://$HOST/; done | sort | uniq -c")"
if grep -q ' 429$' <<<"$codes"; then pass "a burst of POSTs is rate limited (429)"; else fail "no 429 in a burst of 80 POSTs: $(tr '\n' ' ' <<<"$codes")"; fi

echo
if [ "$failures" -eq 0 ]; then
  echo "all checks passed"
else
  echo "$failures check(s) failed"
  exit 1
fi
