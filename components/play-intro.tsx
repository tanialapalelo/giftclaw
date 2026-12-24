"use client";

import { PrizeBox } from "@/components/claw-machine/prize-box";
import { Button } from "@/components/ui/button";

const MAX_TAGS = 6;

export function PlayIntro({
  name,
  interests,
  hobbies,
  giftCount,
  maxAttempts,
  onPlay,
}: {
  name: string;
  interests: string[];
  hobbies: string[];
  giftCount: number;
  maxAttempts: number;
  onPlay: () => void;
}) {
  // The same word may be both an interest and a hobby
  const tags = [...new Set([...interests, ...hobbies])]
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_TAGS);

  return (
    <div className="animate-enter">
      {/* A shelf of wrapped prizes in the cabinet's colors */}
      <div className="overflow-hidden rounded-2xl bg-cab p-3 shadow-[0_6px_0_var(--cab-deep)]">
        <div className="flex items-end justify-center gap-2 overflow-hidden rounded-lg border-4 border-cab-deep bg-glass px-4 pt-10">
          {[0, 1, 2, 3, 4].map((tone) => (
            <PrizeBox
              key={tone}
              tone={tone}
              className={tone % 2 ? "w-1/6 max-w-20" : "w-1/5 max-w-24"}
            />
          ))}
        </div>
      </div>

      <h1 className="mt-8 font-display text-4xl leading-tight text-balance break-words">
        {name}, there&apos;s a gift in here for you
      </h1>
      <p className="mt-3 text-lg text-ink-2">
        Someone filled this claw machine with {giftCount} gift ideas and wants
        you to choose.
      </p>

      <ol className="mt-6 space-y-3">
        {[
          `You have ${maxAttempts} tokens. Each one buys a grab`,
          "Every box gives you a clue, not the answer",
          "They see what you caught, so they know what to buy",
        ].map((rule, i) => (
          <li key={rule} className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-accent-deep bg-accent text-sm font-semibold tabular-nums text-accent-ink"
            >
              {i + 1}
            </span>
            {rule}
          </li>
        ))}
      </ol>

      <Button onClick={onPlay} className="mt-8 w-full text-lg">
        Start playing
      </Button>

      {tags.length > 0 && (
        <p className="mt-6 text-sm text-ink-3">
          Picked with these in mind: {tags.join(", ")}
        </p>
      )}
    </div>
  );
}
