import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { purgeMock } = vi.hoisted(() => ({ purgeMock: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/retention", () => ({ purgeExpiredFriends: purgeMock }));

import { GET } from "@/app/api/cron/maintenance/route";

const SECRET = "s".repeat(40);

function call(headers?: Record<string, string>, query = "") {
  return GET(
    new Request(`http://localhost/api/cron/maintenance${query}`, { headers })
  );
}

describe("GET /api/cron/maintenance", () => {
  const originalSecret = process.env.CRON_SECRET;
  const originalRetention = process.env.RETENTION_DAYS;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = SECRET;
    delete process.env.RETENTION_DAYS;
    purgeMock.mockResolvedValue({
      retention: "off",
      matched: 0,
      deleted: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
    if (originalRetention === undefined) delete process.env.RETENTION_DAYS;
    else process.env.RETENTION_DAYS = originalRetention;
  });

  it("rejects a request with no credentials", async () => {
    expect((await call()).status).toBe(401);
    expect(purgeMock).not.toHaveBeenCalled();
  });

  it("rejects a wrong secret", async () => {
    const response = await call({ Authorization: `Bearer ${"x".repeat(40)}` });
    expect(response.status).toBe(401);
  });

  it.each(["Bearer undefined", "Bearer ", "Bearer"])(
    "fails closed when CRON_SECRET is unset, even for %j",
    async (header) => {
      delete process.env.CRON_SECRET;
      expect((await call({ Authorization: header })).status).toBe(401);
    }
  );

  it("does nothing when RETENTION_DAYS is unset", async () => {
    const response = await call({ Authorization: `Bearer ${SECRET}` });
    expect(response.status).toBe(200);
    expect(purgeMock).toHaveBeenCalledWith(expect.anything(), 0, {
      dryRun: false,
    });
    expect(await response.json()).toMatchObject({
      ok: true,
      retention: "off",
    });
  });

  it("passes RETENTION_DAYS and the dry-run flag to the purge", async () => {
    process.env.RETENTION_DAYS = "90";
    await call({ Authorization: `Bearer ${SECRET}` }, "?dryRun=1");
    expect(purgeMock).toHaveBeenCalledWith(expect.anything(), 90, {
      dryRun: true,
    });
  });

  it("refuses to run with a dangerous RETENTION_DAYS", async () => {
    process.env.RETENTION_DAYS = "1";
    const response = await call({ Authorization: `Bearer ${SECRET}` });
    expect(response.status).toBe(500);
    expect(purgeMock).not.toHaveBeenCalled();
  });

  it("reports a failure without leaking the error", async () => {
    purgeMock.mockRejectedValue(new Error("relation friends: Secret Sam"));
    const response = await call({ Authorization: `Bearer ${SECRET}` });
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("Secret");
  });
});
