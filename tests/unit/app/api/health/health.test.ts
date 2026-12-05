import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryRawMock, pingMock, configuredMock } = vi.hoisted(() => ({
  queryRawMock: vi.fn(),
  pingMock: vi.fn(),
  configuredMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRawMock } }));
vi.mock("@/lib/rate-limit", () => ({
  pingRedis: pingMock,
  redisConfigured: configuredMock,
}));

import { GET } from "@/app/api/health/route";
import { withinTimeout } from "@/lib/health";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryRawMock.mockResolvedValue([{ "?column?": 1 }]);
    pingMock.mockResolvedValue(true);
    configuredMock.mockReturnValue(true);
  });

  it("is 200 and ok when the database and Redis answer", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      db: true,
      redis: true,
    });
  });

  it("is 200 but degraded when only Redis is down", async () => {
    pingMock.mockResolvedValue(false);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "degraded",
      redis: false,
    });
  });

  it("is 503 when the database is down", async () => {
    queryRawMock.mockRejectedValue(new Error("ECONNREFUSED db:5432"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: "down",
      db: false,
      redis: true,
    });
  });

  it("reports booleans only: no error text, hostnames or data", async () => {
    queryRawMock.mockRejectedValue(new Error("password for user giftclaw"));
    const text = JSON.stringify(await (await GET()).json());
    expect(text).not.toContain("password");
    expect(text).not.toContain("giftclaw");
  });

  it("is never cached", async () => {
    expect((await GET()).headers.get("cache-control")).toBe("no-store");
  });
});

describe("withinTimeout", () => {
  it("is false when the probe is slower than the timeout", async () => {
    const slow = () => new Promise((resolve) => setTimeout(resolve, 200));
    expect(await withinTimeout(slow, 20)).toBe(false);
  });
});
