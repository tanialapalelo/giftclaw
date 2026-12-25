# GiftClaw

> Eight gift ideas in a claw machine. They grab three, you find out what to buy.

Describe a friend, get eight gift ideas, and send them a claw machine to play. They only see clues; you see the real gift behind each grab.

![GiftClaw Banner](public/og-image.png)

[![CI](https://github.com/tanialapalelo/giftclaw/actions/workflows/ci.yml/badge.svg)](https://github.com/tanialapalelo/giftclaw/actions/workflows/ci.yml)

---

## ✨ Features

- **AI Gift Suggestions**: Gemini 2.5 Flash generates 8 personalized gifts with unique per-gift emoji, based on interests, hobbies, budget, and dislikes
- **Claw Machine Game**: Interactive arcade-style claw machine; move with the buttons (hold to keep moving) or arrow keys, press Grab or Space. The claw carries the actual box to the chute
- **Clues**: Each grab reveals a mood-based clue (not the gift name); receiver gets 3 grabs in total, across sessions
- **Grab History**: All grabs are persisted per session; gift giver sees exactly what was grabbed and what to buy
- **Edit Profile**: Gift giver can update the friend profile and set a link expiry date; editing clears cached AI results to regenerate fresh suggestions
- **Privacy by Design**: Budget and notes are never exposed to the receiver, and the play page receives only the friend's name, interests, and hobbies (never the private id). Of each gift the receiver's browser gets only an emoji and a clue, never the name, reason or price. Two separate UUIDs: private `/friends/[id]` and shareable `/play/[shareToken]`
- **4 Themes**: Bold & Cool, Soft & Elegant, Cute & Playful, Classic Arcade. Colors live in `app/globals.css` under `[data-cabinet]`; each has its own pixel art scene, drawn by `scripts/draw-scenes.py`
- **Smart Caching**: AI results cached in DB; no redundant API calls for the same profile
- **Rate Limiting**: Per-action Redis sliding-window limits per visitor on gift generation, profile create/update, and game grabs/history, plus a global hourly ceiling on AI calls; see `lib/rate-limit.ts`
- **Observability**: Structured JSON logs with ids, emails, and addresses removed; Sentry error tracking and Vercel Analytics are optional and off unless configured
- **Self-hosted**: Runs as a Docker Compose stack (app, Postgres, Redis) behind nginx and Cloudflare, with nightly backups, one-command deploys and rollbacks; see [docs/runbooks](docs/runbooks/README.md)
- **Recent Profiles**: localStorage remembers your last 5 profiles, no login required

---

## 🛠️ Tech Stack

| Layer          | Technology                                                |
| -------------- | --------------------------------------------------------- |
| Framework      | [Next.js 16](https://nextjs.org) (App Router, Turbopack)  |
| Language       | TypeScript (strict)                                       |
| Styling        | Tailwind CSS v4                                           |
| Database       | PostgreSQL 17 (private container, nightly backups to R2)  |
| ORM            | [Prisma 7](https://prisma.io)                             |
| AI             | [Google Gemini 2.5 Flash](https://ai.google.dev)          |
| Rate Limiting  | Redis 7 (private container)                               |
| Error Tracking | [Sentry](https://sentry.io) (optional, off by default)    |
| Analytics      | Vercel Analytics (optional, off by default)               |
| Testing        | Vitest (unit) + Playwright (e2e) + script and nginx tests |
| CI             | GitHub Actions                                            |
| Deployment     | Docker Compose + nginx on a VPS, behind Cloudflare        |

---

## 🚀 Getting Started

### Prerequisites

- Node.js 24 (the version production runs)
- pnpm
- A PostgreSQL database (a local container is fine)
- Google AI Studio API key
- Redis (optional for development: without it, rate limits are kept in memory)

### 1. Clone & Install

```bash
git clone https://github.com/tanialapalelo/giftclaw.git
cd giftclaw
pnpm install
```

### 2. Environment Variables

Copy `.env.example` to `.env` and fill in the values. Every setting is
explained in the file. For development you only need a database and a Gemini
key:

```bash
cp .env.example .env
```

The production stack reads a different file, `.env.production.example`, described in
[docs/runbooks/first-time-setup.md](docs/runbooks/first-time-setup.md).

### 3. Database Setup

```bash
pnpm prisma generate
pnpm prisma migrate deploy
```

### 4. Run Development Server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) 🎉

---

## 🚢 Running in Production

GiftClaw is meant to run on its own server as a Docker Compose stack:

```
visitor → Cloudflare → nginx (TLS, limits) → app on 127.0.0.1 → Postgres + Redis (private network)
```

- `Dockerfile` builds a small non-root image; `compose.prod.yml` defines the app,
  Postgres, Redis and the one-shot migration job. Nothing but nginx is exposed to
  the internet, and no secret is baked into an image.
- `scripts/deploy.sh <tag>` builds, migrates, starts the new version, waits for
  `/api/health`, and rolls back on its own if the new version is unhealthy.
  `scripts/deploy.sh --rollback <tag>` goes back in seconds.
- `deploy/nginx/` is the nginx site, `deploy/systemd/` has the backup and
  housekeeping timers, and `scripts/` has backup, restore, restore drill and the
  Supabase export.
- **Try the whole stack on your own machine** (needs Docker, no real API key):

  ```bash
  scripts/smoke-local.sh up        # builds, migrates, starts on http://127.0.0.1:3020
  tests/smoke/flows.sh             # page-level checks against it
  scripts/smoke-local.sh down      # stops it and deletes its data
  ```

Step-by-step guides (first-time setup, Cloudflare, deploy, rollback, backup,
restore, moving data from Supabase, retention, open decisions, residual risks) are
in [docs/runbooks](docs/runbooks/README.md).

---

## 📁 Project Structure

```
giftclaw/
├── app/
│   ├── layout.tsx                  # Root layout: fonts, SEO metadata, analytics
│   ├── page.tsx                    # Landing page + recent profiles
│   ├── not-found.tsx               # Global 404
│   ├── global-error.tsx            # Global Sentry error boundary
│   ├── friends/
│   │   ├── new/page.tsx            # Create friend profile form
│   │   └── [id]/
│   │       ├── page.tsx            # Friend profile + share link (gift giver only)
│   │       ├── edit/page.tsx       # Edit friend profile
│   │       ├── error.tsx
│   │       └── gifts/page.tsx      # AI gift suggestions preview (gift giver only)
│   └── play/
│       └── [shareToken]/
│           └── page.tsx            # Claw machine: receiver link, no sensitive data
├── components/
│   ├── claw-machine/
│   │   ├── claw-game.tsx           # Main game orchestrator (client)
│   │   ├── claw.tsx                # Animated claw component
│   │   ├── cabinet.tsx             # Arcade cabinet, status line and controls
│   │   ├── stage.tsx               # Inside of the machine: pile, claw, chute
│   │   ├── prize-box.tsx           # Prize box with per-gift emoji
│   │   └── reveal-dialog.tsx       # The clue shown after a grab
│   ├── grab-history.tsx            # All grabbed vibes list
│   ├── play-client.tsx             # Play page client wrapper
│   ├── friend-form.tsx             # Create/edit friend profile form
│   ├── copy-link-button.tsx        # Copy /play/[shareToken] to clipboard
│   ├── hero-machine.tsx            # Playable demo on the start page
│   ├── play-intro.tsx              # Welcome screen for the receiver
│   ├── clawbot.tsx                 # Pixel mascot
│   ├── recent-profiles.tsx         # localStorage recent profiles
│   └── ui/                         # Shared UI primitives (Button, Panel, Notice)
├── hooks/
│   └── use-claw-machine.ts         # Claw state machine, tested in tests/unit/hooks
├── lib/
│   ├── actions/
│   │   ├── friend.ts               # Friend CRUD server actions
│   │   ├── game.ts                 # Game result server actions
│   │   └── gift.ts                 # AI gift suggestions + caching + rate limit
│   ├── constants.ts                # MAX_ATTEMPTS and other game constants
│   ├── gemini.ts                   # Google Gemini AI client + structured schema
│   ├── prisma.ts                   # Prisma client singleton
│   ├── env.ts                      # Production settings check at startup
│   ├── health.ts                   # Health check behind /api/health
│   ├── logger.ts                   # Structured JSON logs (ids, emails, IPs removed)
│   ├── privacy.ts                  # Scrubbing shared by logs and error reports
│   ├── rate-limit.ts               # Redis sliding-window rate limiter (memory fallback)
│   ├── retention.ts                # Optional deletion of old profiles (off by default)
│   ├── themes.ts                   # Theme definitions (4 themes)
│   ├── utils.ts                    # isValidUUID + shared utilities
│   ├── validations.ts              # Zod schemas with honeypot + sanitization
│   └── vibe.ts                     # Category → emoji/tagline/mood-tags mapping
├── prisma/
│   ├── schema.prisma               # Friend, GiftSuggestion, GameResult models
│   └── migrations/
├── Dockerfile                      # Production image (app and migration tools)
├── compose.prod.yml                # Production stack: app, Postgres, Redis, migrations
├── db/init/                        # Creates the app's database user on first start
├── deploy/
│   ├── nginx/                      # nginx site for the server
│   ├── systemd/                    # Backup and housekeeping timers
│   └── migrate/                    # Pinned tools that run `prisma migrate deploy`
├── scripts/                        # deploy, backup, restore, Supabase export, checks
├── docs/runbooks/                  # Step-by-step guides for running it
├── tests/
│   ├── unit/                       # Vitest unit tests
│   ├── e2e/                        # Playwright end-to-end tests
│   ├── scripts/                    # Backup and restore tests against a real Postgres
│   ├── nginx/                      # nginx config tests on nginx 1.24
│   └── smoke/                      # Local rehearsal helpers and page-level checks
└── types/
    └── index.ts                    # FriendProfile, GiftSuggestion, GiftAnalysisResult
```

---

## 🎮 How It Works

```
1. Gift giver fills friend profile form
   → Name, interests, hobbies, dislikes, budget, optional expiry date, theme

2. Server Action validates (Zod) + saves to PostgreSQL
   → Two UUIDs generated: id (private) + shareToken (shareable)

3. Gift giver visits /friends/[id]
   → Sees full profile including budget & notes
   → Previews AI suggestions at /friends/[id]/gifts
   → Copies /play/[shareToken] to share with friend
   → Can edit profile at any time (clears AI cache for fresh suggestions)

4. Receiver opens /play/[shareToken]
   → Sees the name + claw machine; budget and notes are never sent
     (gift details are in the page data for the game, an open decision)
   → Moves claw with ◀ ▶ or arrow keys, grabs with GRAB or Space
   → Claw drops to the visual box position → lifts → drops through chute
   → Reveal panel shows a mood-based vibe clue (not the gift name)
   → Up to 3 grab attempts across sessions; each gift can only be grabbed
     once, so picks stay distinct (receiver can also stop early once happy)

5. Gift giver sees results on /friends/[id]
   → Exact gift names + price ranges for each grab
   → "GIFT TO BUY" section shows what to purchase

6. AI generation (lazy, on first visit):
   → Rate limit check (5 req/min/visitor for this action, plus a global hourly ceiling, via a Redis sliding window)
   → Gemini 2.5 Flash generates 8 gifts with unique emoji per gift
   → Result cached in DB, subsequent visits served from cache
```

---

## 🔒 Privacy & Security

- **Two-UUID model**: `id` (private, gift giver only) and `shareToken` (receiver link). The play page resolves everything by `shareToken` on the server and never sends the private `id` to the receiver, so the receiver cannot reach the giver dashboard. This holds because the receiver's code never selects the id, the share-token row is blocked from being passed to browser code (React's object-reference taint), and `tests/smoke/flows.sh` checks the receiver's HTML for the id. The id itself is deliberately not tainted: React's unique-value taint is process-wide and made the giver's own page fail after a receiver visit.
- **Field-level select**: `getFriendByShareToken` returns only `name`, `theme`, `shareToken`, `interests`, `hobbies`, `validUntil` (no `id`); budget and notes never leave the server for receiver requests.
- **Rate limiting**: Each mutating action has its own per-visitor Redis sliding-window limit (limits live in `lib/rate-limit.ts`); Gemini generation is the tightest at 5 per minute, with a global hourly ceiling on top. If Redis is unavailable the limiter falls back to per-process counters (weaker, not off) and `/api/health` reports `degraded`. nginx adds a coarser limit in front.
- **Request hardening**: Server Action bodies are capped at 64 KB (nginx at 256 KB) and `validUntil` must be a valid `YYYY-MM-DD` date.
- **Security headers**: Every response carries `nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and a restrictive `Permissions-Policy`; `X-Powered-By` is off, and nginx adds HSTS. A Content-Security-Policy is enforced in production builds (set `CSP_REPORT_ONLY=1` at build time to ship it report-only), and `/friends/*` pages are `noindex, nofollow`. Policy lives in `lib/security-headers.ts`.
- **Private logs**: Logs and error reports remove profile ids, emails, IP addresses, and database error text, and never include request bodies. The nginx access log hides ids and the end of each address.
- **Known gaps**: What is not covered, and the product decisions (receiver data scope, AI privacy, retention), are listed in [docs/runbooks/security.md](docs/runbooks/security.md) and [docs/runbooks/open-decisions.md](docs/runbooks/open-decisions.md).
- **Input sanitization**: Zod schema trims whitespace and strips HTML tags on all string inputs server-side.
- **Honeypot field**: Hidden `_honeypot` field in the create form; non-empty value rejects the submission silently.
- **UUID guard**: All `[id]` and `[shareToken]` routes validate format before hitting the DB.
- **Link expiry**: Gift giver can set a `validUntil` date; a link stays open through the end of that calendar day (UTC), then shows a locked screen. Game results are saved server-side and rejected for expired links (see `lib/link-expiry.ts`).

---

## 🧪 Testing

```bash
# Unit tests (Vitest)
pnpm test

# Unit tests with coverage
pnpm test:coverage

# E2E tests (Playwright): requires dev server running
pnpm test:e2e

# E2E with UI
pnpm test:e2e:ui

# Shell scripts (needs shellcheck)
pnpm lint:shell

# Backup, restore, restore drill and Supabase export against a throwaway
# Postgres in Docker (needs Docker)
pnpm test:scripts

# nginx site: parse the config only, or the full check against the local
# rehearsal stack (scripts/smoke-local.sh up)
tests/nginx/check.sh --config-only
pnpm test:nginx

# Page-level checks against the local rehearsal stack
pnpm test:smoke
```

The rate limiter's tests against a real Redis run when `TEST_REDIS_URL` is set
(CI sets it); otherwise they are skipped.

---

## 🤝 Contributing

This project follows a **PR-based workflow**. Direct pushes to `main` are not recommended.

```bash
# 1. Create a feature branch
git checkout -b feat/your-feature

# 2. Make changes, then commit
git add -A
git commit -m "feat: description of change"

# 3. Push the branch
git push origin feat/your-feature

# 4. Open a Pull Request on GitHub → CI runs automatically
#    (type-check + lint + unit tests + build, production images,
#    shell scripts, and the backup/restore tests)

# 5. Merge via "Squash and merge" for a clean main history
```

**Recommended branch protection rules** for `main` (GitHub → Settings → Branches):

- ✅ Require a pull request before merging
- ✅ Require status checks: `quality`, `build`, `docker`, and `scripts`
- ✅ Require branches to be up to date before merging

---

## 🎨 Themes

| Theme             | Vibe             | Colors                |
| ----------------- | ---------------- | --------------------- |
| ✨ Soft & Elegant | Pastel, romantic | Pink, rose            |
| ⚡ Bold & Cool    | Dark, cyberpunk  | Dark slate, cyan neon |
| 🧸 Cute & Playful | Fun, colorful    | Purple, fuchsia       |
| 🎪 Classic Arcade | Retro, nostalgic | Dark, yellow neon     |

---

## 📝 License

MIT: feel free to fork and build your own version!

---

<p align="center">Built with ❤️ for gifting season</p>
