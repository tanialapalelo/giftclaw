// The machine's interior is a square, 100 units wide and 100 units tall. Every
// position below is in those units and is rendered as `cqw` (1% of the stage
// width), so the claw and the prizes stay aligned at any screen size.
export const FLOOR_Y = 95;

export const PRIZE_W = 15;
export const PRIZE_H = 17; // box plus bow
const ROW_STEP = 14; // a box resting on another covers its bow

// The chute is the slot on the left; prizes live to the right of it.
export const CHUTE_W = 19;
export const CHUTE_X = CHUTE_W / 2;
export const CHUTE_LIP_Y = 72; // top of the panel a dropped prize falls behind
const PILE_LEFT = 21;
const PILE_RIGHT = 99;
const PER_ROW = 5;
const CELL = (PILE_RIGHT - PILE_LEFT) / PER_ROW;

export const CLAW_REST_Y = 5;
export const CLAW_MIN_X = PILE_LEFT + CELL / 2;
export const CLAW_MAX_X = PILE_RIGHT - CELL / 2;
export const CLAW_START_X = (PILE_LEFT + PILE_RIGHT) / 2;

// Distance from the claw's hub to the top of the prize it holds. The claw
// drops to `prize.y - GRIP`, and a held prize is drawn at `claw.y + GRIP`, so
// the prize does not jump when the fingers close.
export const GRIP = 9;

export type PrizeSpot = { id: string; x: number; y: number; rot: number };

// Tiny deterministic hash, float 0..1
function hash(a: number, b: number): number {
  let s = (a * 374761 + b * 668265 + 6364136) | 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b);
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b);
  return ((s ^ (s >>> 16)) >>> 0) / 0xffffffff;
}

function shuffled(n: number, seed: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(hash(i, seed) * (i + 1)));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

// Stacks prizes like bricks: a full row on the floor, then each next row
// resting on the gaps of the one below. Same ids and seed, same pile.
export function layoutPile(ids: string[], seed: number): PrizeSpot[] {
  const slots: { x: number; y: number; row: number }[] = [];
  let left = ids.length;
  for (let row = 0; left > 0; row++) {
    const capacity = row % 2 === 0 ? PER_ROW : PER_ROW - 1;
    const offset = row % 2 === 0 ? 0 : CELL / 2;
    const cells = shuffled(capacity, seed * 7 + row + 1).slice(0, left);
    for (const cell of cells) {
      slots.push({
        x: PILE_LEFT + offset + CELL * (cell + 0.5),
        y: FLOOR_Y - PRIZE_H - row * ROW_STEP,
        row,
      });
    }
    left -= cells.length;
  }

  const order = shuffled(ids.length, seed * 7 + 5);
  return ids.map((id, i) => {
    const slot = slots[order[i]!]!;
    const tilt = slot.row === 0 ? 4 : 9;
    return {
      id,
      x: slot.x,
      y: slot.y,
      rot: (hash(order[i]! + 11, seed + 3) - 0.5) * tilt,
    };
  });
}

// What the claw would meet first coming straight down at `clawX`: the highest
// prize under it, or the nearest one when it is over a gap.
export function pickTarget(
  spots: PrizeSpot[],
  clawX: number
): PrizeSpot | null {
  const distance = (s: PrizeSpot) => Math.abs(s.x - clawX);
  // Half a cell plus a hair: a box resting on a gap always blocks what is below
  const under = spots.filter((s) => distance(s) <= CELL / 2 + 0.1);
  if (under.length > 0) {
    return under.sort((a, b) => a.y - b.y || distance(a) - distance(b))[0]!;
  }
  return [...spots].sort((a, b) => distance(a) - distance(b))[0] ?? null;
}
