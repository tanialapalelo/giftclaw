import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/lib/logger";

const FRIEND_ID = "a3f2c1d0-4e5f-4a6b-8c9d-0e1f2a3b4c5d";

describe("logger", () => {
  const originalLevel = process.env.LOG_LEVEL;
  let out: ReturnType<typeof vi.spyOn>;
  let err: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    delete process.env.LOG_LEVEL;
    out = vi.spyOn(console, "log").mockImplementation(() => {});
    err = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalLevel === undefined) delete process.env.LOG_LEVEL;
    else process.env.LOG_LEVEL = originalLevel;
  });

  it("writes one JSON object per line with level, time and message", () => {
    logger.info("hello", { count: 2 });
    const line = JSON.parse(out.mock.calls[0][0] as string);
    expect(line).toMatchObject({ level: "info", msg: "hello", count: 2 });
    expect(new Date(line.time).toString()).not.toBe("Invalid Date");
  });

  it("sends errors to stderr", () => {
    logger.error("boom");
    expect(err).toHaveBeenCalledTimes(1);
    expect(out).not.toHaveBeenCalled();
  });

  it("never lets personal data or capability ids into a line", () => {
    logger.error("failed", {
      err: new Error(`could not find ${FRIEND_ID}`),
      name: "Secret Sam",
      notes: "owes money",
      route: `/friends/${FRIEND_ID}`,
    });
    const text = err.mock.calls[0][0] as string;
    expect(text).not.toContain(FRIEND_ID);
    expect(text).not.toContain("Secret Sam");
    expect(text).not.toContain("owes money");
    expect(text).toContain("/friends/[id]");
  });

  it("respects LOG_LEVEL", () => {
    process.env.LOG_LEVEL = "error";
    logger.info("quiet");
    logger.warn("quiet");
    expect(out).not.toHaveBeenCalled();
    logger.error("loud");
    expect(err).toHaveBeenCalledTimes(1);
  });
});
