"use client";

import { useCallback, useState } from "react";
import { useThemeMusic } from "@/hooks/use-theme-music";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { ClawGame } from "@/components/claw-machine/claw-game";
import { GrabHistory } from "@/components/grab-history";
import { MusicToggle } from "@/components/music-toggle";
import { PickList } from "@/components/pick-list";
import { PlayIntro } from "@/components/play-intro";
import { RefreshBanner } from "@/components/refresh-banner";
import { SiteHeader } from "@/components/themed-page";
import type { ThemeKey } from "@/lib/themes";
import type { ReceiverGift, ReceiverPick } from "@/types";
import { formatDeadline } from "@/lib/format-date";

function AlreadyPlayedView({
  picks,
  validUntil,
}: {
  picks: ReceiverPick[];
  validUntil: string | null;
}) {
  return (
    <div className="animate-enter space-y-6">
      <div>
        <h1 className="pixel-h1">All your tokens are spent</h1>
        <p className="mt-2 text-ink-2">
          Your picks are in, and shopping may already have started.
          {validUntil &&
            ` This page stays open until ${formatDeadline(new Date(validUntil))}.`}
        </p>
      </div>
      <PickList clues={picks.map((p) => p.clue)} />
    </div>
  );
}

export function PlayClient({
  themeKey,
  friend,
  gifts,
  giftsVersion,
  shareToken,
  previousResults,
  alreadyPlayedCount,
  validUntil,
  maxAttempts,
}: {
  themeKey: ThemeKey;
  friend: {
    name: string;
    interests: string[];
    hobbies: string[];
  };
  gifts: ReceiverGift[];
  giftsVersion: string;
  shareToken: string;
  previousResults: ReceiverPick[] | null;
  alreadyPlayedCount: number;
  validUntil: string | null;
  maxAttempts: number;
}) {
  const [gameStarted, setGameStarted] = useState(false);
  const { start, toggle, isMuted, playStinger } = useThemeMusic(themeKey);

  const handleStartGame = useCallback(() => {
    setGameStarted(true);
    start();
  }, [start]);

  const isLocked = alreadyPlayedCount >= maxAttempts;
  const hasPicksSoFar = alreadyPlayedCount > 0;

  // Only refresh while the friend is still looking at the intro, before
  // they've grabbed anything - once a game is in progress or picks exist, a
  // silent refresh could swap gifts out from under client-side game state (the
  // bug class PR #19/#20 fixed).
  // The version only changes with the gift set, so the banner stays quiet when
  // a refresh brought nothing new.
  const justRefreshed = useRefreshOnFocus(
    !isLocked && !gameStarted && !hasPicksSoFar,
    giftsVersion
  );

  return (
    <>
      <SiteHeader>
        {gameStarted && <MusicToggle isMuted={isMuted} onToggle={toggle} />}
      </SiteHeader>
      <RefreshBanner show={justRefreshed} />

      {/* Checked first: spending the last token mid-game must not swap the
          game out before its final reveal */}
      {gameStarted ? (
        <ClawGame
          gifts={gifts}
          friendName={friend.name}
          giftsVersion={giftsVersion}
          shareToken={shareToken}
          maxAttempts={maxAttempts}
          previousResults={previousResults ?? undefined}
          playStinger={playStinger}
        />
      ) : isLocked ? (
        <AlreadyPlayedView
          picks={previousResults ?? []}
          validUntil={validUntil}
        />
      ) : hasPicksSoFar ? (
        <GrabHistory
          shareToken={shareToken}
          localHistory={previousResults?.map((p) => p.clue) ?? []}
          canPlayAgain={true}
          onPlayAgain={handleStartGame}
        />
      ) : (
        <PlayIntro
          name={friend.name}
          interests={friend.interests}
          hobbies={friend.hobbies}
          giftCount={gifts.length}
          maxAttempts={maxAttempts}
          onPlay={handleStartGame}
        />
      )}
    </>
  );
}
