"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { Button } from "@/components/ui/button";
import type { GiftClue } from "@/types";
import { PrizeBox } from "./prize-box";

export function RevealDialog({
  clue,
  tone,
  grabsLeft,
  error,
  reload = false,
  onContinue,
  onSeePicks,
  playStinger,
}: {
  clue: GiftClue;
  tone: number;
  grabsLeft: number;
  /** Set when the server did not record this grab, so it is not a win */
  error?: string;
  /** Trying again needs a fresh page */
  reload?: boolean;
  onContinue: () => void;
  onSeePicks: () => void;
  playStinger?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const playStingerRef = useRef(playStinger);
  useEffect(() => {
    playStingerRef.current = playStinger;
  }, [playStinger]);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  // showModal keeps focus inside and makes the page behind it inert. Closing
  // before the element goes away hands focus back to the Grab button.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  const won = !error;
  useEffect(() => {
    if (!won || !canvasRef.current) return;
    playStingerRef.current?.();
    // Its own canvas: the default one ends up behind the dialog's backdrop
    const fire = confetti.create(canvasRef.current, { resize: true });
    void fire({
      particleCount: 70,
      spread: 75,
      origin: { y: 0.55 },
      colors: ["#facc15", "#f472b6", "#34d399", "#60a5fa", "#c084fc"],
      disableForReducedMotion: true,
    });
    return () => fire.reset();
  }, [won]);

  const canContinue = grabsLeft > 0 || reload;
  const proceed = reload ? () => window.location.reload() : onContinue;
  const dismiss = canContinue ? proceed : onSeePicks;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reveal-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="m-0 h-full max-h-none w-full max-w-none place-items-center overflow-y-auto bg-transparent p-4 short:p-2 backdrop:bg-black/60 open:grid"
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      />
      <div className="w-full max-w-sm short:max-w-xl animate-enter rounded-lg border-4 border-trim bg-reveal p-6 short:p-3 text-center text-reveal-ink">
        {error ? (
          <>
            <h2 id="reveal-title" className="pixel-h2 text-reveal-ink">
              That grab didn&apos;t count
            </h2>
            <p className="mt-2">{error}</p>
          </>
        ) : (
          <>
            <PrizeBox
              tone={tone}
              emoji={clue.emoji}
              className="mx-auto w-32 short:w-16"
            />
            <h2
              id="reveal-title"
              className="mt-5 short:mt-3 pixel-h2 text-reveal-ink"
            >
              Here&apos;s your clue
            </h2>
            <p className="mt-2 text-lg leading-snug">{clue.tagline}</p>
            <p className="mt-3 short:mt-1 text-sm">
              It feels {clue.moodTags.join(" and ")}. What it is stays a secret
              until you get it
            </p>
          </>
        )}

        <div className="mt-6 flex flex-col gap-2 short:mt-3 short:flex-row short:justify-center">
          {canContinue && (
            <Button
              onClick={proceed}
              className="bg-reveal-button! text-reveal-button-ink!"
            >
              {reload
                ? "Load the new gifts"
                : error
                  ? "Try again"
                  : `Grab again, ${grabsLeft} left`}
            </Button>
          )}
          {/* After a failed grab there is nothing new to look at */}
          {!(error && canContinue) && (
            <Button
              variant={canContinue ? "quiet" : "primary"}
              onClick={onSeePicks}
              className={
                canContinue
                  ? "text-reveal-ink! decoration-current!"
                  : "bg-reveal-button! text-reveal-button-ink!"
              }
            >
              See your picks
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
