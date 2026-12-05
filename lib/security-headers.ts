// Response headers applied to every route via next.config.ts `headers()`.
//
// In production the CSP is enforced (Content-Security-Policy). Set
// CSP_REPORT_ONLY=1 at build time to ship it as Content-Security-Policy-Report-Only
// instead, which logs violations in the browser without blocking anything.
// HSTS is not set here: nginx sets it, because only nginx knows the request
// really arrived over HTTPS (deploy/nginx/giftclaw.conf.example).

// Origin of the Sentry ingest endpoint in a DSN (https://KEY@HOST/PROJECT_ID),
// or null for a missing or malformed DSN.
export function sentryIngestOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+|\/+$/g, "");
    if (!url.username || !projectId) return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Turns a Sentry DSN into its CSP report endpoint, so violations land in
// Sentry next to the app's other errors. Returns null for a missing or
// malformed DSN; the policy still applies, violations just only show up in
// the browser console.
export function sentryCspReportUri(dsn: string | undefined): string | null {
  const origin = sentryIngestOrigin(dsn);
  if (!origin || !dsn) return null;
  const url = new URL(dsn);
  const projectId = url.pathname.replace(/^\/+|\/+$/g, "");
  return `${origin}/api/${projectId}/security/?sentry_key=${url.username}`;
}

export function buildCsp({
  isDev,
  reportUri,
  connectOrigins = [],
}: {
  isDev: boolean;
  reportUri: string | null;
  // Extra origins the browser may send data to (the Sentry ingest origin,
  // when browser error reporting is built in).
  connectOrigins?: string[];
}): string {
  const directives = [
    "default-src 'self'",
    // Next.js injects inline bootstrap scripts; dev mode also needs eval for
    // React's debugging tools and HMR.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    // next/font self-hosts the Google fonts, so no font origins are needed.
    "font-src 'self'",
    ["connect-src 'self'", ...connectOrigins].join(" "),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (reportUri) directives.push(`report-uri ${reportUri}`);
  return directives.join("; ");
}

export function securityHeaders({
  isDev,
  sentryDsn,
  enforceCsp = false,
}: {
  isDev: boolean;
  sentryDsn: string | undefined;
  enforceCsp?: boolean;
}): { key: string; value: string }[] {
  const ingest = sentryIngestOrigin(sentryDsn);
  const csp = buildCsp({
    isDev,
    reportUri: sentryCspReportUri(sentryDsn),
    connectOrigins: ingest ? [ingest] : [],
  });

  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Share links are capability URLs; never leak them to third parties.
    { key: "Referrer-Policy", value: "no-referrer" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value:
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    },
    {
      key: enforceCsp
        ? "Content-Security-Policy"
        : "Content-Security-Policy-Report-Only",
      value: csp,
    },
  ];
}
