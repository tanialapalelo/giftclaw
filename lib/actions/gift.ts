"use server";

import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/lib/prisma";
import { analyzeGifts } from "@/lib/gemini";
import { checkGeminiGlobalLimit, checkRateLimit } from "@/lib/rate-limit";
import { geminiModel } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { FriendProfile } from "@/types";
import { isValidUUID } from "@/lib/utils";
import { MAX_ATTEMPTS, COPIES } from "@/lib/constants";
import type { GiftSuggestion, ReceiverGift } from "@/types";
import { giftSetVersion, toReceiverGifts } from "@/lib/receiver-view";
import type { Prisma } from "@prisma/client";
import { isLinkExpired } from "@/lib/link-expiry";
import {
  saveGameResultSchema,
  type SaveGameResultInput,
} from "@/lib/validations";

type SuggestionsResult =
  | { suggestions: GiftSuggestion[]; modelVersion: string; cached: boolean }
  | { error: string; limit?: number; remaining?: number };

// Per-instance map of Gemini generations currently running, keyed by friendId
const inFlight = new Map<string, Promise<SuggestionsResult>>();

export async function getGiftSuggestions(friendId: string) {
  if (!isValidUUID(friendId)) return { error: "Invalid ID" };
  return loadGiftSuggestions(friendId);
}

// Receiver-facing variant: resolves the friend by shareToken on the server so
// the play page never needs (or ships) the giver's private friend id. Anyone
// with the play link can call this directly, so it returns clues, not gifts.
export async function getGiftSuggestionsByShareToken(
  shareToken: string
): Promise<{ gifts: ReceiverGift[]; version: string } | { error: string }> {
  if (!isValidUUID(shareToken)) return { error: "Invalid ID" };

  const friend = await prisma.friend.findUnique({
    where: { shareToken },
    select: { id: true },
  });
  if (!friend) return { error: "Friend not found" };
  // The id stays on the server.
  // Do not taint it with taintUniqueValue. React keeps that registry per
  // process, keyed by value, so it would also block the giver's own pages
  // (which legitimately render this id) for as long as the object lives.
  const [result, grabbed] = await Promise.all([
    loadGiftSuggestions(friend.id),
    prisma.gameResult.findMany({
      where: { friendId: friend.id },
      select: { giftSnapshot: true },
    }),
  ]);
  if ("error" in result) return { error: result.error };

  return {
    gifts: toReceiverGifts(
      result.suggestions,
      grabbed.map(
        (r) => (r.giftSnapshot as unknown as GiftSuggestion | null)?.name
      )
    ),
    version: giftSetVersion(result.suggestions),
  };
}

async function loadGiftSuggestions(
  friendId: string
): Promise<SuggestionsResult> {
  // Return cached result if one exists, avoids redundant Gemini calls
  const cached = await prisma.giftSuggestion.findFirst({
    where: { friendId },
    orderBy: { createdAt: "desc" },
  });

  if (cached) {
    return {
      // Prisma stores Json as JsonValue; double-cast through unknown is the safe pattern
      suggestions: cached.suggestions as unknown as GiftSuggestion[],
      modelVersion: cached.modelVersion,
      cached: true,
    };
  }

  // Single-flight per friend: concurrent first loads share one Gemini call
  const pending = inFlight.get(friendId);
  if (pending) return pending;

  const run = generateAndCache(friendId).finally(() => {
    inFlight.delete(friendId);
  });
  inFlight.set(friendId, run);
  return run;
}

async function generateAndCache(friendId: string): Promise<SuggestionsResult> {
  // Rate-limit per IP before hitting the Gemini API
  const rateLimit = await checkRateLimit("giftSuggestions");
  if (!rateLimit.success) {
    return {
      error: `Rate limit exceeded. Try again in a minute.`,
      limit: rateLimit.limit,
      remaining: rateLimit.remaining,
    };
  }

  // One shared ceiling across all visitors, so a spread-out flood cannot
  // burn through the Gemini quota even though each IP stays under its limit
  const globalLimit = await checkGeminiGlobalLimit();
  if (!globalLimit.success) {
    logger.warn("gemini global generation limit reached");
    return {
      error: "Gift ideas are in high demand right now. Try again in a while.",
    };
  }

  // Fetch the friend profile needed to build the Gemini prompt
  const friend = await prisma.friend.findUnique({
    where: { id: friendId },
  });

  if (!friend) {
    return { error: "Friend not found" };
  }

  const friendProfile: FriendProfile = {
    id: friend.id,
    shareToken: friend.shareToken,
    name: friend.name,
    interests: friend.interests,
    hobbies: friend.hobbies,
    dislikes: friend.dislikes,
    budgetMin: friend.budgetMin,
    budgetMax: friend.budgetMax,
    notes: friend.notes,
    theme: friend.theme,
    currency: friend.currency ?? "IDR",
    createdAt: friend.createdAt.toISOString(),
  };

  // Call Gemini, wrapped in try/catch so API errors degrade gracefully
  try {
    const start = Date.now();
    const result = await analyzeGifts(friendProfile);
    const duration = Date.now() - start;
    const model = geminiModel();

    // No friend id here: it is the giver's private capability link
    Sentry.addBreadcrumb({
      category: "ai",
      message: `Gemini call completed`,
      data: { duration_ms: duration, cached: false },
      level: "info",
    });
    logger.info("gemini call completed", { durationMs: duration });

    // Persist result so subsequent loads hit the cache instead of Gemini
    // Upsert on the unique friendId so concurrent first loads leave one row
    const stored = result.suggestions as unknown as Prisma.InputJsonArray;
    await prisma.giftSuggestion.upsert({
      where: { friendId },
      create: {
        friendId,
        suggestions: stored,
        modelVersion: model,
      },
      update: {
        suggestions: stored,
        modelVersion: model,
      },
    });

    return {
      suggestions: result.suggestions,
      modelVersion: model,
      cached: false,
    };
  } catch (error) {
    // Neither the friend's name nor their id is attached: names are personal
    // data and the id is a capability link. The error itself is enough.
    logger.error("gemini suggestion generation failed", { err: error });
    Sentry.captureException(error, {
      tags: { action: "getGiftSuggestions" },
    });

    return { error: "Failed to generate gift suggestions. Please try again." };
  }
}

export async function saveGameResult(input: SaveGameResultInput) {
  // Server actions are reachable by direct POST, so the typed signature is
  // only a hint for our own call site; the schema is the real gate.
  const parsed = saveGameResultSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid input" };
  const { shareToken, sessionId, targetIndex, giftsVersion } = parsed.data;

  const rateLimit = await checkRateLimit("saveGameResult");
  if (!rateLimit.success) {
    return { error: "Too many grabs. Try again in a minute." };
  }

  try {
    const friend = await prisma.friend.findUnique({
      where: { shareToken },
      select: { id: true, validUntil: true },
    });
    if (!friend) return { error: "Friend not found" };
    if (isLinkExpired(friend.validUntil)) return { error: "Link expired" };

    return await prisma.$transaction(async (tx) => {
      // Row-lock the friend so a second, near-simultaneous grab (two tabs,
      // or a direct call replaying the same request) waits for this
      // transaction to commit before it re-counts, instead of both
      // transactions reading the same stale count and both passing.
      await tx.$queryRaw`SELECT id FROM friends WHERE id = ${friend.id}::uuid FOR UPDATE`;

      // The gift is looked up here, never taken from the client, so the
      // giver's dashboard only ever shows gifts the AI actually suggested.
      const latest = await tx.giftSuggestion.findFirst({
        where: { friendId: friend.id },
        orderBy: { createdAt: "desc" },
        select: { suggestions: true },
      });
      const suggestions = latest?.suggestions;
      if (!Array.isArray(suggestions)) return { error: "No gifts to grab" };

      // The giver can still edit the profile before the first grab. The index
      // would then point at another gift than the clue the receiver saw.
      const current = giftSetVersion(
        suggestions as unknown as GiftSuggestion[]
      );
      if (current !== giftsVersion) return { error: "Gifts changed" };

      const gift = suggestions[targetIndex] as unknown as
        | GiftSuggestion
        | undefined;
      if (!gift || typeof gift.name !== "string") {
        return { error: "Invalid gift" };
      }

      const previous = await tx.gameResult.findMany({
        where: { friendId: friend.id },
        select: { giftSnapshot: true },
      });
      if (previous.length >= MAX_ATTEMPTS) {
        return { error: "Attempt limit reached" };
      }
      const timesGrabbed = previous.filter(
        (r) =>
          (r.giftSnapshot as unknown as GiftSuggestion | null)?.name ===
          gift.name
      ).length;
      if (timesGrabbed >= COPIES) {
        return { error: "Gift already grabbed" };
      }

      // Derived under the lock, so it is always 1..MAX_ATTEMPTS and never
      // repeats for this friend (the DB enforces both as a backstop).
      const grabIndex = previous.length + 1;
      await tx.gameResult.create({
        data: {
          friendId: friend.id,
          sessionId,
          grabIndex,
          giftSnapshot: gift as unknown as Prisma.InputJsonObject,
        },
      });
      return { success: true as const, grabIndex };
    });
  } catch (error) {
    logger.error("saving a grab failed", { err: error });
    return { error: "Failed to save result" };
  }
}
