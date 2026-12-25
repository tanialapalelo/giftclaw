"use client";

import { Clawbot } from "@/components/clawbot";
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
    <div className="animate-enter pt-4 text-center">
      <p className="font-display text-[0.6875rem] leading-relaxed text-ink-2">
        Someone prepared a gift for
      </p>
      <h1 className="mt-2 pixel-h1">{name}</h1>

      {tags.length > 0 && (
        <>
          <p className="mt-7 text-sm text-ink-2">You&apos;re into</p>
          <ul className="mt-2 flex flex-wrap justify-center gap-2">
            {tags.map((tag) => (
              <li
                key={tag}
                className="max-w-full truncate rounded-full border border-trim bg-cab px-3 py-1 text-sm text-white"
              >
                {tag}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-10">
        <Clawbot className="mx-auto h-20 w-24" />
        <div className="relative mt-4 rounded-lg border-2 border-trim bg-surface p-5 text-left">
          <span
            aria-hidden
            className="absolute -top-2.5 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-l-2 border-t-2 border-trim bg-surface"
          />
          <p className="font-display text-xs leading-relaxed">
            I&apos;m CLAWBOT. There are {giftCount} gifts in my machine.
          </p>
          <ul className="mt-4 space-y-2 text-ink-2">
            <li>You get {maxAttempts} grabs. Move the claw, then hit Grab.</li>
            <li>Every box gives you a clue, not the answer.</li>
            <li>They see what you caught, so they know what to buy.</li>
          </ul>
        </div>
      </div>

      <Button onClick={onPlay} className="mt-6 min-h-14 w-full text-sm!">
        Play now
      </Button>
    </div>
  );
}
