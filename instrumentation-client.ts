// Browser-side Sentry. NEXT_PUBLIC_SENTRY_DSN is inlined at build time, so
// browser reporting is a build-time choice (docs/runbooks/deploy.md). With no
// DSN the SDK stays disabled and sends nothing.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { scrubSentryEvent } from "@/lib/privacy";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn) && process.env.NODE_ENV === "production",

  // Errors only, and no Session Replay: replays record what is on screen
  // (friend names, notes) and page URLs (capability links). Whether to use
  // them at all is an open privacy decision (docs/runbooks/open-decisions.md).
  tracesSampleRate: 0,
  enableLogs: false,
  sendDefaultPii: false,

  beforeSend: (event) => scrubSentryEvent(event),
  beforeSendTransaction: (event) => scrubSentryEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubSentryEvent(breadcrumb),
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
