"use client";

import { useEffect, useState } from "react";
import { PickList } from "@/components/pick-list";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { getPicksForReceiver } from "@/lib/actions/game";
import type { GiftClue } from "@/types";

export function GrabHistory({
  shareToken,
  localHistory,
  canPlayAgain = false,
  onPlayAgain,
  onLoaded,
}: {
  shareToken: string;
  /** In-memory grabs from this session, shown instantly then replaced with DB data */
  localHistory: GiftClue[];
  canPlayAgain?: boolean;
  onPlayAgain?: () => void;
  /** How many grabs the server has on record */
  onLoaded?: (count: number) => void;
}) {
  const [history, setHistory] = useState<GiftClue[]>(localHistory);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const [endedEarly, setEndedEarly] = useState(false);

  // Load all grabs for this friend from DB (includes previous sessions)
  useEffect(() => {
    getPicksForReceiver(shareToken)
      .then((data) => {
        if (data) onLoaded?.(data.totalCount);
        if (data && data.picks.length > 0) {
          setHistory(data.picks.map((p) => p.clue));
        }
      })
      // Offline: the picks from this session are already on screen
      .catch(() => {});
  }, [shareToken, onLoaded]);

  return (
    <div className="animate-enter space-y-6">
      <div>
        <h1 className="pixel-h1">
          {history.length === 0
            ? "No picks this time"
            : history.length === 1
              ? "Your pick"
              : `Your ${history.length} picks`}
        </h1>
        <p className="mt-2 text-ink-2">
          Whoever sent you this link can see what each one is. You only get the
          clues.
        </p>
      </div>

      {history.length > 0 && <PickList clues={history} />}

      {endedEarly ? (
        <Panel>
          <p className="font-semibold">You&apos;re all done</p>
          <p className="mt-1 text-ink-2">
            Thanks for playing. Your picks are saved and you can close this
            page.
          </p>
        </Panel>
      ) : confirmingEnd ? (
        <Panel>
          <p>End your turn now? You won&apos;t use the grabs you have left.</p>
          <div className="mt-4 flex gap-3">
            <Button onClick={() => setEndedEarly(true)}>
              Yes, I&apos;m done
            </Button>
            <Button variant="secondary" onClick={() => setConfirmingEnd(false)}>
              Cancel
            </Button>
          </div>
        </Panel>
      ) : (
        canPlayAgain &&
        onPlayAgain && (
          <div className="flex flex-col gap-2">
            <Button onClick={onPlayAgain}>Keep playing</Button>
            <Button variant="quiet" onClick={() => setConfirmingEnd(true)}>
              I&apos;m happy with this, stop here
            </Button>
          </div>
        )
      )}
    </div>
  );
}
