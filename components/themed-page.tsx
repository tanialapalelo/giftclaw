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
    <div
      data-cabinet={theme}
      className="page-pattern flow-root min-h-dvh bg-page text-ink"
    >
      <div
        className={`mx-auto px-4 pb-16 ${wide ? "max-w-6xl" : "max-w-xl short:max-w-3xl"}`}
      >
        {children}
      </div>
    </div>
  );
}

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="mb-4 flex h-16 items-center justify-between short:mb-1 short:h-12">
      <Link href="/" className="py-3 font-display text-sm text-title">
        GiftClaw
      </Link>
      {children}
    </header>
  );
}
