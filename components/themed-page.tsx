import Link from "next/link";
import type { ThemeKey } from "@/lib/themes";

// Every page's shell: paints the chosen cabinet's colors and keeps one column.
export function ThemedPage({
  theme = "classic",
  wide = false,
  children,
}: {
  theme?: ThemeKey;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div data-cabinet={theme} className="min-h-dvh bg-page text-ink">
      <div className={`mx-auto px-4 pb-16 ${wide ? "max-w-6xl" : "max-w-xl"}`}>
        {children}
      </div>
    </div>
  );
}

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="mb-4 flex h-16 items-center justify-between">
      <Link href="/" className="font-display text-xl">
        GiftClaw
      </Link>
      {children}
    </header>
  );
}
