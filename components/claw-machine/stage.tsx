import { PHASE_MS, type ClawMachine } from "@/hooks/use-claw-machine";
import {
  CHUTE_LIP_Y,
  CHUTE_W,
  FLOOR_Y,
  PRIZE_H,
  PRIZE_W,
} from "@/lib/claw-geometry";
import { Claw } from "./claw";
import { PrizeBox } from "./prize-box";

export type Prize = { id: string; tone: number; emoji: string };

const SETTLE = "transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1)";
// The fingers open first, then the prize drops, then the phase ends
const FALL = `transform ${PHASE_MS.releasing - 200}ms cubic-bezier(0.5, 0, 0.9, 0.6) 150ms`;

export function Stage({
  machine,
  prizes,
}: {
  machine: ClawMachine;
  prizes: Prize[];
}) {
  const { phase, claw } = machine;
  // One timing for the claw and whatever it holds, so they move as one
  const move = `transform ${PHASE_MS[phase]}ms cubic-bezier(0.45, 0, 0.3, 1)`;
  const gripping =
    phase === "grabbing" || phase === "lifting" || phase === "carrying";

  return (
    <div className="claw-stage relative isolate w-full overflow-hidden bg-glass">
      <div
        className="absolute inset-x-0 bottom-0 bg-floor"
        style={{ top: `${FLOOR_Y - 3}%` }}
      />

      {machine.prizes.map((pose) => {
        const prize = prizes.find((p) => p.id === pose.id);
        if (!prize) return null;
        const transition = !pose.held ? SETTLE : gripping ? move : FALL;
        return (
          <div
            key={pose.id}
            data-testid={pose.held ? "held-prize" : "prize"}
            className="absolute left-0 top-0"
            style={{
              width: `${PRIZE_W}cqw`,
              height: `${PRIZE_H}cqw`,
              transform: `translate(${pose.x - PRIZE_W / 2}cqw, ${pose.y}cqw) rotate(${pose.rot}deg)`,
              transition,
              // Upper rows in front, so a box covers the bows it rests on
              zIndex: pose.held ? 30 : pose.y < FLOOR_Y - PRIZE_H ? 2 : 1,
            }}
          >
            <PrizeBox
              tone={prize.tone}
              emoji={prize.emoji}
              className="h-full w-full"
            />
          </div>
        );
      })}

      <Claw x={claw.x} y={claw.y} open={!gripping} move={move} />

      {/* Rail */}
      <div className="absolute inset-x-0 top-0 z-[45] h-[2.4cqw] bg-metal" />

      {/* Chute: a glass divider, and the panel a dropped prize falls behind */}
      <div
        className="absolute bottom-0 z-[25] w-[0.8cqw] bg-metal/50"
        style={{ left: `${CHUTE_W}cqw`, top: "38%" }}
      />
      <div
        className="absolute bottom-0 left-0 z-[60] flex items-center justify-center bg-cab"
        style={{ width: `${CHUTE_W + 0.8}cqw`, top: `${CHUTE_LIP_Y}%` }}
      >
        <div className="absolute inset-x-0 top-0 h-[1.6cqw] bg-cab-deep" />
        <svg viewBox="0 0 24 24" className="w-[8cqw]" aria-hidden="true">
          <path
            d="M12 4v13M6 12l6 6 6-6"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
