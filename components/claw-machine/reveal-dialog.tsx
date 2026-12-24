"use client";

import { useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { Button } from "@/components/ui/button";
import type { GiftClue } from "@/types";
import { PrizeBox } from "./prize-box";

export function RevealDialog({
  clue,
  tone,
  grabsLeft,
  error,
  onContinue,
  onSeePicks,
  playStinger,
}: {
  clue: GiftClue;
  tone: number;
  grabsLeft: number;
  /** Set when the server did not record this grab, so it is not a win */
  error?: string;
  onContinue: () => void;
  onSeePicks: () => void;
  playStinger?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const playStingerRef = useRef(playStinger);
  useEffect(() => {
    playStingerRef.current = playStinger;
  }, [playStinger]);

  const won = !error;
  useEffect(() => {
    const dialog = dialogRef.current;
    // showModal keeps focus inside and makes the page behind it inert
    if (dialog && !dialog.open) dialog.showModal();
    if (!won) return;
    playStingerRef.current?.();
    void confetti({
      particleCount: 70,
      spread: 75,
      origin: { y: 0.55 },
      colors: ["#e4574a", "#2f8fa3", "#f2b233", "#4a9b62", "#d66a9a"],
      disableForReducedMotion: true,
    });
  }, [won]);

  const canContinue = grabsLeft > 0;
  const dismiss = canContinue ? onContinue : onSeePicks;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reveal-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm animate-enter rounded-2xl border border-line bg-surface p-6 text-center text-ink backdrop:bg-black/60"
    >
      {error ? (
        <>
          <h2 id="reveal-title" className="font-display text-2xl">
            That grab didn&apos;t count
          </h2>
          <p className="mt-2 text-ink-2">{error}</p>
        </>
      ) : (
        <>
          <PrizeBox tone={tone} emoji={clue.emoji} className="mx-auto w-32" />
          <h2 id="reveal-title" className="mt-4 font-display text-2xl">
            Here&apos;s your clue
          </h2>
          <p className="mt-2 text-lg leading-snug">{clue.tagline}</p>
          <p className="mt-2 text-sm text-ink-2">
            It feels {clue.moodTags.join(" and ")}. What it is stays a secret
            until you get it
          </p>
        </>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {canContinue && (
          <Button onClick={onContinue}>
            {error
              ? "Try again"
              : `Grab again, ${grabsLeft} ${grabsLeft === 1 ? "token" : "tokens"} left`}
          </Button>
        )}
        {/* After a failed grab there is nothing new to look at */}
        {!(error && canContinue) && (
          <Button
            variant={canContinue ? "quiet" : "primary"}
            onClick={onSeePicks}
          >
            See your picks
          </Button>
        )}
      </div>
    </dialog>
  );
}
