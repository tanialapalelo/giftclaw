import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(
    async () =>
      new Headers({
        "x-real-ip": "192.0.2.4",
        "x-forwarded-for": "198.51.100.9",
      })
  ),
}));

vi.mock("@sentry/nextjs", () => ({
  addBreadcrumb: vi.fn(),
  captureException: vi.fn(),
}));

import { headers } from "next/headers";
import {
  FallbackLimiter,
  MemorySlidingWindowLimiter,
  RedisSlidingWindowLimiter,
  checkGeminiGlobalLimit,
  checkRateLimit,
  getClientIp,
  rateLimitKey,
  resetRateLimitersForTests,
} from "@/lib/rate-limit";

describe("rateLimitKey", () => {
  it("keeps IPv4 addresses as they are", () => {
    expect(rateLimitKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("groups IPv6 addresses by /64 so rotating inside a block does not dodge the limit", () => {
    const a = rateLimitKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    const b = rateLimitKey("2001:db8:1:2::1");
    expect(a).toBe("2001:0db8:0001:0002::/64");
    expect(b).toBe(a);
    expect(rateLimitKey("2001:db8:1:3::1")).not.toBe(a);
  });

  it("treats an IPv4-mapped IPv6 address as the IPv4 address", () => {
    expect(rateLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it.each([undefined, null, "", "not an ip", "1.2.3", "x".repeat(5000)])(
    "puts anything that is not an IP address in one shared bucket (%j)",
    (value) => {
      expect(rateLimitKey(value as string | null | undefined)).toBe(
        "anonymous"
      );
    }
  );
});

describe("MemorySlidingWindowLimiter", () => {
  it("allows up to the limit, then refuses, then recovers as the window slides", async () => {
    let now = 1_000;
    const limiter = new MemorySlidingWindowLimiter(2, 1_000, () => now);

    expect(await limiter.limit("a")).toEqual({
      success: true,
      limit: 2,
      remaining: 1,
    });
    now += 100;
    expect(await limiter.limit("a")).toMatchObject({
      success: true,
      remaining: 0,
    });
    now += 100;
    expect(await limiter.limit("a")).toMatchObject({ success: false });

    now += 1_000;
    expect(await limiter.limit("a")).toMatchObject({ success: true });
  });

  it("keeps identifiers independent", async () => {
    const limiter = new MemorySlidingWindowLimiter(1, 1_000, () => 0);
    expect((await limiter.limit("a")).success).toBe(true);
    expect((await limiter.limit("b")).success).toBe(true);
    expect((await limiter.limit("a")).success).toBe(false);
  });

  it("does not extend the ban when a refused request is retried", async () => {
    let now = 0;
    const limiter = new MemorySlidingWindowLimiter(1, 1_000, () => now);
    await limiter.limit("a");
    for (now = 100; now < 900; now += 100) {
      expect((await limiter.limit("a")).success).toBe(false);
    }
    now = 1_001;
    expect((await limiter.limit("a")).success).toBe(true);
  });
});

describe("RedisSlidingWindowLimiter", () => {
  it("passes key, time, window, limit and a unique member to the script", async () => {
    const evalMock = vi.fn().mockResolvedValue([1, 4]);
    const limiter = new RedisSlidingWindowLimiter(
      { eval: evalMock },
      "giftclaw:rl:x",
      5,
      60_000,
      () => 123_456
    );

    const result = await limiter.limit("192.0.2.4");

    expect(result).toEqual({ success: true, limit: 5, remaining: 4 });
    const [script, numKeys, key, now, window, limit, member] =
      evalMock.mock.calls[0];
    expect(script).toContain("ZREMRANGEBYSCORE");
    expect(numKeys).toBe(1);
    expect(key).toBe("giftclaw:rl:x:192.0.2.4");
    expect([now, window, limit]).toEqual([123_456, 60_000, 5]);
    expect(typeof member).toBe("string");
  });

  it("reports a refusal", async () => {
    const limiter = new RedisSlidingWindowLimiter(
      { eval: vi.fn().mockResolvedValue([0, 0]) },
      "p",
      5,
      1_000
    );
    expect(await limiter.limit("a")).toEqual({
      success: false,
      limit: 5,
      remaining: 0,
    });
  });

  it("throws on a malformed script reply, so the fallback takes over", async () => {
    const limiter = new RedisSlidingWindowLimiter(
      { eval: vi.fn().mockResolvedValue("OK") },
      "p",
      5,
      1_000
    );
    await expect(limiter.limit("a")).rejects.toThrow(/unexpected reply/);
  });
});

describe("FallbackLimiter", () => {
  it("uses the primary store when it works", async () => {
    const primary = {
      limit: vi
        .fn()
        .mockResolvedValue({ success: true, limit: 1, remaining: 0 }),
    };
    const fallback = { limit: vi.fn() };
    const onError = vi.fn();

    await new FallbackLimiter(primary, fallback, onError).limit("a");

    expect(fallback.limit).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("answers from memory, and reports the problem, when the primary store fails", async () => {
    const error = new Error("ECONNREFUSED");
    const primary = { limit: vi.fn().mockRejectedValue(error) };
    const fallback = new MemorySlidingWindowLimiter(1, 60_000);
    const onError = vi.fn();
    const limiter = new FallbackLimiter(primary, fallback, onError);

    expect((await limiter.limit("a")).success).toBe(true);
    // Still limited while Redis is down: not fail-open
    expect((await limiter.limit("a")).success).toBe(false);
    expect(onError).toHaveBeenCalledWith(error);
  });

  it("works with no primary store at all", async () => {
    const limiter = new FallbackLimiter(
      null,
      new MemorySlidingWindowLimiter(1, 60_000),
      vi.fn()
    );
    expect((await limiter.limit("a")).success).toBe(true);
    expect((await limiter.limit("a")).success).toBe(false);
  });
});

describe("getClientIp", () => {
  it("prefers X-Real-IP, which nginx overwrites with the visitor address", async () => {
    expect(await getClientIp()).toBe("192.0.2.4");
  });

  it("falls back to the first X-Forwarded-For entry", async () => {
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ "x-forwarded-for": "203.0.113.8, 10.0.0.1" }) as never
    );
    expect(await getClientIp()).toBe("203.0.113.8");
  });

  it("uses one shared bucket when no usable address arrives", async () => {
    vi.mocked(headers).mockResolvedValueOnce(new Headers() as never);
    expect(await getClientIp()).toBe("anonymous");
  });
});

describe("checkRateLimit (no REDIS_URL: in-memory limiters)", () => {
  const original = process.env.REDIS_URL;

  beforeEach(() => {
    delete process.env.REDIS_URL;
    resetRateLimitersForTests();
  });

  afterEach(() => {
    if (original === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = original;
    resetRateLimitersForTests();
  });

  it("throttles createFriend after 10 requests from one visitor", async () => {
    for (let i = 0; i < 10; i++) {
      expect(await checkRateLimit("createFriend")).toEqual({ success: true });
    }
    expect(await checkRateLimit("createFriend")).toMatchObject({
      success: false,
      limit: 10,
      remaining: 0,
    });
  });

  it("gives each action its own budget", async () => {
    for (let i = 0; i < 11; i++) await checkRateLimit("createFriend");
    expect(await checkRateLimit("updateFriend")).toEqual({ success: true });
  });
});

describe("checkGeminiGlobalLimit", () => {
  const original = process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR;

  beforeEach(() => {
    delete process.env.REDIS_URL;
    resetRateLimitersForTests();
  });

  afterEach(() => {
    if (original === undefined) {
      delete process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR;
    } else process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR = original;
    resetRateLimitersForTests();
  });

  it("caps generations across all visitors", async () => {
    process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR = "2";
    expect(await checkGeminiGlobalLimit()).toEqual({ success: true });
    expect(await checkGeminiGlobalLimit()).toEqual({ success: true });
    expect(await checkGeminiGlobalLimit()).toMatchObject({ success: false });
  });

  it("is disabled when set to 0", async () => {
    process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR = "0";
    for (let i = 0; i < 50; i++) {
      expect(await checkGeminiGlobalLimit()).toEqual({ success: true });
    }
  });
});
