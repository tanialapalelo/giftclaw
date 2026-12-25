"use client";

import { useEffect, useState } from "react";
import { Cabinet } from "@/components/claw-machine/cabinet";
import { useClawMachine } from "@/hooks/use-claw-machine";

const SAMPLES = ["🎧", "📚", "🧦", "🎨", "☕", "🪴", "🧩", "📷"].map(
  (emoji, i) => ({ id: String(i), tone: i, emoji })
);
const IDS = SAMPLES.map((p) => p.id);

// The landing page's machine: the real one, playable, with nothing to save
export function HeroMachine() {
  const machine = useClawMachine(IDS, 4);
  const { phase, drop, reset } = machine;
  const [wins, setWins] = useState(0);

  useEffect(() => {
    if (phase !== "result") return;
    const timer = setTimeout(() => {
      setWins((n) => n + 1);
      reset();
    }, 700);
    return () => clearTimeout(timer);
  }, [phase, reset]);

  return (
    <div className="mx-auto w-full max-w-md short:max-w-3xl">
      <Cabinet machine={machine} prizes={SAMPLES} onGrab={drop} />
      <p className="mt-4 text-center text-sm text-ink-3">
        {wins === 0
          ? "This one is just for practice"
          : "Your friend would see a clue about it now"}
      </p>
    </div>
  );
}
