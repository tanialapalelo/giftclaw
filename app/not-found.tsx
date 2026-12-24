import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <ThemedPage>
      <SiteHeader />
      <h1 className="font-display text-4xl">Page not found</h1>
      <p className="mb-8 mt-3 text-lg text-ink-2">
        The link may be missing a few characters, or the profile behind it was
        deleted.
      </p>
      <ButtonLink href="/">Go to the start page</ButtonLink>
    </ThemedPage>
  );
}
