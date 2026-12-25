"use server";

import { prisma } from "@/lib/prisma";
import { isValidUUID } from "@/lib/utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { getVibeFromGift } from "@/lib/vibe";
import type { GiftSuggestion, ReceiverPick } from "@/types";

export type GameResultWithGift = {
  id: string;
  sessionId: string;
  grabIndex: number;
  giftSnapshot: GiftSuggestion;
  createdAt: string;
};

export type GameResultsResponse = {
  results: GameResultWithGift[];
  totalCount: number;
} | null;

export async function getGameResultCountForFriend(
  friendId: string
): Promise<number> {
  // Exported from a "use server" file, so this is directly callable by anyone.
  // A malformed id would otherwise reach Postgres and throw a uuid cast error.
  if (!isValidUUID(friendId)) return 0;

  // Same budget as the other read action; callers treat 0 as "no plays".
  const rateLimit = await checkRateLimit("readGameResults");
  if (!rateLimit.success) return 0;

  return prisma.gameResult.count({ where: { friendId } });
}

// For the giver. The friend id is their private key to the profile, so this is
// the one that returns the real gifts. Never accept a share token here: the
// receiver holds that, and server actions can be called directly.
export async function getGameResultsForFriend(
  friendId: string
): Promise<GameResultsResponse> {
  if (!isValidUUID(friendId)) return null;

  // Callers already treat null as "no history to show"
  const rateLimit = await checkRateLimit("readGameResults");
  if (!rateLimit.success) return null;

  try {
    return await loadResults(friendId);
  } catch (error) {
    // The page's main data already loaded, so show no history rather than an
    // error page, but leave a trace: this is a database fault, not "no plays".
    logger.error("could not load game results", { err: error });
    return null;
  }
}

// For the receiver: the same picks as clues only
export async function getPicksForReceiver(
  shareToken: string
): Promise<{ picks: ReceiverPick[]; totalCount: number } | null> {
  if (!isValidUUID(shareToken)) return null;

  const rateLimit = await checkRateLimit("readGameResults");
  if (!rateLimit.success) return null;

  try {
    const friend = await prisma.friend.findUnique({
      where: { shareToken },
      select: { id: true },
    });
    if (!friend) return null;

    const { results, totalCount } = await loadResults(friend.id);
    return {
      picks: results
        .map((r) => ({
          grabIndex: r.grabIndex,
          clue: getVibeFromGift(r.giftSnapshot),
        }))
        .sort((a, b) => a.grabIndex - b.grabIndex),
      totalCount,
    };
  } catch (error) {
    logger.error("could not load receiver picks", { err: error });
    return null;
  }
}

async function loadResults(
  friendId: string
): Promise<NonNullable<GameResultsResponse>> {
  const [results, totalCount] = await Promise.all([
    prisma.gameResult.findMany({
      where: { friendId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.gameResult.count({ where: { friendId } }),
  ]);

  return {
    results: results.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      grabIndex: r.grabIndex,
      // Prisma Json fields come back as JsonValue; cast through unknown to our typed interface
      giftSnapshot: r.giftSnapshot as unknown as GiftSuggestion,
      createdAt: r.createdAt.toISOString(),
    })),
    totalCount,
  };
}
