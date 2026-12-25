"use client";

import { useEffect, useRef } from "react";
import type { ClawMachine, ClawPhase } from "@/hooks/use-claw-machine";
import { Button } from "@/components/ui/button";
import { Stage, type Prize } from "./stage";

const STATUS: Record<ClawPhase, string> = {
  moving: "Line up the claw, then grab",
  dropping: "Going down",
  grabbing: "Got hold of one",
  lifting: "Coming up",
  carrying: "Hold on tight",
  releasing: "Into the chute",
  result: "Opening",
};

const HOLD_DELAY_MS = 220;
const HOLD_REPEAT_MS = 90;

const PAD =
  "bevel flex h-14 items-center justify-center font-display uppercase transition-[filter] duration-100 hover:not-aria-disabled:brightness-110 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

// Steps once per click, and keeps moving while held down
function MoveButton({
  label,
  disabled,
  onStep,
  children,
}: {
  label: string;
  disabled: boolean;
  onStep: () => void;
  children: React.ReactNode;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  // A grab can start while this button is still held down
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);

  const repeatAfter = (delay: number) => {
    timer.current = setTimeout(() => {
      onStep();
      repeatAfter(HOLD_REPEAT_MS);
    }, delay);
  };

  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      // Mouse clicks leave focus alone, so space still grabs afterwards
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0 || disabled) return;
        stop();
        onStep();
        repeatAfter(HOLD_DELAY_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      // detail 0 = keyboard or assistive tech; pointers were handled above
      onClick={(e) => e.detail === 0 && onStep()}
      className={`${PAD} w-14 sm:w-16 touch-none bg-move text-lg text-move-ink`}
    >
      {children}
    </button>
  );
}

function Tokens({ left, total }: { left: number; total: number }) {
  return (
    <div
      role="img"
      aria-label={`${left} of ${total} grabs left`}
      className="flex shrink-0 gap-1.5"
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-4 w-4 rounded-full border-2 ${
            i < left ? "border-black/30 bg-accent" : "border-line bg-page"
          }`}
        />
      ))}
    </div>
  );
}

// The bulbs only run while the machine is working
function Bulbs({ running }: { running: boolean }) {
  return (
    <span aria-hidden className="flex gap-1.5">
      {[0, 1].map((i) => (
        <span
          key={i}
          className={`h-2 w-2 rounded-full bg-trim ${running ? "animate-bulb" : ""}`}
          style={{ animationDelay: `${i * 0.25}s` }}
        />
      ))}
    </span>
  );
}

export function Cabinet({
  machine,
  prizes,
  tokens,
  onGrab,
}: {
  machine: ClawMachine;
  prizes: Prize[];
  tokens?: { left: number; total: number };
  onGrab: () => void;
}) {
  const { phase, move, shuffle } = machine;
  const idle = phase === "moving";

  return (
    <div>
      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        <p
          role="status"
          className="font-display text-[0.6875rem] leading-relaxed text-ink-2"
        >
          {STATUS[phase]}
        </p>
        {tokens && <Tokens {...tokens} />}
      </div>

      <div
        className={`overflow-hidden rounded-lg border-4 border-trim bg-cab shadow-[0_0_28px_-4px_var(--trim)] ${
          phase === "grabbing" ? "animate-thud" : ""
        }`}
      >
        <div
          aria-hidden
          className="flex h-11 items-center justify-between px-4 font-display text-xs tracking-widest text-white"
        >
          <Bulbs running={!idle} />
          GIFT CLAW
          <Bulbs running={!idle} />
        </div>
        <Stage machine={machine} prizes={prizes} />
        <div aria-hidden className="flex h-6 items-center justify-center gap-3">
          <span className="h-1.5 w-10 rounded-full bg-black/40" />
          <span className="h-1.5 w-10 rounded-full bg-black/40" />
        </div>
      </div>

      <div className="mx-auto mt-4 flex w-fit items-center gap-2 sm:gap-3 rounded-2xl border-2 border-black/30 bg-panel px-3 py-3 sm:px-5 sm:py-4 shadow-[0_4px_0_rgb(0_0_0/0.4)]">
        <MoveButton
          label="Move claw left"
          disabled={!idle}
          onStep={() => move(-1)}
        >
          <Arrow className="-scale-x-100" />
        </MoveButton>
        <button
          type="button"
          onClick={onGrab}
          // Not disabled: that would drop keyboard focus on every grab
          aria-disabled={!idle}
          className={`${PAD} px-6 text-sm bg-grab text-grab-ink`}
        >
          Grab
        </button>
        <MoveButton
          label="Move claw right"
          disabled={!idle}
          onStep={() => move(1)}
        >
          <Arrow />
        </MoveButton>
      </div>

      <div className="mt-3 text-center">
        <Button
          variant="secondary"
          aria-label="Shuffle the prizes"
          onClick={shuffle}
          disabled={!idle}
        >
          Shuffle
        </Button>
      </div>
    </div>
  );
}

function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 8 8"
      className={`h-5 w-5 ${className}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M2 0h1v1h1v1h1v1h1v2H5v1H4v1H3v1H2Z" />
    </svg>
  );
}
