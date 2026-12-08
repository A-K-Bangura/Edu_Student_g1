/**
 * Phrases for the full-screen celebration shown after a correct quiz answer
 * (src/components/course/CorrectAnswerCelebration.tsx). Each variant is a
 * look (background colour, entrance), keyed by `id` in that component, with
 * one or more phrases that use it. This module owns the copy, the timing and
 * the rotation.
 */

/** How long the celebration stays up, entrance and exit included. */
export const CORRECT_ANSWER_CELEBRATION_MS = 1200;

export type CorrectAnswerVariantId =
  | "you-got-it"
  | "good-job"
  | "killing-it"
  | "yu-get-am";

export interface CorrectAnswerPhrase {
  /** The look this phrase is shown with. */
  variantId: CorrectAnswerVariantId;
  /** Display lines, in order (most phrases have one). */
  lines: readonly string[];
  /** The whole phrase on one line, for the dialog's accessible name. */
  text: string;
}

export interface CorrectAnswerVariant {
  id: CorrectAnswerVariantId;
  phrases: readonly CorrectAnswerPhrase[];
}

/**
 * Each string is one phrase, shown on its own. A "\n" splits a phrase into
 * lines, for looks that stage their lines (Good job's second line slides in
 * under the first; That's right's second line is the yellow accent).
 */
const variant = (
  id: CorrectAnswerVariantId,
  phrases: readonly string[]
): CorrectAnswerVariant => ({
  id,
  phrases: phrases
    .map((phrase) =>
      phrase
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    )
    .filter((lines) => lines.length > 0)
    .map((lines) => ({ variantId: id, lines, text: lines.join(" ") })),
});

export const CORRECT_ANSWER_VARIANTS: readonly CorrectAnswerVariant[] = [
  variant("you-got-it", ["You got it!", "U d try o!", "Bra na Bra"]),
  variant("good-job", ["Good job,\nkeep going!", "Salute!"]),
  variant("killing-it", ["That’s right!\nYou’re killing it.", "U too good!"]),
  variant("yu-get-am", ["Yu get am!", "U tuff bho", "Baddest!"]),
];

/**
 * CSS font size that lets a phrase's longest line fill the screen width (less
 * the overlay's 1.5rem side padding) without breaking. Super Greatly runs
 * about 0.42–0.51 em per character with the celebration's tracking, so 0.55
 * leaves a margin for wide letters in phrases added later. A very long line
 * stops at 2.5rem and wraps between words instead; a short one stops at 10rem.
 */
const EM_PER_CHARACTER = 0.55;
export const correctAnswerFontSize = (phrase: CorrectAnswerPhrase): string => {
  const longest = Math.max(...phrase.lines.map((line) => line.length), 1);
  const divisor = (longest * EM_PER_CHARACTER).toFixed(2);
  return `clamp(2.5rem, calc((100vw - 3rem) / ${divisor}), 10rem)`;
};

/**
 * Shuffle-bag draw: hands out every item once per round, in a random order,
 * and never opens a new round with the item that closed the last one.
 *
 * Pure: takes the remaining bag and the last item, returns the pick and the
 * bag left afterwards. `random` is injectable for tests.
 */
export const drawFromBag = <T>(
  bag: readonly T[],
  last: T | null,
  all: readonly T[],
  random: () => number = Math.random
): { item: T; bag: T[] } => {
  let next = bag.filter((item) => all.includes(item));

  if (next.length === 0) {
    // Fisher–Yates shuffle of a fresh round.
    next = [...all];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.length > 1 && next[0] === last) {
      [next[0], next[1]] = [next[1], next[0]];
    }
  }

  const [item, ...rest] = next;
  return { item, bag: rest };
};

// Session-wide rotation state (module-level, like the Vybe pose rotation in
// celebrationPoses.ts): survives moving between lessons, resets on reload.
//
// Two levels: the look rotates through all four per round, so consecutive
// celebrations always change colour (and so never repeat a phrase); within a
// look, its phrases take turns the same way.
let variantBag: CorrectAnswerVariant[] = [];
let lastVariant: CorrectAnswerVariant | null = null;
const phraseBags = new Map<
  CorrectAnswerVariantId,
  { bag: CorrectAnswerPhrase[]; last: CorrectAnswerPhrase | null }
>();

/** Takes the next phrase in the rotation. Call once per celebration shown. */
export const nextCorrectAnswerPhrase = (
  random: () => number = Math.random,
  variants: readonly CorrectAnswerVariant[] = CORRECT_ANSWER_VARIANTS
): CorrectAnswerPhrase => {
  const looks = variants.filter((v) => v.phrases.length > 0);
  const drawnLook = drawFromBag(variantBag, lastVariant, looks, random);
  variantBag = drawnLook.bag;
  lastVariant = drawnLook.item;

  const look = drawnLook.item;
  const state = phraseBags.get(look.id) ?? { bag: [], last: null };
  const drawnPhrase = drawFromBag(state.bag, state.last, look.phrases, random);
  phraseBags.set(look.id, { bag: drawnPhrase.bag, last: drawnPhrase.item });
  return drawnPhrase.item;
};

/** Test-only: forget the rotation so each test starts from a fresh round. */
export const resetCorrectAnswerRotation = (): void => {
  variantBag = [];
  lastVariant = null;
  phraseBags.clear();
};
