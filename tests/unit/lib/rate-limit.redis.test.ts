// Runs the real Lua script against a real Redis. Skipped unless TEST_REDIS_URL
// points at one (CI starts a Redis service; locally:
//   docker run --rm -p 6390:6379 redis:7-alpine
//   TEST_REDIS_URL=redis://127.0.0.1:6390 pnpm test)
import { afterAll, describe, expect, it } from "vitest";
import Redis from "ioredis";
import { RedisSlidingWindowLimiter } from "@/lib/rate-limit";

const url = process.env.TEST_REDIS_URL;

describe.skipIf(!url)("RedisSlidingWindowLimiter against real Redis", () => {
  const redis = new Redis(url ?? "redis://127.0.0.1:6379", {
    lazyConnect: true,
  });
  const prefix = `giftclaw:test:${Date.now()}`;

  afterAll(async () => {
    const keys = await redis.keys(`${prefix}:*`);
    if (keys.length) await redis.del(...keys);
    redis.disconnect();
  });

  it("allows exactly the limit, then refuses, across concurrent callers", async () => {
    const limiter = new RedisSlidingWindowLimiter(redis, prefix, 5, 60_000);

    const results = await Promise.all(
      Array.from({ length: 12 }, () => limiter.limit("concurrent"))
    );

    expect(results.filter((r) => r.success)).toHaveLength(5);
    expect(results.filter((r) => !r.success)).toHaveLength(7);
  });

  it("keeps identifiers separate and slides the window", async () => {
    const limiter = new RedisSlidingWindowLimiter(redis, prefix, 1, 300);

    expect((await limiter.limit("a")).success).toBe(true);
    expect((await limiter.limit("a")).success).toBe(false);
    expect((await limiter.limit("b")).success).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect((await limiter.limit("a")).success).toBe(true);
  });

  it("expires its keys, so idle visitors leave nothing behind", async () => {
    const limiter = new RedisSlidingWindowLimiter(redis, prefix, 1, 200);
    await limiter.limit("ttl");
    expect(await redis.pttl(`${prefix}:ttl`)).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await redis.exists(`${prefix}:ttl`)).toBe(0);
  });
});
