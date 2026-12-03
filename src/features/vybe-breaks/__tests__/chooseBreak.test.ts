import { describe, expect, it } from "vitest";
import { chooseBreak } from "../utils/chooseBreak";

const sequence = (values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

describe("chooseBreak", () => {
  it("never schedules a break for fewer than 3 mini-lessons", () => {
    const result = chooseBreak({
      miniLessonCount: 2,
      random: sequence([0]), // would otherwise always schedule
    });
    expect(result.scheduled).toBe(false);
    expect(result.beforeScreenIndex).toBeNull();
    expect(result.gameId).toBeNull();
  });

  it("does not schedule when the roll misses the chance", () => {
    const result = chooseBreak({
      miniLessonCount: 5,
      chance: 0.35,
      random: sequence([0.5]),
    });
    expect(result.scheduled).toBe(false);
  });

  it("schedules before a mini-lesson-to-mini-lesson transition, never before the first or after the last mini-lesson", () => {
    // random() calls: [0]=eligibility roll (hits), [1]=destination pick, [2]=game pick
    const result = chooseBreak({
      miniLessonCount: 3,
      chance: 0.35,
      random: sequence([0, 0, 0]),
    });
    expect(result.scheduled).toBe(true);
    // Eligible destinations for 3 mini-lessons are screen indices 1 and 2 —
    // never 0 (before the first mini-lesson).
    expect([1, 2]).toContain(result.beforeScreenIndex);
    expect(result.beforeScreenIndex).not.toBe(0);
  });

  it("picks the last eligible mini-to-mini transition for a 3-mini-lesson lesson when the destination roll is high", () => {
    const result = chooseBreak({
      miniLessonCount: 3,
      chance: 0.35,
      random: sequence([0, 0.999, 0]),
    });
    // "For a three-mini-lesson lesson, the intended break is between
    // mini-lessons 2 and 3" — destination screen index 2.
    expect(result.beforeScreenIndex).toBe(2);
  });

  it("picks one of the three games", () => {
    const result = chooseBreak({
      miniLessonCount: 4,
      chance: 1,
      random: sequence([0, 0, 0.99]),
    });
    expect(["odd_one_out", "memory_match", "reaction_rush"]).toContain(result.gameId);
  });

  it("only ever picks a destination strictly between two mini-lessons across many rolls", () => {
    for (let trial = 0; trial < 50; trial += 1) {
      const miniLessonCount = 3 + (trial % 5);
      const result = chooseBreak({
        miniLessonCount,
        chance: 1, // always schedule, to exercise the destination/game picks
        random: () => (trial % 7) / 7,
      });
      expect(result.scheduled).toBe(true);
      expect(result.beforeScreenIndex).toBeGreaterThanOrEqual(1);
      expect(result.beforeScreenIndex).toBeLessThan(miniLessonCount);
    }
  });
});
