import { z } from "zod";

// Runtime configuration, validated once at server start (instrumentation.ts).
// A production container with a missing or malformed setting exits on boot
// with a list of the setting NAMES that are wrong, instead of failing later
// on the first request. Values are never printed.

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection string");

const redisUrl = z
  .string()
  .regex(/^rediss?:\/\//, "must be a redis:// connection string");

const productionSchema = z.object({
  DATABASE_URL: postgresUrl,
  REDIS_URL: redisUrl,
  GEMINI_API_KEY: z.string().min(1, "is required"),
  // Guards /api/cron/maintenance. Short secrets are guessable.
  CRON_SECRET: z.string().min(32, "must be at least 32 characters"),
});

export type EnvProblem = { name: string; problem: string };

export function findEnvProblems(
  env: Record<string, string | undefined> = process.env
): EnvProblem[] {
  const problems: EnvProblem[] = [];

  const parsed = productionSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push({
        name: String(issue.path[0] ?? "unknown"),
        problem: issue.message.startsWith("Invalid input")
          ? "is required"
          : issue.message,
      });
    }
  }

  const retention = env.RETENTION_DAYS;
  if (retention !== undefined && retention !== "") {
    if (parseRetentionDays(retention) === "invalid") {
      problems.push({
        name: "RETENTION_DAYS",
        problem: "must be 0 (off) or a whole number of days, 7 or more",
      });
    }
  }

  return problems;
}

// Throws (and so stops the server) when production settings are wrong.
export function assertProductionEnv(
  env: Record<string, string | undefined> = process.env
) {
  const problems = findEnvProblems(env);
  if (problems.length === 0) return;
  const list = problems.map((p) => `${p.name} ${p.problem}`).join("; ");
  throw new Error(`Invalid environment: ${list}`);
}

export const MIN_RETENTION_DAYS = 7;

// 0 / unset = retention off. Anything between 1 and 6 is refused: a typo
// such as "1" would silently delete almost everything on the next run.
export function parseRetentionDays(
  raw: string | undefined
): number | "invalid" {
  if (raw === undefined || raw.trim() === "") return 0;
  if (!/^\d+$/.test(raw.trim())) return "invalid";
  const days = Number(raw.trim());
  if (days === 0) return 0;
  if (days < MIN_RETENTION_DAYS) return "invalid";
  return days;
}

// Ceiling on Gemini generations across ALL visitors per hour, on top of the
// per-IP limit. Protects the API quota from a spread-out flood. 0 disables.
export const DEFAULT_GEMINI_GLOBAL_PER_HOUR = 300;

export function geminiGlobalPerHour(
  raw: string | undefined = process.env.RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR
): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_GEMINI_GLOBAL_PER_HOUR;
  }
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < 0) {
    return DEFAULT_GEMINI_GLOBAL_PER_HOUR;
  }
  return value;
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}
