import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { parseRetentionDays } from "@/lib/env";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { purgeExpiredFriends } from "@/lib/retention";

export const dynamic = "force-dynamic";

// Daily housekeeping, called by the giftclaw-maintenance systemd timer through
// scripts/maintenance.sh with `Authorization: Bearer <CRON_SECRET>`. nginx
// refuses /api/cron/ from the internet as a second lock, so only the host
// (loopback) can reach it.
//
// Today it does one thing: the optional data retention purge. It does nothing
// unless RETENTION_DAYS is set (docs/runbooks/retention.md). Add
// ?dryRun=1 to count what a purge would delete without deleting.

function isAuthorized(authHeader: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  // Fail closed: an unset or empty secret must never match anything,
  // including the literal "Bearer undefined".
  if (!secret || !authHeader) return false;

  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authHeader);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export async function GET(request: Request) {
  if (!isAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const retentionDays = parseRetentionDays(process.env.RETENTION_DAYS);
  if (retentionDays === "invalid") {
    logger.error("maintenance: RETENTION_DAYS is invalid, nothing was purged");
    return NextResponse.json(
      { ok: false, error: "RETENTION_DAYS is invalid" },
      { status: 500 }
    );
  }

  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";

  try {
    const result = await purgeExpiredFriends(prisma, retentionDays, { dryRun });
    // Counts only: no names, ids or dates are logged.
    logger.info("maintenance: retention run finished", {
      retention: result.retention,
      matched: result.matched,
      deleted: result.deleted,
    });
    return NextResponse.json({
      ok: true,
      ...result,
      ts: new Date().toISOString(),
    });
  } catch (error) {
    logger.error("maintenance: retention run failed", { err: error });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
