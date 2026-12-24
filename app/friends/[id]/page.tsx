import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { getFriend } from "@/lib/actions/friend";
import { getGameResultsForFriend } from "@/lib/actions/game";
import { toThemeKey } from "@/lib/themes";
import { CopyLinkButton } from "@/components/copy-link-button";
import { DeleteProfileButton } from "@/components/delete-profile-button";
import { GiftCard } from "@/components/gift-card";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { formatBudget, type CurrencyCode } from "@/lib/currency";
import { formatDeadline } from "@/lib/format-date";
import { isLinkExpired } from "@/lib/link-expiry";
import { isValidUUID } from "@/lib/utils";
import { getVibeFromGift } from "@/lib/vibe";
import { MAX_ATTEMPTS } from "@/lib/constants";

export default async function FriendPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isValidUUID(id)) notFound();

  const friend = await getFriend(id);
  if (!friend) notFound();

  const gameData = await getGameResultsForFriend(friend.id);
  const results = [...(gameData?.results ?? [])].sort(
    (a, b) => a.grabIndex - b.grabIndex
  );
  const totalPlays = gameData?.totalCount ?? 0;
  const hasResults = totalPlays > 0;
  const grabsLeft = Math.max(0, MAX_ATTEMPTS - totalPlays);

  const validUntil = friend.validUntil ? new Date(friend.validUntil) : null;
  const isExpired = isLinkExpired(validUntil);

  const currency = (friend.currency ?? "IDR") as CurrencyCode;
  const budget = formatBudgetRange(
    friend.budgetMin,
    friend.budgetMax,
    currency
  );

  return (
    <ThemedPage theme={toThemeKey(friend.theme)}>
      <RefreshOnFocus signal={`${friend.updatedAt}:${totalPlays}`} />
      <SiteHeader />

      <h1 className="font-display text-4xl break-words">
        {friend.name}&apos;s machine
      </h1>
      <p className="mt-2 text-lg text-ink-2">
        {hasResults
          ? grabsLeft > 0
            ? `${totalPlays} of ${MAX_ATTEMPTS} grabs used so far.`
            : "All grabs used. Time to go shopping."
          : isExpired
            ? "Nobody played before the link closed."
            : "Look over the gifts, then send the link."}
      </p>

      {/* Bookmarking matters: there is no account to come back through */}
      {!hasResults && (
        <p className="mt-2 text-ink-3">
          Bookmark this page. It&apos;s the only way back to the results from
          another device.
        </p>
      )}

      {hasResults && (
        <section className="mt-8">
          <h2 className="mb-3 font-display text-2xl">What to buy</h2>
          <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
            {results.map((result) => (
              <GiftCard
                key={result.id}
                gift={result.giftSnapshot}
                tone={result.grabIndex - 1}
              >
                <p className="mt-3 border-t border-line pt-3 text-sm text-ink-2">
                  {friend.name} only saw this clue:{" "}
                  {getVibeFromGift(result.giftSnapshot).tagline}
                </p>
              </GiftCard>
            ))}
          </ol>
        </section>
      )}

      {/* Nothing left to share once every grab is used */}
      {grabsLeft > 0 && (
        <section className="mt-8">
          {isExpired ? (
            <Notice title="The play link has closed">
              Edit the profile and set a later date to open it again.
            </Notice>
          ) : (
            <Panel>
              <h2 className="font-display text-2xl">
                Send this to {friend.name}
              </h2>
              <p className="mb-4 mt-1 text-ink-2">
                Your budget and notes stay on this page.
                {validUntil &&
                  ` The link closes after ${formatDeadline(validUntil)}.`}
              </p>
              <CopyLinkButton path={`/play/${friend.shareToken}`} />
            </Panel>
          )}
        </section>
      )}

      <div className="mt-6">
        <ButtonLink
          href={`/friends/${id}/gifts`}
          variant="secondary"
          className="w-full"
        >
          See all eight gifts
        </ButtonLink>
      </div>

      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-2xl">What you told us</h2>
          <ButtonLink href={`/friends/${id}/edit`} variant="quiet">
            <Pencil aria-hidden size={16} />
            Edit
          </ButtonLink>
        </div>
        <dl className="divide-y divide-line border-y border-line">
          <Detail label="Interests" value={friend.interests.join(", ")} />
          <Detail label="Hobbies" value={friend.hobbies.join(", ")} />
          <Detail label="Dislikes" value={friend.dislikes.join(", ")} />
          <Detail label="Budget" value={budget} />
          <Detail label="Notes" value={friend.notes} />
        </dl>
      </section>

      <div className="mt-10">
        <DeleteProfileButton id={id} name={friend.name} />
      </div>
    </ThemedPage>
  );
}

function formatBudgetRange(
  min: number | null,
  max: number | null,
  currency: CurrencyCode
): string | null {
  if (min && max) {
    return `${formatBudget(min, currency)} to ${formatBudget(max, currency)}`;
  }
  if (min) return `From ${formatBudget(min, currency)}`;
  if (max) return `Up to ${formatBudget(max, currency)}`;
  return null;
}

function Detail({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="gap-4 py-3 sm:flex">
      <dt className="w-28 shrink-0 text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  );
}
