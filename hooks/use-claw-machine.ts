import { useCallback, useEffect, useMemo, useReducer } from "react";
import {
  CHUTE_X,
  CLAW_MAX_X,
  CLAW_MIN_X,
  CLAW_REST_Y,
  CLAW_START_X,
  FLOOR_Y,
  GRIP,
  layoutPile,
  pickTarget,
  type PrizeSpot,
} from "@/lib/claw-geometry";

export type ClawPhase =
  | "moving"
  | "dropping"
  | "grabbing"
  | "lifting"
  | "carrying"
  | "releasing"
  | "result";

// How long each step lasts. The stage animates with these same numbers.
export const PHASE_MS: Record<ClawPhase, number> = {
  moving: 120,
  dropping: 750,
  grabbing: 350,
  lifting: 750,
  carrying: 800,
  releasing: 650,
  result: 0,
};

const NEXT: Partial<Record<ClawPhase, ClawPhase>> = {
  dropping: "grabbing",
  grabbing: "lifting",
  lifting: "carrying",
  carrying: "releasing",
  releasing: "result",
};

const CLAW_STEP = 4;

type State = {
  phase: ClawPhase;
  clawX: number;
  seed: number;
  target: PrizeSpot | null;
};

type Action =
  | { type: "MOVE"; dir: -1 | 1 }
  | { type: "DROP"; target: PrizeSpot }
  | { type: "NEXT"; from: ClawPhase }
  | { type: "SHUFFLE" }
  | { type: "RESET" };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "MOVE": {
      if (state.phase !== "moving") return state;
      const x = state.clawX + action.dir * CLAW_STEP;
      return {
        ...state,
        clawX: Math.min(CLAW_MAX_X, Math.max(CLAW_MIN_X, x)),
      };
    }
    case "DROP":
      if (state.phase !== "moving") return state;
      return { ...state, phase: "dropping", target: action.target };
    case "NEXT": {
      const next = NEXT[state.phase];
      if (state.phase !== action.from || !next) return state;
      return { ...state, phase: next };
    }
    case "SHUFFLE":
      if (state.phase !== "moving") return state;
      return { ...state, seed: state.seed + 1 };
    case "RESET":
      return {
        phase: "moving",
        clawX: CLAW_START_X,
        seed: state.seed + 1,
        target: null,
      };
  }
}

export type PrizePose = PrizeSpot & { held: boolean };

// Where the claw's hub is during each phase
function clawPosition({ phase, clawX, target }: State) {
  if (!target || phase === "moving") return { x: clawX, y: CLAW_REST_Y };
  if (phase === "dropping" || phase === "grabbing") {
    return { x: target.x, y: target.y - GRIP };
  }
  if (phase === "lifting") return { x: target.x, y: CLAW_REST_Y };
  return { x: CHUTE_X, y: CLAW_REST_Y };
}

export function useClawMachine(ids: string[], initialSeed = 1) {
  const [state, dispatch] = useReducer(reducer, {
    phase: "moving",
    clawX: CLAW_START_X,
    seed: initialSeed,
    target: null,
  });
  const { phase, clawX, seed, target } = state;

  useEffect(() => {
    if (!NEXT[phase]) return;
    const timer = setTimeout(
      () => dispatch({ type: "NEXT", from: phase }),
      PHASE_MS[phase]
    );
    return () => clearTimeout(timer);
  }, [phase]);

  // Joined so a new array with the same ids does not rebuild the pile
  const idList = ids.join("\n");
  const spots = useMemo(
    () => layoutPile(idList ? idList.split("\n") : [], seed),
    [idList, seed]
  );

  const claw = clawPosition(state);

  // The grabbed prize is never removed or swapped for a stand-in: the same
  // prize follows the claw from the moment the fingers close until they open
  // over the chute.
  const prizes: PrizePose[] = spots.map((spot) => {
    if (spot.id !== target?.id || phase === "dropping") {
      return { ...spot, held: false };
    }
    if (phase === "releasing" || phase === "result") {
      return { ...spot, x: CHUTE_X, y: FLOOR_Y - 10, rot: 8, held: true };
    }
    return { ...spot, x: claw.x, y: claw.y + GRIP, rot: 0, held: true };
  });

  const move = useCallback(
    (dir: -1 | 1) => dispatch({ type: "MOVE", dir }),
    []
  );
  const shuffle = useCallback(() => dispatch({ type: "SHUFFLE" }), []);
  const reset = useCallback(() => dispatch({ type: "RESET" }), []);

  // Starts a grab and returns the id of the prize it will bring up
  const drop = useCallback((): string | null => {
    if (phase !== "moving") return null;
    const next = pickTarget(spots, clawX);
    if (!next) return null;
    dispatch({ type: "DROP", target: next });
    return next.id;
  }, [phase, spots, clawX]);

  return { phase, claw, prizes, move, shuffle, drop, reset };
}

export type ClawMachine = ReturnType<typeof useClawMachine>;
