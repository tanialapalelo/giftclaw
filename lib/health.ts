import { prisma } from "@/lib/prisma";
import { pingRedis, redisConfigured } from "@/lib/rate-limit";

const DEFAULT_TIMEOUT_MS = 2_000;

// Resolves true only if `probe` succeeds within the timeout. Never throws:
// a health check that crashes cannot report anything.
export async function withinTimeout(
  probe: () => Promise<unknown>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    });
    await Promise.race([probe(), timeout]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export type HealthReport = {
  // ok: everything answers. degraded: the app works but Redis is down (the
  // rate limiter falls back to process memory). down: the database is gone.
  status: "ok" | "degraded" | "down";
  db: boolean;
  redis: boolean;
};

export async function checkHealth(): Promise<HealthReport> {
  const [db, redis] = await Promise.all([
    withinTimeout(() => prisma.$queryRaw`SELECT 1`),
    redisConfigured()
      ? withinTimeout(async () => {
          if (!(await pingRedis())) throw new Error("redis ping failed");
        })
      : Promise.resolve(false),
  ]);

  const status = !db ? "down" : redis ? "ok" : "degraded";
  return { status, db, redis };
}
