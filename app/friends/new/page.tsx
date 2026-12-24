import { FriendForm } from "@/components/friend-form";
import { SiteHeader, ThemedPage } from "@/components/themed-page";

export const metadata = {
  title: "Fill a machine",
};

export default function NewFriendPage() {
  return (
    <ThemedPage>
      <SiteHeader />
      <h1 className="font-display text-4xl">Who is it for?</h1>
      <p className="mb-8 mt-2 text-lg text-ink-2">
        The more specific you are, the better the eight ideas will be.
      </p>
      <FriendForm />
    </ThemedPage>
  );
}
