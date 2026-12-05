import {
  buildCsp,
  securityHeaders,
  sentryCspReportUri,
  sentryIngestOrigin,
} from "@/lib/security-headers";
import { metadata as friendsMetadata } from "@/app/friends/layout";

describe("sentryCspReportUri", () => {
  it("builds the Sentry security endpoint from a DSN", () => {
    expect(
      sentryCspReportUri("https://abc123@o42.ingest.us.sentry.io/4507")
    ).toBe(
      "https://o42.ingest.us.sentry.io/api/4507/security/?sentry_key=abc123"
    );
  });

  it.each([
    undefined,
    "",
    "https://.......",
    "not a url",
    "https://o1.ingest.sentry.io/1",
  ])("returns null for unusable DSN %j", (dsn) => {
    expect(sentryCspReportUri(dsn)).toBeNull();
  });
});

describe("sentryIngestOrigin", () => {
  it("returns the DSN origin", () => {
    expect(
      sentryIngestOrigin("https://abc123@o42.ingest.us.sentry.io/4507")
    ).toBe("https://o42.ingest.us.sentry.io");
  });

  it("returns null for a missing or unusable DSN", () => {
    expect(sentryIngestOrigin(undefined)).toBeNull();
    expect(sentryIngestOrigin("nope")).toBeNull();
  });
});

describe("buildCsp", () => {
  it("allows only itself to connect when no error reporting is built in", () => {
    const csp = buildCsp({ isDev: false, reportUri: null });
    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain("sentry");
  });

  it("adds the Sentry ingest origin when one is given", () => {
    const csp = buildCsp({
      isDev: false,
      reportUri: null,
      connectOrigins: ["https://o1.ingest.sentry.io"],
    });
    expect(csp).toContain("connect-src 'self' https://o1.ingest.sentry.io;");
  });

  it("allows self and blocks framing and plugins", () => {
    const csp = buildCsp({ isDev: false, reportUri: null });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("report-uri");
  });

  it("allows eval only in dev", () => {
    expect(buildCsp({ isDev: true, reportUri: null })).toContain(
      "'unsafe-eval'"
    );
  });

  it("appends report-uri when given", () => {
    expect(
      buildCsp({ isDev: false, reportUri: "https://r.example/x" })
    ).toMatch(/; report-uri https:\/\/r\.example\/x$/);
  });
});

describe("securityHeaders", () => {
  it("enforces the CSP when asked to", () => {
    const headers = Object.fromEntries(
      securityHeaders({
        isDev: false,
        sentryDsn: undefined,
        enforceCsp: true,
      }).map((h) => [h.key, h.value])
    );
    expect(headers["Content-Security-Policy"]).toContain("default-src 'self'");
    expect(headers["Content-Security-Policy-Report-Only"]).toBeUndefined();
  });

  it("ships the CSP as report-only by default alongside the baseline headers", () => {
    const headers = Object.fromEntries(
      securityHeaders({ isDev: false, sentryDsn: undefined }).map((h) => [
        h.key,
        h.value,
      ])
    );
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Content-Security-Policy-Report-Only"]).toBeDefined();
    expect(headers["Content-Security-Policy"]).toBeUndefined();
  });
});

describe("friends layout metadata", () => {
  it("opts every /friends/* page out of indexing", () => {
    expect(friendsMetadata.robots).toEqual({ index: false, follow: false });
  });
});
