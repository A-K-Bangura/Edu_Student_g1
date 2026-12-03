import { describe, expect, it } from "vitest";
import type { GameLevel } from "../types";
import {
  evaluateOddOneOutOutcome,
  generateOddOneOutRound,
  getOddOneOutLevelConfig,
} from "../utils/oddOneOut";

const LEVELS: GameLevel[] = [1, 2, 3, 4, 5];

describe("generateOddOneOutRound", () => {
  it.each(LEVELS)("guarantees exactly one odd cell at level %i", (level) => {
    for (let seed = 0; seed < 20; seed += 1) {
      let call = 0;
      const random = () => {
        const values = [seed / 20, 0.3, 0.7, 0.1];
        return values[call++ % values.length];
      };
      const round = generateOddOneOutRound(level, random);
      const config = getOddOneOutLevelConfig(level);

      expect(round.cells).toHaveLength(config.gridSize);
      expect(round.oddIndex).toBeGreaterThanOrEqual(0);
      expect(round.oddIndex).toBeLessThan(config.gridSize);

      const oddCell = round.cells[round.oddIndex];

      if (config.mode === "shape") {
        // The odd cell is a different shape from every other cell.
        round.cells.forEach((cell, index) => {
          if (index !== round.oddIndex) {
            expect(cell.shape).not.toBe(oddCell.shape);
          }
        });
      } else {
        // Same shape everywhere; the odd cell's rotation clearly differs.
        round.cells.forEach((cell) => expect(cell.shape).toBe(oddCell.shape));
        const nonOddRotations = round.cells
          .filter((_, index) => index !== round.oddIndex)
          .map((cell) => cell.rotationDeg);
        nonOddRotations.forEach((rotation) => {
          expect(Math.abs(oddCell.rotationDeg - rotation)).toBeGreaterThanOrEqual(20);
        });
      }
    }
  });

  it("never relies on color — cells only carry a shape and a rotation", () => {
    const round = generateOddOneOutRound(3, () => 0.4);
    round.cells.forEach((cell) => {
      expect(Object.keys(cell).sort()).toEqual(["rotationDeg", "shape"]);
    });
  });
});

describe("evaluateOddOneOutOutcome", () => {
  it("is success only when no round was missed", () => {
    expect(evaluateOddOneOutOutcome(0)).toBe("success");
    expect(evaluateOddOneOutOutcome(1)).toBe("failure");
  });
});
