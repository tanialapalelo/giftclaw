import { describe, expect, it } from "vitest";
import { giftSetVersion } from "@/lib/receiver-view";

const set = (prefix: string, emojis: string[]) =>
  emojis.map((emoji, i) => ({
    name: `${prefix} ${i}`,
    reason: "Secret reason",
    priceRange: "Rp 100.000",
    category: "Art & Craft",
    emoji,
  }));

describe("giftSetVersion", () => {
  const before = set("Secret easel", ["🎨", "🧦"]);

  it("stays the same for the same gifts", () => {
    expect(giftSetVersion(structuredClone(before))).toBe(
      giftSetVersion(before)
    );
  });

  it("changes when the giver gets a new set", () => {
    expect(giftSetVersion(set("Secret lamp", ["💡", "📓"]))).not.toBe(
      giftSetVersion(before)
    );
  });

  it("changes even when the new gifts happen to share the emojis", () => {
    expect(giftSetVersion(set("Secret lamp", ["🎨", "🧦"]))).not.toBe(
      giftSetVersion(before)
    );
  });

  it("ignores key order, which Postgres changes when it stores the set", () => {
    const stored = before.map((gift) =>
      Object.fromEntries(Object.entries(gift).reverse())
    ) as unknown as typeof before;
    expect(giftSetVersion(stored)).toBe(giftSetVersion(before));
  });

  it("does not spell out what the gifts are", () => {
    expect(giftSetVersion(before)).not.toMatch(/Secret|Rp/);
  });
});
