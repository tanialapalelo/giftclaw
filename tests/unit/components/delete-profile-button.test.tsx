import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const push = vi.fn();
const deleteFriend = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/actions/friend", () => ({
  deleteFriend: (id: string) => deleteFriend(id),
}));

import { DeleteProfileButton } from "@/components/delete-profile-button";

const ID = "123e4567-e89b-42d3-a456-426614174000";

function setup() {
  render(<DeleteProfileButton id={ID} name="Anna" />);
  return screen.getByRole("button");
}

describe("DeleteProfileButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    deleteFriend.mockResolvedValue({ success: true });
    localStorage.setItem(
      "giftclaw_profiles",
      JSON.stringify([
        { id: ID, name: "Anna" },
        { id: "other", name: "Bo" },
      ])
    );
  });
  afterEach(() => vi.useRealTimers());

  it("does not delete on the first click, and names the profile", () => {
    const button = setup();
    fireEvent.click(button);
    expect(button).toHaveTextContent("Tap again to delete Anna");
    expect(deleteFriend).not.toHaveBeenCalled();
  });

  it("ignores a second tap that comes too fast", () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(deleteFriend).not.toHaveBeenCalled();
  });

  it("deletes on a deliberate second click, forgets the profile, goes home", async () => {
    const button = setup();
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(deleteFriend).toHaveBeenCalledWith(ID);
    expect(push).toHaveBeenCalledWith("/");
    const saved = JSON.parse(localStorage.getItem("giftclaw_profiles") ?? "[]");
    expect(saved.map((p: { id: string }) => p.id)).toEqual(["other"]);
  });

  it("disarms by itself after a few seconds", () => {
    const button = setup();
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(button).toHaveTextContent("Delete profile");
    fireEvent.click(button);
    expect(deleteFriend).not.toHaveBeenCalled();
  });

  it("disarms when focus leaves the button", () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.blur(button);
    expect(button).toHaveTextContent("Delete profile");
  });

  it("keeps the profile and shows the message when the server refuses", async () => {
    deleteFriend.mockResolvedValue({
      error: "Too many deletions. Try again later.",
    });
    const button = setup();
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Too many deletions");
    expect(push).not.toHaveBeenCalled();
    expect(localStorage.getItem("giftclaw_profiles")).toContain(ID);
  });
});
