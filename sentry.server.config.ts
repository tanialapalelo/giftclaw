// Server-side Sentry. Loaded by instrumentation.ts only when SENTRY_DSN is
// set, so with no DSN the SDK is never initialized.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { scrubSentryEvent } from "@/lib/privacy";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT || "production",
  enabled: process.env.NODE_ENV === "production",

  // Errors only. Tracing adds memory and CPU on a small shared server and
  // records URLs that hold capability tokens.
  tracesSampleRate: 0,
  enableLogs: false,
  sendDefaultPii: false,

  // Last line of defense: whatever the app attaches, no personal data,
  // capability URL, cookie, header or request body leaves the server.
  beforeSend: (event) => scrubSentryEvent(event),
  beforeSendTransaction: (event) => scrubSentryEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubSentryEvent(breadcrumb),
});
