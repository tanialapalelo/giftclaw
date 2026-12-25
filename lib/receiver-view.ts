import { createHash } from "node:crypto";
import { COPIES } from "@/lib/constants";
import { getVibeFromGift } from "@/lib/vibe";
import type { GiftSuggestion, ReceiverGift } from "@/types";

// The only way gift data may reach a receiver. Everything returned here ends up
// readable in their browser, so names, reasons and prices never pass through.

export function toReceiverGifts(
  gifts: GiftSuggestion[],
  grabbedNames: (string | undefined)[]
): ReceiverGift[] {
  return gifts.map((gift) => ({
    ...getVibeFromGift(gift),
    grabbed: grabbedNames.filter((name) => name === gift.name).length >= COPIES,
  }));
}

// Lets the intro page notice that the giver swapped the gifts, without telling
// the receiver what they are. Equal sets must give equal strings.
export function giftSetVersion(gifts: GiftSuggestion[]): string {
  // Names only: Postgres reorders the keys of stored JSON, so hashing whole
  // objects would differ between a fresh set and the same set read back. One
  // hash for the whole list, because a single name could be guessed and checked.
  const names = JSON.stringify(gifts.map((gift) => gift.name));
  return createHash("sha256").update(names).digest("hex").slice(0, 16);
}
