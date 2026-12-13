import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FriendProfile } from "@/types";

const generateContent = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
  Type: {
    OBJECT: "OBJECT",
    ARRAY: "ARRAY",
    STRING: "STRING",
  },
}));

import { analyzeGifts, redactName } from "@/lib/gemini";

function profile(overrides: Partial<FriendProfile> = {}): FriendProfile {
  return {
    id: "id",
    shareToken: "tok",
    name: "Anna Maria",
    interests: ["hiking", "Anna Maria's favourite: tea"],
    hobbies: [],
    dislikes: [],
    budgetMin: 100000,
    budgetMax: 200000,
    notes: "anna just got promoted. Maria loves vintage things.",
    theme: "pink",
    currency: "IDR",
    createdAt: new Date().toISOString(),
    ...overrides,
  } as FriendProfile;
}

describe("redactName", () => {
  it("replaces the full name and each name part, ignoring case", () => {
    expect(redactName("ANNA Maria met anna", "Anna Maria")).toBe(
      "this person met this person"
    );
  });

  it("leaves text alone when the name has no usable part", () => {
    expect(redactName("Jo likes tea", "Jo")).toBe("Jo likes tea");
  });

  it("does not treat regex characters in a name as a pattern", () => {
    expect(redactName("a.b is here", "a.b+")).toBe("a.b is here");
  });

  it("redacts names with accented letters", () => {
    expect(redactName("Élodie loves tea, élodie too", "Élodie Zoë")).toBe(
      "this person loves tea, this person too"
    );
    expect(redactName("Zoë likes books", "Élodie Zoë")).toBe(
      "this person likes books"
    );
  });

  it("only replaces whole words", () => {
    expect(redactName("Annabelle likes tea", "Anna")).toBe(
      "Annabelle likes tea"
    );
  });
});

describe("analyzeGifts prompt", () => {
  beforeEach(() => {
    generateContent.mockReset();
    generateContent.mockResolvedValue({ text: '{"suggestions":[]}' });
  });

  it("never sends the friend's name to Gemini", async () => {
    await analyzeGifts(profile());

    const prompt = generateContent.mock.calls[0][0].contents as string;
    expect(prompt).not.toMatch(/anna/i);
    expect(prompt).not.toMatch(/maria/i);
    expect(prompt).not.toContain("<name>");
    expect(prompt).toContain("hiking");
    expect(prompt).toContain("promoted");
  });
});
