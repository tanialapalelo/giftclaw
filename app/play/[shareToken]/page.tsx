import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getFriendByShareToken } from "@/lib/actions/friend";
import { getGiftSuggestionsByShareToken } from "@/lib/actions/gift";
import { getPicksForReceiver } from "@/lib/actions/game";
import { toThemeKey } from "@/lib/themes";
import { formatDeadline } from "@/lib/format-date";
import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { Notice } from "@/components/ui/notice";
import { isValidUUID } from "@/lib/utils";
import { PlayClient } from "@/components/play-client";
import { MAX_ATTEMPTS } from "@/lib/constants";
import { isLinkExpired } from "@/lib/link-expiry";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  if (!isValidUUID(shareToken)) return {};
  const friend = await getFriendByShareToken(shareToken);
  if (!friend) return {};
  return {
    title: `Play for ${friend.name}`,
    description: `Someone filled a claw machine with gift ideas for ${friend.name}. Three grabs, no spoilers.`,
    openGraph: {
      title: `${friend.name}, there's a gift in here for you`,
      description: "Play the claw machine and see what you catch.",
    },
    robots: { index: false, follow: false },
  };
}

export default async function PlayPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await params;

  if (!isValidUUID(shareToken)) notFound();

  const friend = await getFriendByShareToken(shareToken);
  if (!friend) notFound();

  const themeKey = toThemeKey(friend.theme);
  const validUntil = friend.validUntil ? new Date(friend.validUntil) : null;

  if (validUntil && isLinkExpired(validUntil)) {
    return (
      <ThemedPage theme={themeKey}>
        <SiteHeader />
        <h1 className="font-display text-3xl">This machine is closed</h1>
        <p className="mt-3 text-lg text-ink-2">
          The link stopped working after {formatDeadline(validUntil)}. If you
          still want a turn, ask whoever sent it to set a new date.
        </p>
      </ThemedPage>
    );
  }

  const gameData = await getPicksForReceiver(shareToken);
  const alreadyPlayedCount = gameData?.totalCount ?? 0;
  const previousResults = gameData?.picks ?? null;

  const result = await getGiftSuggestionsByShareToken(shareToken);

  if ("error" in result) {
    return (
      <ThemedPage theme={themeKey}>
        <SiteHeader />
        <Notice title="The machine isn't ready yet">
          {result.error} Reload the page to try again.
        </Notice>
      </ThemedPage>
    );
  }

  return (
    <ThemedPage theme={themeKey}>
      <PlayClient
        themeKey={themeKey}
        friend={{
          name: friend.name,
          interests: friend.interests,
          hobbies: friend.hobbies,
        }}
        gifts={result.gifts}
        giftsVersion={result.version}
        shareToken={shareToken}
        previousResults={previousResults}
        alreadyPlayedCount={alreadyPlayedCount}
        validUntil={validUntil?.toISOString() ?? null}
        maxAttempts={MAX_ATTEMPTS}
      />
    </ThemedPage>
  );
}
