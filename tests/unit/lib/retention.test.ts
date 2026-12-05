import { describe, it, expect, vi } from "vitest";
import { purgeExpiredFriends, retentionCutoff } from "@/lib/retention";

const NOW = new Date("2026-12-05T12:00:00Z");

function fakeDb() {
  return {
    friend: {
      count: vi.fn().mockResolvedValue(3),
      deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  };
}

describe("retentionCutoff", () => {
  it("is N days before now", () => {
    expect(retentionCutoff(90, NOW).toISOString()).toBe(
      "2026-09-06T12:00:00.000Z"
    );
  });
});

describe("purgeExpiredFriends", () => {
  it("does nothing, and touches nothing, when retention is off", async () => {
    const db = fakeDb();
    const result = await purgeExpiredFriends(db as never, 0, { now: NOW });
    expect(result).toEqual({ retention: "off", matched: 0, deleted: 0 });
    expect(db.friend.count).not.toHaveBeenCalled();
    expect(db.friend.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes profiles past their deadline, or past creation when there is no deadline", async () => {
    const db = fakeDb();
    const result = await purgeExpiredFriends(db as never, 90, { now: NOW });
    const cutoff = new Date("2026-09-06T12:00:00Z");

    expect(db.friend.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { validUntil: { lt: cutoff } },
          { validUntil: null, createdAt: { lt: cutoff } },
        ],
      },
    });
    expect(result).toEqual({ retention: "purged", matched: 2, deleted: 2 });
  });

  it("only counts in a dry run", async () => {
    const db = fakeDb();
    const result = await purgeExpiredFriends(db as never, 90, {
      now: NOW,
      dryRun: true,
    });
    expect(db.friend.deleteMany).not.toHaveBeenCalled();
    expect(result).toEqual({ retention: "dry-run", matched: 3, deleted: 0 });
  });
});
