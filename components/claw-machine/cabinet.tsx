"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, Shuffle } from "lucide-react";
import type { ClawMachine, ClawPhase } from "@/hooks/use-claw-machine";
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
  "flex h-14 items-center justify-center rounded-lg transition-[transform,box-shadow] duration-100 disabled:opacity-55 active:not-disabled:translate-y-[3px]";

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
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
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
      className={`${PAD} w-16 touch-none bg-surface text-ink shadow-[0_4px_0_rgb(0_0_0/0.3)] active:not-disabled:shadow-[0_1px_0_rgb(0_0_0/0.3)]`}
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
          className={`h-5 w-5 rounded-full border-2 ${
            i < left
              ? "border-accent-deep bg-accent"
              : "border-cab-ink/40 bg-cab-deep"
          }`}
        />
      ))}
    </div>
  );
}

export function Cabinet({
  machine,
  prizes,
  title,
  tokens,
  onGrab,
}: {
  machine: ClawMachine;
  prizes: Prize[];
  title: string;
  tokens?: { left: number; total: number };
  onGrab: () => void;
}) {
  const { phase, move, shuffle } = machine;
  const idle = phase === "moving";

  return (
    <div className="rounded-2xl bg-cab p-3 text-cab-ink shadow-[0_6px_0_var(--cab-deep)] sm:p-4">
      <div className="flex min-h-9 items-center justify-between gap-3 px-1 pb-3">
        <p className="min-w-0 truncate font-display text-xl leading-tight">
          {title}
        </p>
        {tokens && <Tokens {...tokens} />}
      </div>

      <div className="overflow-hidden rounded-lg border-4 border-cab-deep">
        <Stage machine={machine} prizes={prizes} />
      </div>

      <p role="status" className="py-3 text-center text-sm font-medium">
        {STATUS[phase]}
      </p>

      <div className="flex items-stretch gap-2 pb-1">
        <MoveButton
          label="Move claw left"
          disabled={!idle}
          onStep={() => move(-1)}
        >
          <ArrowLeft aria-hidden size={24} />
        </MoveButton>
        <MoveButton
          label="Move claw right"
          disabled={!idle}
          onStep={() => move(1)}
        >
          <ArrowRight aria-hidden size={24} />
        </MoveButton>
        <button
          type="button"
          onClick={onGrab}
          disabled={!idle}
          className={`${PAD} flex-1 bg-accent font-display text-2xl text-accent-ink shadow-[0_4px_0_var(--accent-deep)] active:not-disabled:shadow-[0_1px_0_var(--accent-deep)]`}
        >
          Grab
        </button>
        <button
          type="button"
          aria-label="Shuffle the prizes"
          title="Shuffle the prizes"
          onClick={shuffle}
          disabled={!idle}
          className="flex h-14 w-12 items-center justify-center rounded-lg hover:bg-cab-deep disabled:opacity-55"
        >
          <Shuffle aria-hidden size={20} />
        </button>
      </div>
    </div>
  );
}
