import type { GiftClue } from "@/types";

// What the receiver may see of each pick: the clue, never the gift's name
export function PickList({ clues }: { clues: GiftClue[] }) {
  return (
    <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
      {clues.map((vibe, i) => {
        return (
          <li key={i} className="flex items-start gap-4 p-4">
            <span
              aria-hidden
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-field text-2xl"
            >
              {vibe.emoji}
            </span>
            <div>
              <p className="font-medium leading-snug">{vibe.tagline}</p>
              <p className="mt-1 text-sm text-ink-3">
                Feels {vibe.moodTags.join(" and ")}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
