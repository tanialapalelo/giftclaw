#!/usr/bin/env bash
# Local rehearsal of the production stack on Docker, no server needed. It runs
# the real compose.prod.yml (private Postgres, Redis, migration job, app) with
# a throwaway settings file of random secrets and a fake Gemini API, so you can
# click through the whole app with no real key.
#
#   scripts/smoke-local.sh up [tag]   build, migrate and start on 127.0.0.1:3020
#   scripts/smoke-local.sh down       stop it and delete ALL its data (volumes too)
#
# State lives in ./.smoke (git-ignored). The project is named giftclaw-smoke,
# so it never touches a giftclaw-prod stack on the same machine. Needs Docker.
#
#   SMOKE_PORT   host port (default 3020)
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

STATE_DIR="$REPO_DIR/.smoke"
ENV_FILE="$STATE_DIR/stack.env"
PORT="${SMOKE_PORT:-3020}"
export COMPOSE_PROJECT_NAME=giftclaw-smoke

secret() { openssl rand -hex "${1:-24}"; }

case "${1:-}" in
  up)
    tag="${2:-smoke}"
    mkdir -p "$STATE_DIR"
    chmod 700 "$STATE_DIR"
    if [ ! -f "$ENV_FILE" ]; then
      (
        umask 077
        {
          echo "NEXT_PUBLIC_APP_URL=http://127.0.0.1:$PORT"
          echo "APP_PORT=$PORT"
          echo "IMAGE_REPO=giftclaw"
          echo "POSTGRES_PASSWORD=$(secret)"
          echo "APP_DB_PASSWORD=$(secret)"
          echo "REDIS_PASSWORD=$(secret)"
          echo "GEMINI_API_KEY=fake-key-for-rehearsal"
          echo "CRON_SECRET=$(secret 32)"
        } >"$ENV_FILE"
      )
      echo "wrote throwaway settings to $ENV_FILE"
    fi
    # deploy.sh starts the app with --no-deps, so bring up the fake Gemini
    # API (which only the overlay defines) first.
    APP_TAG="$tag" docker compose --env-file "$ENV_FILE" -f compose.prod.yml \
      -f tests/smoke/compose.smoke.yml up -d fake-gemini
    ENV_FILE="$ENV_FILE" COMPOSE_OVERLAY=tests/smoke/compose.smoke.yml \
      "$REPO_DIR/scripts/deploy.sh" "$tag"
    echo "up: http://127.0.0.1:$PORT"
    ;;
  down)
    if [ -f "$ENV_FILE" ]; then
      APP_TAG=smoke docker compose --env-file "$ENV_FILE" -f compose.prod.yml \
        -f tests/smoke/compose.smoke.yml down -v --remove-orphans
      rm -rf "$STATE_DIR"
      echo "stack removed, data deleted"
    else
      echo "nothing to remove: $ENV_FILE does not exist"
    fi
    ;;
  *)
    echo "usage: $0 up [tag] | down" >&2
    exit 2
    ;;
esac
