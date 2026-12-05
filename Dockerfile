# syntax=docker/dockerfile:1.7
#
# Production image for GiftClaw. Four stages:
#   deps     installs dependencies (cached while the lockfile is unchanged)
#   builder  runs `next build` (needs the public build arguments below)
#   tools    deps plus the Prisma schema and migrations: the one-shot
#            `prisma migrate deploy` job in compose.prod.yml
#   runner   the small image that runs the app: standalone output, non-root
#
# Build-time values are PUBLIC settings that end up inside the compiled pages.
# No secret is ever a build argument: secrets reach the running container
# only through the environment (compose.prod.yml), never an image layer.
ARG NODE_IMAGE=node:24.22.3-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.17.1

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --ignore-scripts: the root postinstall runs `prisma generate`, which needs
# the schema. The builder stage generates the client after copying the source.
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

FROM base AS builder
WORKDIR /app
# The public address of the site (metadata, share links). Required.
ARG NEXT_PUBLIC_APP_URL
# Optional browser error reporting. Empty means off.
ARG NEXT_PUBLIC_SENTRY_DSN=
# "1" turns on Vercel Analytics, which only works on Vercel. Empty means off.
ARG NEXT_PUBLIC_VERCEL_ANALYTICS=
# Set to 1 to ship the CSP as report-only instead of enforcing it.
ARG CSP_REPORT_ONLY=
# Names this build so open browser tabs reload cleanly after a deploy.
ARG DEPLOYMENT_ID=
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_VERCEL_ANALYTICS=$NEXT_PUBLIC_VERCEL_ANALYTICS \
    CSP_REPORT_ONLY=$CSP_REPORT_ONLY \
    DEPLOYMENT_ID=$DEPLOYMENT_ID
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN test -n "$NEXT_PUBLIC_APP_URL" || (echo "NEXT_PUBLIC_APP_URL build arg is required" >&2 && exit 1)
RUN pnpm exec prisma generate
# `next build` evaluates route modules while collecting page data, and some of
# them read these settings at import time. They are inline placeholders for
# that step only: they are not stored in the image and nothing connects.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    GEMINI_API_KEY=build-placeholder \
    NODE_OPTIONS=--max-old-space-size=1536 \
    pnpm build

# Runs database migrations, then exits. Not part of the running app. It is
# deliberately NOT built from `deps`: that tree carries every dev tool (about
# 2 GB). deploy/migrate has its own tiny, locked manifest with just the Prisma
# CLI, pinned to the same version as the app (a unit test checks they match).
FROM ${NODE_IMAGE} AS tools
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY deploy/migrate/package.json deploy/migrate/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY prisma ./prisma
COPY prisma.config.ts ./
# Fetch Prisma's schema engine now, while the build has network, so the
# one-shot job on the internal Docker network never needs to download it.
RUN npx prisma --version
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# `node` is the image's built-in unprivileged user (uid 1000): the app never
# runs as root.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
