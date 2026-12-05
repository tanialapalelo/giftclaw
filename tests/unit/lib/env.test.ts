import { describe, it, expect } from "vitest";
import {
  assertProductionEnv,
  findEnvProblems,
  geminiGlobalPerHour,
  geminiModel,
  parseRetentionDays,
} from "@/lib/env";

const valid = {
  DATABASE_URL: "postgresql://u:p@db:5432/giftclaw",
  REDIS_URL: "redis://:p@redis:6379",
  GEMINI_API_KEY: "key",
  CRON_SECRET: "x".repeat(32),
};

describe("findEnvProblems", () => {
  it("accepts a complete production environment", () => {
    expect(findEnvProblems(valid)).toEqual([]);
  });

  it("names every missing setting without printing any value", () => {
    const problems = findEnvProblems({});
    expect(problems.map((p) => p.name).sort()).toEqual([
      "CRON_SECRET",
      "DATABASE_URL",
      "GEMINI_API_KEY",
      "REDIS_URL",
    ]);
  });

  it("rejects a short CRON_SECRET and wrong URL schemes", () => {
    const problems = findEnvProblems({
      ...valid,
      CRON_SECRET: "short",
      DATABASE_URL: "mysql://x",
      REDIS_URL: "http://x",
    });
    expect(problems.map((p) => p.name).sort()).toEqual([
      "CRON_SECRET",
      "DATABASE_URL",
      "REDIS_URL",
    ]);
  });

  it("rejects a malformed RETENTION_DAYS", () => {
    expect(findEnvProblems({ ...valid, RETENTION_DAYS: "3" })).toEqual([
      expect.objectContaining({ name: "RETENTION_DAYS" }),
    ]);
  });
});

describe("assertProductionEnv", () => {
  it("throws with setting names only", () => {
    expect(() =>
      assertProductionEnv({ ...valid, CRON_SECRET: "secret-value-but-short" })
    ).toThrow(/CRON_SECRET/);
    try {
      assertProductionEnv({ ...valid, CRON_SECRET: "secret-value-but-short" });
    } catch (error) {
      expect(String(error)).not.toContain("secret-value-but-short");
    }
  });
});

describe("parseRetentionDays", () => {
  it.each([
    [undefined, 0],
    ["", 0],
    ["0", 0],
    ["7", 7],
    ["90", 90],
  ])("%j -> %j", (raw, expected) => {
    expect(parseRetentionDays(raw)).toBe(expected);
  });

  it.each(["1", "6", "-5", "ninety", "9.5", "90d"])(
    "refuses %j instead of guessing",
    (raw) => {
      expect(parseRetentionDays(raw)).toBe("invalid");
    }
  );
});

describe("geminiGlobalPerHour / geminiModel", () => {
  it("defaults to 300 per hour and honors 0 (off) and overrides", () => {
    expect(geminiGlobalPerHour(undefined)).toBe(300);
    expect(geminiGlobalPerHour("0")).toBe(0);
    expect(geminiGlobalPerHour("50")).toBe(50);
    expect(geminiGlobalPerHour("lots")).toBe(300);
  });

  it("uses gemini-2.5-flash unless GEMINI_MODEL says otherwise", () => {
    const original = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    expect(geminiModel()).toBe("gemini-2.5-flash");
    process.env.GEMINI_MODEL = "gemini-x";
    expect(geminiModel()).toBe("gemini-x");
    if (original === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = original;
  });
});
