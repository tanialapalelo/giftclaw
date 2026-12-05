import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { logger } from "@/lib/logger";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Fail fast: a production container with a missing or malformed setting
  // exits here, listing the setting names, instead of failing per request.
  if (process.env.NODE_ENV === "production") {
    const { assertProductionEnv } = await import("./lib/env");
    assertProductionEnv();
  }

  // Error reporting is optional and off unless SENTRY_DSN is set.
  if (process.env.SENTRY_DSN) {
    await import("./sentry.server.config");
  }
}

// Every server error reaches the log (as one scrubbed JSON line) and, when
// Sentry is configured, Sentry. Only the route pattern and request kind are
// logged: `request.path` holds capability URLs such as /friends/<uuid>.
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  logger.error("request failed", {
    err,
    method: request.method,
    route: context.routePath,
    routeType: context.routeType,
    digest:
      typeof err === "object" && err !== null && "digest" in err
        ? String(err.digest)
        : undefined,
  });
  Sentry.captureRequestError(err, request, context);
};
