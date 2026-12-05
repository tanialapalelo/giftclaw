import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    gameResult: { count: vi.fn() },
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(async () => ({ success: true })),
}));

import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { getGameResultCountForFriend } from "@/lib/actions/game";

const FRIEND_ID = "a3f2c1d0-4e5f-4a6b-8c9d-0e1f2a3b4c5d";

describe("getGameResultCountForFriend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true });
  });

  it("returns the count for a valid id", async () => {
    vi.mocked(prisma.gameResult.count).mockResolvedValue(2);
    expect(await getGameResultCountForFriend(FRIEND_ID)).toBe(2);
  });

  it("returns 0 without touching the DB for a malformed id", async () => {
    expect(await getGameResultCountForFriend("not-a-uuid")).toBe(0);
    expect(prisma.gameResult.count).not.toHaveBeenCalled();
  });

  it("returns 0 without touching the DB when rate limited", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({
      success: false,
      limit: 60,
      remaining: 0,
    });
    expect(await getGameResultCountForFriend(FRIEND_ID)).toBe(0);
    expect(prisma.gameResult.count).not.toHaveBeenCalled();
  });
});
