import { describe, expect, it } from "vitest";
import { createDefaultGameProgress } from "../config";
import {
  applyGameOutcome,
  sanitizeGameProgress,
  shouldOfferGentlerRetry,
} from "../utils/gameRules";

describe("applyGameOutcome", () => {
  it("increments the win counter on a single success without leveling up", () => {
    const next = applyGameOutcome(createDefaultGameProgress(), "success");
    expect(next).toEqual({ level: 1, winsAtLevel: 1, recentFailures: 0 });
  });

  it("levels up after two successes at the current level, resetting the counter", () => {
    const afterOne = applyGameOutcome(createDefaultGameProgress(), "success");
    const afterTwo = applyGameOutcome(afterOne, "success");
    expect(afterTwo).toEqual({ level: 2, winsAtLevel: 0, recentFailures: 0 });
  });

  it("caps at level 5 and does not accumulate an unbounded win counter there", () => {
    const atMax = { level: 5 as const, winsAtLevel: 1, recentFailures: 0 };
    const next = applyGameOutcome(atMax, "success");
    expect(next.level).toBe(5);
    expect(next.winsAtLevel).toBe(0);
  });

  it("never downgrades the level on failure, only tracks a failure streak", () => {
    const progress = { level: 3 as const, winsAtLevel: 1, recentFailures: 0 };
    const next = applyGameOutcome(progress, "failure");
    expect(next.level).toBe(3);
    expect(next.winsAtLevel).toBe(1);
    expect(next.recentFailures).toBe(1);
  });

  it("clears the failure streak on the next success", () => {
    const progress = { level: 2 as const, winsAtLevel: 0, recentFailures: 2 };
    const next = applyGameOutcome(progress, "success");
    expect(next.recentFailures).toBe(0);
  });
});

describe("shouldOfferGentlerRetry", () => {
  it("is false below the threshold and true once reached", () => {
    expect(shouldOfferGentlerRetry({ level: 1, winsAtLevel: 0, recentFailures: 1 })).toBe(
      false
    );
    expect(shouldOfferGentlerRetry({ level: 1, winsAtLevel: 0, recentFailures: 2 })).toBe(
      true
    );
  });
});

describe("sanitizeGameProgress", () => {
  it("falls back to safe defaults for missing or malformed input", () => {
    expect(sanitizeGameProgress(undefined)).toEqual({
      level: 1,
      winsAtLevel: 0,
      recentFailures: 0,
    });
    expect(sanitizeGameProgress("not an object")).toEqual({
      level: 1,
      winsAtLevel: 0,
      recentFailures: 0,
    });
  });

  it("clamps an out-of-range level into 1–5", () => {
    expect(sanitizeGameProgress({ level: 99 }).level).toBe(5);
    expect(sanitizeGameProgress({ level: -3 }).level).toBe(1);
    expect(sanitizeGameProgress({ level: 2.7 }).level).toBe(2);
  });

  it("clamps winsAtLevel into 0..WINS_TO_LEVEL_UP-1 and recentFailures to a non-negative integer", () => {
    expect(sanitizeGameProgress({ level: 1, winsAtLevel: 50 }).winsAtLevel).toBe(1);
    expect(sanitizeGameProgress({ level: 1, winsAtLevel: -5 }).winsAtLevel).toBe(0);
    expect(sanitizeGameProgress({ level: 1, recentFailures: -1 }).recentFailures).toBe(0);
  });
});
