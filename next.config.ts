import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // Self-hosting: `next build` emits .next/standalone, a minimal server with
  // only the files the app needs. The production Dockerfile runs it.
  output: "standalone",
  // Identifies the build so a browser holding an older page reloads cleanly
  // after a deploy instead of calling a server action the new build lacks.
  // Set by the image build (DEPLOYMENT_ID build arg); unset in local dev.
  deploymentId: process.env.DEPLOYMENT_ID || undefined,
  experimental: {
    // Enables React's taint APIs (lib/taint.ts) so receiver-facing data
    // can't be passed whole to a client component by mistake
    taint: true,
    serverActions: {
      // Default is 1 MB. Real payloads (a friend profile, one gift snapshot)
      // are a few KB, so cap well below that to limit JSONB stuffing.
      bodySizeLimit: "64kb",
    },
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          isDev: process.env.NODE_ENV === "development",
          sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
          enforceCsp:
            process.env.NODE_ENV === "production" &&
            process.env.CSP_REPORT_ONLY !== "1",
        }),
      },
    ];
  },
};

// Sentry's build plugin (source map upload, route instrumentation) is only
// applied when browser reporting is built in. The server side reports through
// instrumentation.ts whenever SENTRY_DSN is set at runtime, with or without it.
export default process.env.NEXT_PUBLIC_SENTRY_DSN
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      // Only print logs for uploading source maps in CI
      silent: !process.env.CI,
      // Source maps are only uploaded when SENTRY_AUTH_TOKEN is present
      widenClientFileUpload: Boolean(process.env.SENTRY_AUTH_TOKEN),
      webpack: {
        treeshake: {
          removeDebugLogging: true,
        },
      },
    })
  : nextConfig;
