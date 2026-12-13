import { isIP } from "node:net";
import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import Redis from "ioredis";
import { headers } from "next/headers";
import { geminiGlobalPerHour } from "@/lib/env";
import { logger } from "@/lib/logger";

// ---------------------------------------------------------------------------
// The limiter abstraction. Server actions only ever see checkRateLimit(); the
// store behind it (Redis in production, memory in dev and tests) is swappable
// through the RateLimiter interface, which keeps the actions unit-testable.
// ---------------------------------------------------------------------------

export type LimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
};

export interface RateLimiter {
  limit(identifier: string): Promise<LimitResult>;
}

// Sliding-window log in a Redis sorted set: one member per allowed request,
// scored by its timestamp. Old members are trimmed, the rest are counted, and
// the whole thing runs as one Lua script so concurrent requests cannot both
// pass on a stale count. Rejected requests are not recorded, so hammering
// does not extend a ban.
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count < limit then
  redis.call('ZADD', key, now, ARGV[4])
  redis.call('PEXPIRE', key, window)
  return {1, limit - count - 1}
end
return {0, 0}
`;

// The one Redis call the limiter needs; a real ioredis client satisfies it.
export type EvalClient = {
  eval(
    script: string,
    numKeys: number,
    ...args: (string | number)[]
  ): Promise<unknown>;
};

export class RedisSlidingWindowLimiter implements RateLimiter {
  constructor(
    private readonly client: EvalClient,
    private readonly prefix: string,
    private readonly tokens: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now
  ) {}

  async limit(identifier: string): Promise<LimitResult> {
    const reply = await this.client.eval(
      SLIDING_WINDOW_LUA,
      1,
      `${this.prefix}:${identifier}`,
      this.now(),
      this.windowMs,
      this.tokens,
      randomUUID()
    );
    if (!Array.isArray(reply) || reply.length < 2) {
      throw new Error("unexpected reply from the rate limit script");
    }
    return {
      success: Number(reply[0]) === 1,
      limit: this.tokens,
      remaining: Number(reply[1]),
    };
  }
}

// Same algorithm, in process memory. Used when no Redis is configured (dev,
// tests) and as the fallback when Redis is unreachable, so an outage degrades
// to a per-process limit instead of no limit at all.
export class MemorySlidingWindowLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly tokens: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now
  ) {}

  async limit(identifier: string): Promise<LimitResult> {
    const now = this.now();
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(identifier) ?? []).filter((t) => t > cutoff);

    if (recent.length >= this.tokens) {
      this.hits.set(identifier, recent);
      return { success: false, limit: this.tokens, remaining: 0 };
    }

    recent.push(now);
    this.hits.set(identifier, recent);
    if (this.hits.size > 10_000) this.sweep(cutoff);
    return {
      success: true,
      limit: this.tokens,
      remaining: this.tokens - recent.length,
    };
  }

  // Bounds memory when many distinct identifiers have passed through.
  private sweep(cutoff: number) {
    for (const [key, times] of this.hits) {
      if (times.every((t) => t <= cutoff)) this.hits.delete(key);
    }
  }
}

// Tries the primary store; on any error, reports it and answers from the
// in-memory fallback.
export class FallbackLimiter implements RateLimiter {
  constructor(
    private readonly primary: RateLimiter | null,
    private readonly fallback: RateLimiter,
    private readonly onPrimaryError: (error: unknown) => void
  ) {}

  async limit(identifier: string): Promise<LimitResult> {
    if (this.primary) {
      try {
        return await this.primary.limit(identifier);
      } catch (error) {
        this.onPrimaryError(error);
      }
    }
    return this.fallback.limit(identifier);
  }
}

// ---------------------------------------------------------------------------
// Redis connection (REDIS_URL). Short timeouts so a dead Redis costs a request
// at most half a second before the in-memory fallback answers.
// ---------------------------------------------------------------------------

let redisClient: Redis | null | undefined;
let lastErrorReport = 0;
const ERROR_REPORT_INTERVAL_MS = 60_000;

// Redis problems are logged (and sent to Sentry) at most once a minute, so an
// outage is visible without flooding the logs.
function reportRedisProblem(error: unknown) {
  const now = Date.now();
  if (now - lastErrorReport < ERROR_REPORT_INTERVAL_MS) return;
  lastErrorReport = now;
  logger.error("rate limiter: redis unavailable, using in-memory fallback", {
    err: error,
  });
  Sentry.captureException(error, { tags: { step: "rate-limit" } });
}

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;

  const url = process.env.REDIS_URL;
  if (!url) {
    redisClient = null;
    return null;
  }

  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    commandTimeout: 500,
    connectTimeout: 1_000,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
  });
  // Without a listener ioredis prints every connection error itself.
  client.on("error", reportRedisProblem);
  redisClient = client;
  return client;
}

// Used by the health check. Resolves true only when Redis answers a PING.
export async function pingRedis(): Promise<boolean> {
  const client = getRedis();
  if (!client) return false;
  try {
    return (await client.ping()) === "PONG";
  } catch {
    return false;
  }
}

export function redisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL);
}

// ---------------------------------------------------------------------------
// The limiters, one per action. Each has its own key prefix, so a burst on
// one action (scripted createFriend calls) cannot eat another one's budget.
// ---------------------------------------------------------------------------

function makeLimiter(
  prefix: string,
  tokens: number,
  windowMs: number
): RateLimiter {
  const redis = getRedis();
  return new FallbackLimiter(
    redis
      ? new RedisSlidingWindowLimiter(
          redis,
          `giftclaw:rl:${prefix}`,
          tokens,
          windowMs
        )
      : null,
    new MemorySlidingWindowLimiter(tokens, windowMs),
    reportRedisProblem
  );
}

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

type Limiters = {
  // Gemini cache miss: the expensive call
  giftSuggestions: RateLimiter;
  createFriend: RateLimiter;
  updateFriend: RateLimiter;
  deleteFriend: RateLimiter;
  saveGameResult: RateLimiter;
  // Also runs on every giver/receiver page render, so keep it generous
  readGameResults: RateLimiter;
};

let limiters: Limiters | undefined;
let globalGeminiLimiter: RateLimiter | null | undefined;

function getLimiters(): Limiters {
  limiters ??= {
    giftSuggestions: makeLimiter("gift-suggestions", 5, MINUTE),
    createFriend: makeLimiter("create-friend", 10, HOUR),
    updateFriend: makeLimiter("update-friend", 30, HOUR),
    deleteFriend: makeLimiter("delete-friend", 10, HOUR),
    saveGameResult: makeLimiter("save-game-result", 20, MINUTE),
    readGameResults: makeLimiter("read-game-results", 60, MINUTE),
  };
  return limiters;
}

export type RateLimitedAction = keyof Limiters;

// Test hook: forget cached limiters and the Redis client.
export function resetRateLimitersForTests() {
  limiters = undefined;
  globalGeminiLimiter = undefined;
  redisClient = undefined;
  lastErrorReport = 0;
}

// ---------------------------------------------------------------------------
// Who is asking. nginx overwrites X-Real-IP and X-Forwarded-For with the
// visitor address it got from Cloudflare (deploy/nginx/giftclaw.conf.example),
// and the app only listens on loopback, so these two headers can be trusted.
// ---------------------------------------------------------------------------

// Expands an IPv6 address into its 8 four-digit groups, or null if malformed.
function expandIPv6(ip: string): string[] | null {
  let addr = ip.split("%")[0];

  const v4 = addr.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    addr =
      addr.slice(0, addr.length - v4[0].length) +
      ((a << 8) | b).toString(16) +
      ":" +
      ((c << 8) | d).toString(16);
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];

  let groups: string[];
  if (halves.length === 1) {
    groups = left;
  } else {
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  }
  if (groups.length !== 8) return null;
  return groups.map((g) => g.padStart(4, "0").toLowerCase());
}

// The rate-limit key for an address. IPv6 visitors are grouped by /64, the
// smallest block a home connection gets, so rotating addresses inside it does
// not dodge the limit. Anything that is not an IP address shares one bucket.
export function rateLimitKey(raw: string | null | undefined): string {
  const value = raw?.trim();
  if (!value || isIP(value) === 0) return "anonymous";

  if (isIP(value) === 4) return value;

  const groups = expandIPv6(value);
  if (!groups) return "anonymous";

  // ::ffff:a.b.c.d is an IPv4 client reaching a dual-stack socket
  const isMappedV4 =
    groups.slice(0, 5).every((g) => g === "0000") && groups[5] === "ffff";
  if (isMappedV4) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

export async function getClientIp(): Promise<string> {
  const headersList = await headers();
  return rateLimitKey(
    headersList.get("x-real-ip") ||
      headersList.get("x-forwarded-for")?.split(",")[0]
  );
}

export type RateLimitResult =
  | { success: true }
  | { success: false; limit: number; remaining: number };

// Checks the per-visitor limit for one action. Never throws and never fails
// open: if Redis is down, FallbackLimiter answers from process memory.
export async function checkRateLimit(
  action: RateLimitedAction
): Promise<RateLimitResult> {
  const key = await getClientIp();
  const { success, limit, remaining } = await getLimiters()[action].limit(key);
  if (success) return { success: true };

  Sentry.addBreadcrumb({
    category: "rate-limit",
    message: `Rate limit hit on ${action}`,
    level: "warning",
  });
  return { success: false, limit, remaining };
}

// One shared bucket for every Gemini generation, whoever asks. Disabled when
// RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR is 0.
export async function checkGeminiGlobalLimit(): Promise<RateLimitResult> {
  if (globalGeminiLimiter === undefined) {
    const perHour = geminiGlobalPerHour();
    globalGeminiLimiter =
      perHour > 0 ? makeLimiter("gemini-global", perHour, HOUR) : null;
  }
  if (!globalGeminiLimiter) return { success: true };

  const { success, limit, remaining } =
    await globalGeminiLimiter.limit("global");
  return success ? { success: true } : { success: false, limit, remaining };
}
