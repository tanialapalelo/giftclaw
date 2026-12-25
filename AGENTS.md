<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes. APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

## How this project runs

Production is self-hosted: a Docker Compose stack (`compose.prod.yml`: app, Postgres, Redis, a one-shot migration job) behind nginx and Cloudflare. Step-by-step guides live in `docs/runbooks/` (start at its README). CI publishes images to GHCR from `main`; `scripts/deploy.sh --pull` deploys them and rolls back; `scripts/smoke-local.sh up` runs the whole stack locally with a fake Gemini, and `tests/smoke/flows.sh` checks it. The commands for tests, shell lint and the backup/nginx tests are in `package.json` scripts.

## Sharp edges

- **Do not taint ids with `taintUniqueValue`.** React's registry is process-wide and keyed by value, so tainting the giver's friend id also broke the giver's own pages (HTTP 500 right after a receiver opened the play link). Keep private ids out of receiver pages by what the receiver code selects, and run `tests/smoke/flows.sh` after touching `app/play` or `lib/actions`.
- **A new setting must be added in three places:** `.env.production.example`, the explicit `environment` list in `compose.prod.yml` (containers get only what is listed, there is no `env_file`), and `lib/env.ts` if it is required. `NEXT_PUBLIC_*` values are baked in at build time, so they are Docker build args, not runtime settings.
- **Migrations only move forward, and a rollback runs the old code on the new schema.** Each release must keep working with the one before it. Data migrations must tolerate messy legacy rows (see the two newest migrations and `tests/scripts/run.sh`).
- **Logs and error reports must stay free of personal data.** Log through `lib/logger.ts`; scrubbing rules are in `lib/privacy.ts`. Never log request bodies, profile ids, or database error text.
- **nginx regexes that contain braces must be quoted.** Validate any change to `deploy/nginx/` with `tests/nginx/check.sh --config-only`.
- **Never run `docker compose down -v` against the production project.** The `-v` deletes the database volume.
- **Open product decisions** (what the receiver is sent, what goes to Gemini, how long data is kept) are in `docs/runbooks/open-decisions.md`. Do not change that behavior without a decision; retention stays off by default.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
