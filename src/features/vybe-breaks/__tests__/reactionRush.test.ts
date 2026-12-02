import { describe, expect, it } from "vitest";
import type { GameLevel } from "../types";
import {
  evaluateReactionRound,
  evaluateReactionRushOutcome,
  generateReactionDelayMs,
  getReactionRushLevelConfig,
} from "../utils/reactionRush";

const LEVELS: GameLevel[] = [1, 2, 3, 4, 5];

describe("generateReactionDelayMs", () => {
  it.each(LEVELS)("stays within the level's safe delay range at level %i", (level) => {
    const { minDelayMs, maxDelayMs } = getReactionRushLevelConfig(level);
    for (const roll of [0, 0.25, 0.5, 0.75, 0.999]) {
      const delay = generateReactionDelayMs(level, () => roll);
      expect(delay).toBeGreaterThanOrEqual(minDelayMs);
      expect(delay).toBeLessThanOrEqual(maxDelayMs);
    }
  });

  it.each(LEVELS)("never demands an unsafe sub-200ms reaction threshold at level %i", (level) => {
    const { thresholdMs } = getReactionRushLevelConfig(level);
    expect(thresholdMs).toBeGreaterThanOrEqual(200);
  });
});

describe("evaluateReactionRound", () => {
  it("is on_time at or under the threshold, slow beyond it", () => {
    expect(evaluateReactionRound(500, 1000)).toBe("on_time");
    expect(evaluateReactionRound(1000, 1000)).toBe("on_time");
    expect(evaluateReactionRound(1001, 1000)).toBe("slow");
  });
});

describe("evaluateReactionRushOutcome", () => {
  it("is success within the slow-round budget and failure beyond it", () => {
    expect(evaluateReactionRushOutcome(0, 1)).toBe("success");
    expect(evaluateReactionRushOutcome(1, 1)).toBe("success");
    expect(evaluateReactionRushOutcome(2, 1)).toBe("failure");
  });
});
