"use client";

import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { Button, ButtonLink } from "@/components/ui/button";

export function ErrorDisplay({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ThemedPage>
      <SiteHeader />
      <h1 className="font-display text-4xl">The machine jammed</h1>
      <p className="mt-3 text-lg text-ink-2">
        An unexpected error occurred. Trying again usually fixes it.
      </p>
      {error.digest && (
        <p className="mt-3 text-sm text-ink-3">ID: {error.digest}</p>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Go to the start page
        </ButtonLink>
      </div>
    </ThemedPage>
  );
}
