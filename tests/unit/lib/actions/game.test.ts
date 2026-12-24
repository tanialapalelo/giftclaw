import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    gameResult: { count: vi.fn(), findMany: vi.fn() },
    friend: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(async () => ({ success: true })),
}));

import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getGameResultCountForFriend,
  getGameResultsForFriend,
  getPicksForReceiver,
} from "@/lib/actions/game";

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

describe("who may see the real gifts", () => {
  const SHARE_TOKEN = "b4e3d2c1-5f6a-4b7c-9d0e-1f2a3b4c5d6e";
  const row = (grabIndex: number, name: string) => ({
    id: `r${grabIndex}`,
    sessionId: "s",
    grabIndex,
    giftSnapshot: {
      name,
      reason: "Secret reason",
      priceRange: "Rp 100.000",
      category: "Art & Craft",
      emoji: "🎨",
    },
    createdAt: new Date(0),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true });
    vi.mocked(prisma.friend.findUnique).mockResolvedValue({
      id: FRIEND_ID,
    } as never);
    vi.mocked(prisma.gameResult.count).mockResolvedValue(2);
    vi.mocked(prisma.gameResult.findMany).mockResolvedValue([
      row(2, "Secret paint set"),
      row(1, "Secret easel"),
    ] as never);
  });

  it("gives the receiver ordered clues without name, reason or price", async () => {
    const data = await getPicksForReceiver(SHARE_TOKEN);
    expect(data?.picks.map((p) => p.grabIndex)).toEqual([1, 2]);
    expect(data?.picks[0]?.clue.emoji).toBe("🎨");
    expect(JSON.stringify(data)).not.toMatch(/Secret|Rp/);
  });

  it("looks the giver's results up by friend id only, so a share token finds nothing", async () => {
    await getGameResultsForFriend(SHARE_TOKEN);
    expect(prisma.friend.findUnique).not.toHaveBeenCalled();
    expect(prisma.gameResult.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { friendId: SHARE_TOKEN } })
    );
  });
});
