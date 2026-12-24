import { notFound } from "next/navigation";
import { getFriend } from "@/lib/actions/friend";
import { getGameResultCountForFriend } from "@/lib/actions/game";
import { SiteHeader, ThemedPage } from "@/components/themed-page";
import { FriendForm } from "@/components/friend-form";
import { isValidUUID } from "@/lib/utils";
import { toThemeKey } from "@/lib/themes";

export default async function EditFriendPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isValidUUID(id)) notFound();

  const friend = await getFriend(id);
  if (!friend) notFound();

  const playCount = await getGameResultCountForFriend(id);

  return (
    <ThemedPage>
      <SiteHeader />
      <h1 className="font-display text-4xl break-words">
        Edit {friend.name}&apos;s profile
      </h1>
      <p className="mb-8 mt-2 text-lg text-ink-2">
        Changing what they like or your budget fills the machine with new gifts.
      </p>
      <FriendForm
        friendId={id}
        hasPlayed={playCount > 0}
        initialData={{
          name: friend.name,
          interests: friend.interests,
          hobbies: friend.hobbies,
          dislikes: friend.dislikes,
          budgetMin: friend.budgetMin,
          budgetMax: friend.budgetMax,
          notes: friend.notes,
          theme: toThemeKey(friend.theme),
          currency: friend.currency,
          validUntil: friend.validUntil,
        }}
      />
    </ThemedPage>
  );
}
