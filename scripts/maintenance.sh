#!/usr/bin/env bash
# Daily housekeeping: calls the app's maintenance endpoint on the loopback
# port. Run by the giftclaw-maintenance systemd timer (deploy/systemd), or by
# hand:
#
#   scripts/maintenance.sh            run it
#   scripts/maintenance.sh --dry-run  ask what retention WOULD delete, delete nothing
#
# Today the endpoint does one thing: the optional data retention purge, which
# does nothing unless RETENTION_DAYS is set (docs/runbooks/retention.md).
#
# Settings: ENV_FILE is the server-side settings file (default ../.env.production
# next to the repo checkout). CRON_SECRET and APP_PORT are read from it as plain
# text, never sourced. The secret is handed to curl on stdin, so it never
# appears in a process list.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_DIR/../.env.production}"

QUERY=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) QUERY="?dryRun=1" ;;
    -h | --help)
      sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

[ -r "$ENV_FILE" ] || { echo "cannot read $ENV_FILE" >&2; exit 1; }

setting() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | head -n1 | cut -d= -f2- || true
}

secret="${CRON_SECRET:-$(setting CRON_SECRET)}"
port="${APP_PORT:-$(setting APP_PORT)}"
port="${port:-3020}"
[ -n "$secret" ] || { echo "CRON_SECRET is not set in $ENV_FILE" >&2; exit 1; }

# --config - reads curl options from stdin: the header stays off the command line.
printf 'header = "Authorization: Bearer %s"\n' "$secret" |
  curl -fsS --max-time 60 --config - "http://127.0.0.1:${port}/api/cron/maintenance${QUERY}"
echo
