import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const saveGameResult = vi.fn();
const getPicksForReceiver = vi.fn();
vi.mock("@/lib/actions/gift", () => ({
  saveGameResult: (input: unknown) => saveGameResult(input),
}));
vi.mock("@/lib/actions/game", () => ({
  getPicksForReceiver: (token: string) => getPicksForReceiver(token),
}));
vi.mock("canvas-confetti", () => ({
  default: { create: () => Object.assign(vi.fn(), { reset: vi.fn() }) },
}));

import { ClawGame } from "@/components/claw-machine/claw-game";
import type { ReceiverPick } from "@/types";

const GIFTS = ["☕", "🎞️", "🧦", "💡"].map((emoji) => ({
  emoji,
  tagline: `Clue for ${emoji}`,
  moodTags: ["cozy", "warm"],
  grabbed: false,
}));

// Picks from an earlier visit: the first `earlier` boxes are already gone
function setup(earlier = 0) {
  const previousResults: ReceiverPick[] = GIFTS.slice(0, earlier).map(
    (clue, i) => ({ grabIndex: i + 1, clue })
  );
  return render(
    <ClawGame
      gifts={GIFTS.map((g, i) => ({ ...g, grabbed: i < earlier }))}
      friendName="Maya"
      shareToken="token"
      giftsVersion="v1"
      maxAttempts={3}
      previousResults={previousResults}
    />
  );
}

async function grabAndWait() {
  fireEvent.click(screen.getByRole("button", { name: "Grab" }));
  // One step at a time: each phase schedules the next one
  for (let i = 0; i < 8; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  }
}

describe("ClawGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    saveGameResult.mockResolvedValue({ success: true, grabIndex: 1 });
    getPicksForReceiver.mockResolvedValue(null);
    // jsdom has no modal dialogs
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("spends a token and shows a clue once the grab is saved", async () => {
    setup();
    await grabAndWait();
    expect(saveGameResult).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Here's your clue")).toBeInTheDocument();
    expect(screen.getByLabelText("2 of 3 grabs left")).toBeInTheDocument();
  });

  it("takes the caught gift out of the next round", async () => {
    setup();
    expect(screen.getAllByTestId("prize")).toHaveLength(4);
    await grabAndWait();
    fireEvent.click(screen.getByRole("button", { name: /grab again/i }));
    expect(screen.getAllByTestId("prize")).toHaveLength(3);
    expect(screen.queryByTestId("held-prize")).not.toBeInTheDocument();
  });

  it("does not call a rejected grab a win, and gives the token back", async () => {
    saveGameResult.mockResolvedValue({ error: "Failed to save result" });
    setup();
    await grabAndWait();
    expect(screen.queryByText("Here's your clue")).not.toBeInTheDocument();
    expect(screen.getByText("Failed to save result")).toBeInTheDocument();
    expect(screen.getByLabelText("3 of 3 grabs left")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Grab" })).toBeEnabled();
  });

  // Same link open in two tabs: the other one spent the tokens
  it.each(["Attempt limit reached", "Link expired"])(
    "does not offer another try after: %s",
    async (error) => {
      saveGameResult.mockResolvedValue({ error });
      setup();
      await grabAndWait();
      expect(screen.getByText("That grab didn't count")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Try again" })
      ).not.toBeInTheDocument();
      expect(screen.getByLabelText("0 of 3 grabs left")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /see your picks/i }));
      expect(
        screen.queryByRole("button", { name: "Keep playing" })
      ).not.toBeInTheDocument();
    }
  );

  it("counts grabs the server knows about and this tab does not", async () => {
    saveGameResult.mockResolvedValue({ error: "Gift already grabbed" });
    getPicksForReceiver.mockResolvedValue({ totalCount: 2, picks: [] });
    setup();
    await grabAndWait();
    expect(screen.getByLabelText("1 of 3 grabs left")).toBeInTheDocument();
  });

  it("asks for a reload when the giver changed the gifts", async () => {
    saveGameResult.mockResolvedValue({ error: "Gifts changed" });
    setup();
    await grabAndWait();
    expect(
      screen.getByRole("button", { name: "Load the new gifts" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" })
    ).not.toBeInTheDocument();
  });

  it("does not spend a token on arrow down or a browser shortcut", () => {
    setup();
    fireEvent.keyDown(document.body, { code: "ArrowDown" });
    fireEvent.keyDown(document.body, { code: "Space", ctrlKey: true });
    expect(saveGameResult).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { code: "Space" });
    expect(saveGameResult).toHaveBeenCalledTimes(1);
  });

  it("explains a lost connection instead of hanging", async () => {
    saveGameResult.mockRejectedValue(new Error("network"));
    setup();
    await grabAndWait();
    expect(screen.getByText(/check your connection/i)).toBeInTheDocument();
  });

  it("leaves out gifts caught in an earlier visit", () => {
    setup(2);
    expect(screen.getAllByTestId("prize")).toHaveLength(2);
    expect(screen.getByLabelText("1 of 3 grabs left")).toBeInTheDocument();
  });

  it("offers no further grab after the last token", async () => {
    setup(2);
    await grabAndWait();
    expect(
      screen.queryByRole("button", { name: /grab again/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /see your picks/i })
    ).toBeInTheDocument();
  });
});
