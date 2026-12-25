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
// Straightens the box while the fingers close. Done well before the phase ends:
// cut off halfway, it would start the lift a frame ahead of the claw.
const GRIP_MOVE = `transform ${PHASE_MS.grabbing - 200}ms ease-out`;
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
    <div className="claw-stage scene relative isolate w-full overflow-hidden">
      <div
        className="absolute inset-x-0 bottom-0 border-t-[1cqw] border-white/35 bg-floor"
        style={{ top: `${FLOOR_Y - 3}%` }}
      />

      {machine.prizes.map((pose) => {
        const prize = prizes.find((p) => p.id === pose.id);
        if (!prize) return null;
        const transition = !pose.held
          ? SETTLE
          : phase === "grabbing"
            ? GRIP_MOVE
            : gripping
              ? move
              : FALL;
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
      <div className="absolute inset-x-0 top-0 z-[45] h-[2.4cqw] bg-rail" />

      {/* Glass reflection along the top */}
      <div className="absolute inset-x-[5cqw] top-0 z-[46] h-[9cqw] rounded-b-full bg-white/10" />

      {/* Chute: a shaded shaft, its divider, and the panel a dropped prize falls behind */}
      <div
        className="absolute bottom-0 z-[25] w-[0.8cqw] bg-rail"
        style={{ left: `${CHUTE_W}cqw`, top: 0 }}
      />
      <div
        className="absolute inset-y-0 left-0 bg-black/45"
        style={{ width: `${CHUTE_W}cqw` }}
      />
      <div
        className="absolute bottom-0 left-0 z-[60] flex items-center justify-center bg-cab"
        style={{ width: `${CHUTE_W + 0.8}cqw`, top: `${CHUTE_LIP_Y}%` }}
      >
        <div className="absolute inset-x-0 top-0 h-[1.6cqw] bg-trim" />
        <svg viewBox="0 0 24 24" className="w-[8cqw]" aria-hidden="true">
          <path
            d="M10 3h4v9h5v3h-3v3h-3v3h-2v-3H8v-3H5v-3h5Z"
            fill="var(--trim)"
          />
        </svg>
      </div>
    </div>
  );
}
