import { describe, expect, it } from "vitest";
import type { GameLevel } from "../types";
import {
  evaluateMemoryMatchOutcome,
  generateMemoryMatchBoard,
  getMemoryMatchLevelConfig,
} from "../utils/memoryMatch";

const LEVELS: GameLevel[] = [1, 2, 3, 4, 5];

describe("generateMemoryMatchBoard", () => {
  it.each(LEVELS)("builds a board where every symbol appears exactly twice at level %i", (level) => {
    const { pairs } = getMemoryMatchLevelConfig(level);
    const board = generateMemoryMatchBoard(level, () => 0.37);

    expect(board).toHaveLength(pairs * 2);

    const counts = new Map<string, number>();
    board.forEach((card) => counts.set(card.symbol, (counts.get(card.symbol) ?? 0) + 1));
    expect(counts.size).toBe(pairs);
    for (const count of counts.values()) {
      expect(count).toBe(2);
    }

    // Every card id is unique even though symbols repeat.
    expect(new Set(board.map((card) => card.id)).size).toBe(board.length);
  });

  it("shuffles rather than always returning a fixed pair order", () => {
    const boardA = generateMemoryMatchBoard(2, () => 0.1);
    const boardB = generateMemoryMatchBoard(2, () => 0.9);
    expect(boardA.map((c) => c.symbol)).not.toEqual(boardB.map((c) => c.symbol));
  });
});

describe("evaluateMemoryMatchOutcome", () => {
  it("is success within the mismatch budget and failure beyond it", () => {
    expect(evaluateMemoryMatchOutcome(3, 5)).toBe("success");
    expect(evaluateMemoryMatchOutcome(5, 5)).toBe("success");
    expect(evaluateMemoryMatchOutcome(6, 5)).toBe("failure");
  });
});
