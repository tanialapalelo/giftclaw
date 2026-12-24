import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getFriend } from "@/lib/actions/friend";
import { getGiftSuggestions } from "@/lib/actions/gift";
import { toThemeKey } from "@/lib/themes";
import { GiftCard } from "@/components/gift-card";
import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { isValidUUID } from "@/lib/utils";
import type { GiftSuggestion } from "@/types";

export default async function GiftsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isValidUUID(id)) notFound();

  const friend = await getFriend(id);
  if (!friend) notFound();

  const result = await getGiftSuggestions(id);

  return (
    <ThemedPage theme={toThemeKey(friend.theme)}>
      <SiteHeader />
      <h1 className="font-display text-4xl break-words">
        In {friend.name}&apos;s machine
      </h1>

      {"error" in result ? (
        <div className="mt-6">
          <Notice title="No gift ideas yet">
            {result.error}
            {"remaining" in result && " Then reload this page."}
          </Notice>
        </div>
      ) : (
        <>
          <p className="mt-2 text-lg text-ink-2">
            {friend.name} only ever sees clues, so these are for you. Not quite
            right? Edit the profile to get a new set.
          </p>
          <ol className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
            {(result.suggestions as GiftSuggestion[]).map((gift, i) => (
              <GiftCard key={i} gift={gift} tone={i} />
            ))}
          </ol>
        </>
      )}

      <div className="mt-8">
        <ButtonLink href={`/friends/${id}`} className="w-full">
          <ArrowLeft aria-hidden size={18} />
          Back to the profile
        </ButtonLink>
      </div>
    </ThemedPage>
  );
}
