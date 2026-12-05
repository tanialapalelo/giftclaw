import type { PrismaClient } from "@prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;

// Retention is a setting, not a product rule: RETENTION_DAYS is unset or 0 by
// default, which keeps every profile forever (the behavior before this
// existed). When the captain turns it on, a profile is purged once its
// reference date is more than `retentionDays` in the past, where the
// reference date is the link deadline (valid_until) if it has one, else the
// creation date. Purging a friend cascades to its gift suggestions and grabs.
export function retentionCutoff(retentionDays: number, now: Date): Date {
  return new Date(now.getTime() - retentionDays * DAY_MS);
}

function expiredWhere(cutoff: Date) {
  return {
    OR: [
      { validUntil: { lt: cutoff } },
      { validUntil: null, createdAt: { lt: cutoff } },
    ],
  };
}

export type RetentionResult = {
  retention: "off" | "dry-run" | "purged";
  matched: number;
  deleted: number;
};

export async function purgeExpiredFriends(
  db: Pick<PrismaClient, "friend">,
  retentionDays: number,
  options: { now?: Date; dryRun?: boolean } = {}
): Promise<RetentionResult> {
  if (retentionDays <= 0) {
    return { retention: "off", matched: 0, deleted: 0 };
  }

  const cutoff = retentionCutoff(retentionDays, options.now ?? new Date());
  const where = expiredWhere(cutoff);

  if (options.dryRun) {
    const matched = await db.friend.count({ where });
    return { retention: "dry-run", matched, deleted: 0 };
  }

  const { count } = await db.friend.deleteMany({ where });
  return { retention: "purged", matched: count, deleted: count };
}
