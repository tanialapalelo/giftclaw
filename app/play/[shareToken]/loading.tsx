import { LoadingBar } from "@/components/loading-bar";
import { SiteHeader, ThemedPage } from "@/components/themed-page";

export default function PlayLoading() {
  return (
    <ThemedPage>
      <SiteHeader />
      <LoadingBar label="Filling the machine" />
    </ThemedPage>
  );
}
