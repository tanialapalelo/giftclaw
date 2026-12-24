import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  PHASE_MS,
  useClawMachine,
  type ClawPhase,
} from "@/hooks/use-claw-machine";
import {
  CHUTE_X,
  CLAW_REST_Y,
  GRIP,
  layoutPile,
  pickTarget,
} from "@/lib/claw-geometry";

const IDS = ["a", "b", "c", "d", "e", "f", "g", "h"];

describe("useClawMachine: the claw keeps hold of the prize", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function grab(steps = 0) {
    const { result } = renderHook(() => useClawMachine(IDS));
    for (let i = 0; i < steps; i++) act(() => result.current.move(1));
    let id: string | null = null;
    act(() => {
      id = result.current.drop();
    });
    const prize = () => result.current.prizes.find((p) => p.id === id)!;
    const next = () =>
      act(() => {
        vi.advanceTimersByTime(PHASE_MS[result.current.phase]);
      });
    return { result, prize, next };
  }

  it("never takes a prize out of the machine in any phase", () => {
    const { result, next } = grab();
    const seen: ClawPhase[] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(result.current.phase);
      expect(result.current.prizes).toHaveLength(IDS.length);
      next();
    }
    expect(seen).toEqual([
      "dropping",
      "grabbing",
      "lifting",
      "carrying",
      "releasing",
      "result",
    ]);
  });

  it("leaves the prize where it lies until the claw reaches it", () => {
    const { result, prize, next } = grab();
    const before = prize();
    expect(before.held).toBe(false);
    expect(result.current.claw).toEqual({ x: before.x, y: before.y - GRIP });
    next(); // fingers close
    expect(prize()).toMatchObject({ x: before.x, y: before.y, held: true });
  });

  it.each([0, 3, 9])("carries it to the chute (moved %i steps)", (steps) => {
    const { result, prize, next } = grab(steps);
    next();
    for (const phase of ["grabbing", "lifting", "carrying"]) {
      expect(result.current.phase).toBe(phase);
      expect(prize().x).toBe(result.current.claw.x);
      expect(prize().y).toBe(result.current.claw.y + GRIP);
      next();
    }
    expect(result.current.claw).toEqual({ x: CHUTE_X, y: CLAW_REST_Y });
    expect(prize().x).toBe(CHUTE_X);
    expect(prize().y).toBeGreaterThan(CLAW_REST_Y + GRIP);
  });

  it("ignores moves, shuffles and a second grab while one is running", () => {
    const { result } = grab();
    const claw = result.current.claw;
    act(() => {
      result.current.move(1);
      result.current.shuffle();
      expect(result.current.drop()).toBeNull();
    });
    expect(result.current.claw).toEqual(claw);
  });
});

describe("pile", () => {
  it("gives every prize its own spot, inside the machine", () => {
    for (let n = 1; n <= 12; n++) {
      const ids = Array.from({ length: n }, (_, i) => String(i));
      const spots = layoutPile(ids, n);
      expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(n);
      for (const s of spots) {
        expect(s.x).toBeGreaterThan(CHUTE_X * 2);
        expect(s.x).toBeLessThan(100);
      }
    }
  });

  it("never pulls a box out from under the ones resting on it", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    const spots = layoutPile(ids, 1); // 5 on the floor, 4 across the gaps
    for (let x = 30; x <= 90; x++) {
      expect(pickTarget(spots, x)?.y).toBeLessThan(78);
    }
  });

  it("picks the highest prize under the claw, else the nearest", () => {
    const spots = [
      { id: "floor", x: 50, y: 78, rot: 0 },
      { id: "top", x: 55, y: 64, rot: 0 },
      { id: "far", x: 90, y: 78, rot: 0 },
    ];
    expect(pickTarget(spots, 51)?.id).toBe("top");
    expect(pickTarget(spots, 75)?.id).toBe("far");
    expect(pickTarget([], 50)).toBeNull();
  });
});
