#!/usr/bin/env bash
# Deploy (or roll back) the production stack on the server.
#
#   scripts/deploy.sh <tag>                 build the images as <tag> here, then deploy
#   scripts/deploy.sh --pull <tag>          pull images built elsewhere (CI), then deploy
#   scripts/deploy.sh --rollback <tag>      start an image that is already on this server
#   add --dry-run to print the plan and run nothing
#   add --no-auto-rollback to keep a failed release running for inspection
#
# <tag> names the image version (letters, digits, dot, dash, underscore), for
# example the short git commit: scripts/deploy.sh "$(git rev-parse --short HEAD)".
# Old tags stay on the server as images, which is what makes a rollback one
# command.
#
# What a normal deploy does, in order:
#   1. checks the settings file and the compose file (nothing is touched yet)
#   2. builds (or pulls) the images
#   3. makes sure Postgres and Redis are up
#   4. runs `prisma migrate deploy` as a one-shot job. If it fails, the running
#      app is left exactly as it was and the script stops.
#   5. starts the new app container and waits for /api/health
#   6. if the new app never becomes healthy, puts the previous tag back
#
# Settings (environment, or the settings file for the first two):
#   ENV_FILE        the server-side settings file (default: ../.env.production,
#                   next to the repo checkout, never committed)
#   APP_PORT        loopback port the health check uses (default 3020)
#   COMPOSE_PROJECT_NAME   compose project (default giftclaw-prod)
#   COMPOSE_OVERLAY        an extra compose file to layer on top (tests only)
#
# Database migrations only move forward: a rollback starts the old CODE against
# the new database. Keep each release's migrations compatible with the release
# before it (add columns and tables, do not drop or rename in the same
# release). docs/runbooks/rollback.md has the details.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

DRY_RUN=0
ROLLBACK=0
PULL=0
AUTO_ROLLBACK=1
TAG=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --rollback) ROLLBACK=1 ;;
    --pull) PULL=1 ;;
    --no-auto-rollback) AUTO_ROLLBACK=0 ;;
    -h | --help)
      sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    -*)
      echo "unknown option: $arg" >&2
      exit 2
      ;;
    *) TAG="$arg" ;;
  esac
done

if ! [[ "$TAG" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
  echo "usage: $0 [--dry-run] [--pull | --rollback] [--no-auto-rollback] <tag>   (tag: letters, digits, . _ -)" >&2
  exit 2
fi
if [ "$ROLLBACK" -eq 1 ] && [ "$PULL" -eq 1 ]; then
  echo "use either --pull or --rollback, not both" >&2
  exit 2
fi

ENV_FILE="${ENV_FILE:-$REPO_DIR/../.env.production}"
PROJECT="${COMPOSE_PROJECT_NAME:-giftclaw-prod}"

# One place that knows how to call compose for this stack.
compose() {
  local files=(-f compose.prod.yml)
  [ -n "${COMPOSE_OVERLAY:-}" ] && files+=(-f "$COMPOSE_OVERLAY")
  APP_TAG="$TAG" COMPOSE_PROJECT_NAME="$PROJECT" \
    docker compose --env-file "$ENV_FILE" "${files[@]}" "$@"
}

# Reads one KEY=value line from the settings file without sourcing it, so
# nothing in the file is ever executed.
setting() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | head -n1 | cut -d= -f2- || true
}

APP_PORT="${APP_PORT:-$(setting APP_PORT)}"
APP_PORT="${APP_PORT:-3020}"

if [ "$DRY_RUN" -eq 1 ]; then
  echo "[dry-run] settings file: $ENV_FILE"
  echo "[dry-run] project: $PROJECT, tag: $TAG, health: http://127.0.0.1:${APP_PORT}/api/health"
  if [ "$ROLLBACK" -eq 1 ]; then
    echo "[dry-run] docker compose up -d --no-build --no-deps app"
  else
    [ "$PULL" -eq 1 ] && echo "[dry-run] docker compose pull app migrate" || echo "[dry-run] docker compose build app migrate"
    echo "[dry-run] docker compose up -d db redis"
    echo "[dry-run] docker compose run --rm migrate"
    echo "[dry-run] docker compose up -d --no-build app"
  fi
  exit 0
fi

[ -r "$ENV_FILE" ] || { echo "cannot read $ENV_FILE (create it on the server first: docs/runbooks/first-time-setup.md)" >&2; exit 1; }

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

wait_healthy() {
  for _ in $(seq 1 45); do
    if curl -fs "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

previous="$(docker inspect --format '{{.Config.Image}}' "${PROJECT}-app-1" 2>/dev/null || true)"
previous_tag="${previous##*:}"
log "currently running: ${previous:-nothing}"

start_tag() {
  # Starts only the app container from an image that is already local.
  # `local TAG` is seen by compose(), which reads TAG.
  local TAG="$1"
  compose up -d --no-build --no-deps app
}

# 1. checks that touch nothing
if [ "$ROLLBACK" -eq 0 ]; then
  for key in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD GEMINI_API_KEY CRON_SECRET NEXT_PUBLIC_APP_URL; do
    value="$(setting "$key")"
    if [ -z "$value" ] || [[ "$value" == replace-with* ]]; then
      echo "ERROR: $key is missing or still a placeholder in $ENV_FILE" >&2
      exit 1
    fi
  done
fi
compose config -q
log "settings and compose file look valid"

if [ "$ROLLBACK" -eq 1 ]; then
  log "rolling back to tag $TAG (no build, no migration)"
  start_tag "$TAG"
  if wait_healthy; then
    log "healthy: tag $TAG is serving"
    exit 0
  fi
  echo "ERROR: /api/health did not answer within 90 seconds after the rollback" >&2
  exit 1
fi

# 2. build or pull
if [ "$PULL" -eq 1 ]; then
  log "pulling images for tag $TAG"
  if ! compose pull app migrate; then
    echo "ERROR: could not download the images for tag $TAG. The running app was not touched." >&2
    echo "Check that CI finished for this commit and that IMAGE_REPO is set: docs/runbooks/deploy.md" >&2
    exit 1
  fi
else
  log "building images for tag $TAG (a few minutes; needs about 2 GB of free memory)"
  compose build app migrate
fi

# 3 + 4. database services, then migrations, before the running app is touched
log "making sure Postgres and Redis are up"
compose up -d --wait db redis
log "running database migrations"
if ! compose run --rm migrate; then
  echo "ERROR: the migration failed. The running app was not touched." >&2
  [ -n "$previous" ] && echo "Nothing to roll back. Fix the migration, then deploy again." >&2
  exit 1
fi

# 5. start the new app
log "starting the app, tag $TAG"
compose up -d --no-build --no-deps --remove-orphans app

if wait_healthy; then
  log "healthy: tag $TAG is serving"
  [ -n "$previous_tag" ] && [ "$previous_tag" != "$TAG" ] && log "to roll back: scripts/deploy.sh --rollback $previous_tag"
  exit 0
fi

# 6. the new release never became healthy
echo "ERROR: /api/health did not answer within 90 seconds for tag $TAG" >&2
echo "last log lines of the app:" >&2
docker logs --tail 20 "${PROJECT}-app-1" >&2 || true
if [ "$AUTO_ROLLBACK" -eq 1 ] && [ -n "$previous_tag" ] && [ "$previous_tag" != "$TAG" ]; then
  log "putting the previous tag back: $previous_tag"
  start_tag "$previous_tag"
  if wait_healthy; then
    log "rolled back: tag $previous_tag is serving again"
  else
    echo "ERROR: the previous tag did not become healthy either. Check: docker logs ${PROJECT}-app-1" >&2
  fi
fi
exit 1
