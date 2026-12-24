"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
// This page replaces the root layout, so it has to bring its own styles
import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="mx-auto max-w-xl px-4 py-16">
          <h1 className="font-display text-4xl">The machine is down</h1>
          <p className="mt-3 text-lg text-ink-2">
            An unexpected error occurred. Trying again usually fixes it.
          </p>
          {error.digest && (
            <p className="mt-3 text-sm text-ink-3">ID: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="mt-8 min-h-11 rounded-lg bg-accent px-5 font-semibold text-accent-ink shadow-[0_4px_0_var(--accent-deep)]"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
