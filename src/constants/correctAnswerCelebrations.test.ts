import { beforeEach, describe, expect, it } from "vitest";
import {
  CORRECT_ANSWER_CELEBRATION_MS,
  CORRECT_ANSWER_VARIANTS,
  correctAnswerFontSize,
  drawFromBag,
  nextCorrectAnswerPhrase,
  resetCorrectAnswerRotation,
} from "./correctAnswerCelebrations";

// Deterministic PRNG so the property-style checks below are repeatable.
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

const allPhrases = CORRECT_ANSWER_VARIANTS.flatMap((v) => v.phrases);

describe("correct-answer phrases", () => {
  it("are each shown on their own; only “Good job” and “That’s right” span two lines", () => {
    expect(
      CORRECT_ANSWER_VARIANTS.map((v) => [v.id, v.phrases.map((p) => p.lines)])
    ).toEqual([
      ["you-got-it", [["You got it!"], ["U d try o!"], ["Bra na Bra"]]],
      ["good-job", [["Good job,", "keep going!"], ["Salute!"]]],
      ["killing-it", [["That’s right!", "You’re killing it."], ["U too good!"]]],
      ["yu-get-am", [["Yu get am!"], ["U tuff bho"], ["Baddest!"]]],
    ]);
  });

  it("know their look and read as one line for screen readers", () => {
    const goodJob = CORRECT_ANSWER_VARIANTS.find((v) => v.id === "good-job")!;
    expect(goodJob.phrases[0]).toEqual({
      variantId: "good-job",
      lines: ["Good job,", "keep going!"],
      text: "Good job, keep going!",
    });
  });

  it("lasts 1.2 s", () => {
    expect(CORRECT_ANSWER_CELEBRATION_MS).toBe(1200);
  });
});

describe("correctAnswerFontSize", () => {
  const phrase = (text: string) => allPhrases.find((p) => p.text === text)!;

  it("sizes a phrase from its longest line, so shorter phrases are bigger", () => {
    // “Salute!” is 7 characters: 7 × 0.55 = 3.85.
    expect(correctAnswerFontSize(phrase("Salute!"))).toBe(
      "clamp(2.5rem, calc((100vw - 3rem) / 3.85), 10rem)"
    );
    // A two-line phrase goes by its longer line, “You’re killing it.” (18).
    expect(correctAnswerFontSize(phrase("That’s right! You’re killing it."))).toBe(
      "clamp(2.5rem, calc((100vw - 3rem) / 9.90), 10rem)"
    );
  });
});

describe("drawFromBag", () => {
  it("starts a fresh shuffled round when the bag is empty", () => {
    const { item, bag } = drawFromBag([], null, ["a", "b", "c", "d"], seeded(1));
    expect(bag).toHaveLength(3);
    expect(new Set([item, ...bag]).size).toBe(4);
  });

  it("takes the next item from a non-empty bag without reshuffling", () => {
    expect(drawFromBag(["c", "a"], "b", ["a", "b", "c"], () => 0)).toEqual({
      item: "c",
      bag: ["a"],
    });
  });

  it("never opens a new round with the item that closed the last one", () => {
    // random() ≈ 1 leaves Fisher–Yates' output in its original order, so the
    // round would open with "a" — the item just shown.
    const { item, bag } = drawFromBag([], "a", ["a", "b", "c"], () => 0.9999);
    expect(item).not.toBe("a");
    expect(bag).toContain("a");
  });

  it("drops items that are no longer in the list", () => {
    expect(drawFromBag(["gone", "b"], null, ["a", "b"])).toEqual({
      item: "b",
      bag: [],
    });
  });
});

describe("nextCorrectAnswerPhrase (session rotation)", () => {
  beforeEach(() => resetCorrectAnswerRotation());

  const run = (count: number, seed: number) => {
    const random = seeded(seed);
    return Array.from({ length: count }, () => nextCorrectAnswerPhrase(random));
  };

  it("shows one phrase at a time, from the list", () => {
    for (const phrase of run(40, 7)) {
      expect(allPhrases).toContain(phrase);
    }
  });

  it("changes the look every time, so the same phrase never shows twice in a row", () => {
    const shown = run(300, 42);
    for (let i = 1; i < shown.length; i++) {
      expect(shown[i].variantId).not.toBe(shown[i - 1].variantId);
      expect(shown[i]).not.toBe(shown[i - 1]);
    }
  });

  it("uses every look once per round of four", () => {
    const shown = run(200, 3);
    for (let round = 0; round < shown.length; round += 4) {
      expect(new Set(shown.slice(round, round + 4).map((p) => p.variantId)).size).toBe(4);
    }
  });

  it("gets through every phrase, including the newer Krio ones, within three rounds", () => {
    const shown = new Set(run(12, 11).map((p) => p.text));
    expect(shown).toEqual(new Set(allPhrases.map((p) => p.text)));
  });
});
