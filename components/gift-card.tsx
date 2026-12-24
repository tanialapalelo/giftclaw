import { PrizeBox } from "@/components/claw-machine/prize-box";
import type { GiftSuggestion } from "@/types";

export function GiftCard({
  gift,
  tone,
  children,
}: {
  gift: GiftSuggestion;
  /** Wrapping paper, the same one this gift has inside the machine */
  tone: number;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-4 p-4 sm:p-5">
      <PrizeBox
        tone={tone}
        emoji={gift.emoji || "🎁"}
        className="h-16 w-14 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold leading-snug">{gift.name}</h2>
        <p className="mt-1 text-ink-2">{gift.reason}</p>
        <p className="mt-2 text-sm text-ink-3">
          <span className="font-medium text-ink tabular-nums">
            {gift.priceRange}
          </span>
          {" · "}
          {gift.category}
        </p>
        {children}
      </div>
    </li>
  );
}
