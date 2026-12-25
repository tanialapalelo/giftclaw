import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FriendForm } from "@/components/friend-form";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/actions/friend", () => ({
  updateFriend: vi.fn(),
  createFriend: vi.fn(),
}));

import { updateFriend } from "@/lib/actions/friend";

const INITIAL_DATA = {
  name: "Sarah",
  interests: ["gaming"],
  hobbies: [],
  dislikes: [],
  budgetMin: null,
  budgetMax: null,
  notes: null,
  theme: "bold" as const,
  currency: "IDR",
  validUntil: null,
};

describe("FriendForm edit-mode redirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to the gifts page when the save regenerated suggestions", async () => {
    vi.mocked(updateFriend).mockResolvedValue({
      id: "friend-1",
      name: "Sarah",
      theme: "bold",
      shareToken: "token-1",
      regenerated: true,
    });

    render(<FriendForm initialData={INITIAL_DATA} friendId="friend-1" />);

    await userEvent.click(
      screen.getByRole("button", { name: /save & regenerate gifts/i })
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/friends/friend-1/gifts")
    );
  });

  it("redirects to the profile page when nothing gift-relevant changed", async () => {
    vi.mocked(updateFriend).mockResolvedValue({
      id: "friend-1",
      name: "Sarah",
      theme: "bold",
      shareToken: "token-1",
      regenerated: false,
    });

    render(<FriendForm initialData={INITIAL_DATA} friendId="friend-1" />);

    await userEvent.click(
      screen.getByRole("button", { name: /save & regenerate gifts/i })
    );

    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/friends/friend-1")
    );
  });
});

const EDITED = {
  id: "friend-1",
  name: "Sarah",
  theme: "bold",
  shareToken: "token-1",
  regenerated: false,
};

describe("FriendForm after the friend started playing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(updateFriend).mockResolvedValue(EDITED);
  });

  // Disabled inputs are missing from FormData; sending them as null looked
  // like a change to the server, which then refused every edit
  it("sends the locked budget and notes unchanged", async () => {
    render(
      <FriendForm
        friendId="friend-1"
        hasPlayed
        initialData={{
          ...INITIAL_DATA,
          budgetMin: 100,
          budgetMax: 500,
          notes: "New flat",
        }}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateFriend).toHaveBeenCalled());
    expect(vi.mocked(updateFriend).mock.calls[0]![1]).toMatchObject({
      budgetMin: 100,
      budgetMax: 500,
      notes: "New flat",
    });
  });

  it("can be saved with a deadline that has already passed", async () => {
    render(
      <FriendForm
        friendId="friend-1"
        initialData={{ ...INITIAL_DATA, validUntil: "2020-01-02" }}
      />
    );
    expect(screen.getByLabelText(/link deadline/i)).toBeValid();
  });
});

describe("FriendForm field errors", () => {
  it.each([
    "hobbies",
    "dislikes",
    "budgetMin",
    "budgetMax",
    "notes",
    "validUntil",
  ])("shows what is wrong with %s", async (field) => {
    vi.mocked(updateFriend).mockResolvedValue({
      error: { [field]: ["This one is wrong"] },
    });
    render(<FriendForm initialData={INITIAL_DATA} friendId="friend-1" />);
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This one is wrong"
    );
  });
});
