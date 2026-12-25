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

import { analyzeGifts, parseGifts, redactName } from "@/lib/gemini";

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

const gift = (name: string, extra = {}) => ({
  name,
  reason: "They will like it.",
  priceRange: "Rp 100.000",
  category: "Home & Living",
  emoji: "🪴",
  ...extra,
});
const answer = (...suggestions: unknown[]) => JSON.stringify({ suggestions });

describe("parseGifts", () => {
  it("keeps usable gifts, once each, and drops broken ones", () => {
    const gifts = parseGifts(
      answer(gift("A"), gift("A"), { name: "no reason" }, gift("B"), gift("C"))
    );
    expect(gifts.map((g) => g.name)).toEqual(["A", "B", "C"]);
  });

  it("never returns more than eight", () => {
    const names = [..."ABCDEFGHIJ"].map((n) => gift(n));
    expect(parseGifts(answer(...names))).toHaveLength(8);
  });

  it.each([
    ["an empty answer", undefined],
    ["an empty list", answer()],
    ["fewer gifts than grabs", answer(gift("A"), gift("B"))],
    ["a cut-off answer", '{"suggestions":[{"name":"A"'],
  ])("refuses %s, so it is never cached", (_, text) => {
    expect(() => parseGifts(text)).toThrow();
  });
});

describe("analyzeGifts prompt", () => {
  beforeEach(() => {
    generateContent.mockReset();
    generateContent.mockResolvedValue({
      text: answer(gift("A"), gift("B"), gift("C")),
    });
  });

  it.each([
    [100000, 200000, /<budget>\D*100\.000 - \D*200\.000</],
    [null, 200000, /<budget>up to \D*200\.000</],
    [100000, null, /<budget>at least \D*100\.000</],
    [null, null, /<budget>flexible</],
  ])("tells the model the budget %s to %s", async (min, max, expected) => {
    await analyzeGifts(profile({ budgetMin: min, budgetMax: max }));
    expect(generateContent.mock.calls[0][0].contents).toMatch(expected);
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
