"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GrabHistory } from "@/components/grab-history";
import { Button } from "@/components/ui/button";
import { useClawMachine } from "@/hooks/use-claw-machine";
import { getPicksForReceiver } from "@/lib/actions/game";
import { saveGameResult } from "@/lib/actions/gift";
import type { ReceiverGift, ReceiverPick } from "@/types";
import { Cabinet } from "./cabinet";
import { RevealDialog } from "./reveal-dialog";

type SaveOutcome =
  | { ok: true }
  | { ok: false; message: string; reload?: boolean };

const NETWORK_ERROR = "We couldn't save it. Check your connection.";

// Answers from saveGameResult that no further try can change
const FINAL_ERRORS: Record<string, string> = {
  "Attempt limit reached":
    "All your grabs were already used, maybe in another tab.",
  "Link expired": "The link closed while you were playing.",
};

// The gifts on screen are no longer the ones in the machine
const RELOAD_ERRORS = ["Gifts changed", "No gifts to grab", "Invalid gift"];

const focusOnMount = (el: HTMLElement | null) => el?.focus();

export function ClawGame({
  gifts,
  friendName,
  giftsVersion,
  shareToken,
  maxAttempts,
  previousResults = [],
  playStinger,
}: {
  gifts: ReceiverGift[];
  friendName: string;
  giftsVersion: string;
  shareToken: string;
  maxAttempts: number;
  previousResults?: ReceiverPick[];
  playStinger?: () => void;
}) {
  const sessionId = useRef(crypto.randomUUID());
  const [initialSeed] = useState(() => Math.floor(Math.random() * 1000) + 1);

  // Gifts are tracked by their index in the server's list
  const [active, setActive] = useState<number | null>(null);
  const [caught, setCaught] = useState<number[]>([]);
  const [unavailable, setUnavailable] = useState<number[]>([]);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null);
  // Grabs the server has on record; another tab may have made some of them
  const [recorded, setRecorded] = useState(0);
  const [ended, setEnded] = useState(false);
  const [showPicks, setShowPicks] = useState(false);
  const savingRef = useRef<Promise<SaveOutcome> | null>(null);

  const prizes = useMemo(() => {
    return gifts
      .map((gift, index) => ({
        index,
        id: String(index),
        tone: index,
        emoji: gift.emoji,
        grabbed: gift.grabbed,
      }))
      .filter(
        ({ index, grabbed }) =>
          (index === active || !grabbed) &&
          !unavailable.includes(index) &&
          // The one just caught leaves the pile on the next round, not
          // while it is still on its way down the chute
          (index === active || !caught.includes(index))
      );
  }, [gifts, unavailable, caught, active]);

  const machine = useClawMachine(
    prizes.map((p) => p.id),
    initialSeed
  );
  const { phase, move, drop, reset } = machine;

  const used = Math.max(previousResults.length + caught.length, recorded);
  const grabsLeft = ended ? 0 : Math.max(0, maxAttempts - used);
  const canGrab = grabsLeft > 0 && prizes.length > 0;
  // The token is spent as the claw goes down; a failed save gives it back
  const pending = active !== null && !caught.includes(active) && !outcome;

  const handleGrab = () => {
    if (!canGrab || showPicks) return;
    const id = drop();
    if (id === null) return;
    const index = Number(id);
    setActive(index);
    // Only which gift was grabbed is sent; the server looks it up, numbers the
    // grab and enforces the limit
    savingRef.current = saveGameResult({
      shareToken,
      sessionId: sessionId.current,
      targetIndex: index,
      giftsVersion,
    }).then(
      (result): SaveOutcome =>
        "error" in result
          ? { ok: false, message: result.error ?? NETWORK_ERROR }
          : { ok: true },
      (): SaveOutcome => ({ ok: false, message: NETWORK_ERROR })
    );
  };

  // Once the prize is in the chute, wait for the server before calling it a win
  useEffect(() => {
    const saving = savingRef.current;
    if (phase !== "result" || active === null || !saving) return;
    let current = true;
    void saving.then((result) => {
      if (!current) return;
      if (!result.ok) {
        getPicksForReceiver(shareToken).then(
          (data) => data && setRecorded(data.totalCount),
          () => {}
        );
        if (RELOAD_ERRORS.includes(result.message)) {
          setOutcome({
            ok: false,
            reload: true,
            message:
              "The gifts in this machine were just swapped for new ones.",
          });
          return;
        }
      }
      if (!result.ok && result.message in FINAL_ERRORS) {
        setEnded(true);
        setOutcome({ ok: false, message: FINAL_ERRORS[result.message]! });
        return;
      }
      setOutcome(result);
      if (result.ok) setCaught((prev) => [...prev, active]);
      else if (result.message === "Gift already grabbed") {
        setUnavailable((prev) => [...prev, active]);
      }
    });
    return () => {
      current = false;
    };
  }, [phase, active, shareToken]);

  const nextRound = () => {
    setOutcome(null);
    setActive(null);
    savingRef.current = null;
    reset();
  };

  useEffect(() => {
    if (showPicks) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "ArrowLeft") move(-1);
      else if (e.code === "ArrowRight") move(1);
      else if (e.code === "Space") {
        // A focused button already reacts to the space bar itself
        const onButton =
          e.target instanceof Element && e.target.closest("button, a, dialog");
        if (onButton) return;
        if (e.repeat) return;
        e.preventDefault();
        handleGrab();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (showPicks) {
    return (
      <div ref={focusOnMount} tabIndex={-1} className="outline-none">
        <GrabHistory
          shareToken={shareToken}
          localHistory={[
            ...previousResults.map((p) => p.clue),
            ...caught.map((index) => gifts[index]!),
          ]}
          canPlayAgain={canGrab}
          onPlayAgain={() => setShowPicks(false)}
          onLoaded={setRecorded}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md short:max-w-none">
      <h1 className="pixel-h1 text-center short:sr-only">{friendName}</h1>
      <p className="mb-5 mt-1 text-center text-ink-2 short:hidden">
        Play the claw machine to reveal your gift
      </p>
      <Cabinet
        machine={machine}
        prizes={prizes}
        tokens={{ left: grabsLeft - (pending ? 1 : 0), total: maxAttempts }}
        onGrab={handleGrab}
      />

      <p className="mt-1 hidden text-center text-sm text-ink-3 sm:block short:hidden">
        Arrow keys move the claw, space grabs
      </p>

      {used > 0 && phase === "moving" && (
        <div className="mt-2 text-center">
          <Button variant="quiet" onClick={() => setShowPicks(true)}>
            Your picks, {used} of {maxAttempts}
          </Button>
        </div>
      )}

      {outcome && active !== null && (
        <RevealDialog
          clue={gifts[active]!}
          tone={active}
          grabsLeft={grabsLeft}
          error={outcome.ok ? undefined : outcome.message}
          reload={!outcome.ok && outcome.reload}
          onContinue={nextRound}
          onSeePicks={() => {
            nextRound();
            setShowPicks(true);
          }}
          playStinger={playStinger}
        />
      )}
    </div>
  );
}
