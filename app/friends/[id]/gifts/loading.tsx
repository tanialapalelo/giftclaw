import { LoadingBar } from "@/components/loading-bar";
import { SiteHeader, ThemedPage } from "@/components/themed-page";

export default function GiftsLoading() {
  return (
    <ThemedPage>
      <SiteHeader />
      <LoadingBar
        label="Choosing eight gifts"
        hint="The first time takes up to half a minute."
      />
    </ThemedPage>
  );
}
