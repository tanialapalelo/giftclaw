"use server";

import { prisma } from "@/lib/prisma";
import { isValidUUID } from "@/lib/utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import type { GiftSuggestion } from "@/types";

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

export async function getGameResultsForFriend(
  shareToken: string
): Promise<GameResultsResponse> {
  if (!isValidUUID(shareToken)) return null;

  // Callers already treat null as "no history to show"
  const rateLimit = await checkRateLimit("readGameResults");
  if (!rateLimit.success) return null;

  try {
    const friend = await prisma.friend.findUnique({
      where: { shareToken },
      select: { id: true },
    });
    if (!friend) return null;

    const [results, totalCount] = await Promise.all([
      prisma.gameResult.findMany({
        where: { friendId: friend.id },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.gameResult.count({ where: { friendId: friend.id } }),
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
  } catch (error) {
    // The page's main data already loaded, so show no history rather than an
    // error page, but leave a trace: this is a database fault, not "no plays".
    logger.error("could not load game results", { err: error });
    return null;
  }
}
