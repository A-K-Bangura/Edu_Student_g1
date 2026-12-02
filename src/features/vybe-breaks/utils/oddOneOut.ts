import type { GameLevel, GameOutcome } from "../types";

/** Icons used for the "obviously different shape" rounds (levels 1–2). */
export const ODD_ONE_OUT_SHAPE_POOL = [
  "Circle",
  "Square",
  "Hexagon",
  "Octagon",
] as const;

/** Icons asymmetric enough that a rotation reads as clearly different (levels 3–5). */
export const ODD_ONE_OUT_ROTATION_SHAPES = [
  "Triangle",
  "Star",
  "Flame",
  "Heart",
] as const;

export type OddOneOutShape =
  | (typeof ODD_ONE_OUT_SHAPE_POOL)[number]
  | (typeof ODD_ONE_OUT_ROTATION_SHAPES)[number];

export interface OddOneOutCell {
  shape: OddOneOutShape;
  rotationDeg: number;
}

export interface OddOneOutRound {
  cells: OddOneOutCell[];
  oddIndex: number;
  gridColumns: number;
}

interface OddOneOutLevelConfig {
  gridSize: number;
  gridColumns: number;
  rounds: number;
  mode: "shape" | "rotation";
  /** Rotation mode only: how far the odd cell is rotated from the rest. */
  oddOffsetDeg?: number;
  /** Rotation mode only: small random rotation jitter applied to every other cell. */
  jitterDeg?: number;
}

export const ODD_ONE_OUT_LEVEL_CONFIG: Record<GameLevel, OddOneOutLevelConfig> = {
  1: { gridSize: 4, gridColumns: 2, rounds: 2, mode: "shape" },
  2: { gridSize: 6, gridColumns: 3, rounds: 2, mode: "shape" },
  3: { gridSize: 9, gridColumns: 3, rounds: 3, mode: "rotation", oddOffsetDeg: 90, jitterDeg: 6 },
  4: { gridSize: 9, gridColumns: 3, rounds: 3, mode: "rotation", oddOffsetDeg: 60, jitterDeg: 8 },
  5: { gridSize: 12, gridColumns: 4, rounds: 4, mode: "rotation", oddOffsetDeg: 45, jitterDeg: 10 },
};

/** A round is "missed" once it has taken this many wrong taps — friendly, never blocking. */
export const ODD_ONE_OUT_MAX_ATTEMPTS_PER_ROUND = 4;

export const getOddOneOutLevelConfig = (level: GameLevel): OddOneOutLevelConfig =>
  ODD_ONE_OUT_LEVEL_CONFIG[level];

const pickOne = <T>(pool: readonly T[], random: () => number): T =>
  pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];

const pickTwoDistinct = <T>(pool: readonly T[], random: () => number): [T, T] => {
  const first = pickOne(pool, random);
  let second = pickOne(pool, random);
  // Guards a pool of length 1 too, though both shape pools here have several entries.
  for (let guard = 0; second === first && guard < 10; guard += 1) {
    second = pickOne(pool, random);
  }
  return [first, second === first ? pool[(pool.indexOf(first) + 1) % pool.length] : second];
};

/**
 * Builds one round with exactly one guaranteed-correct odd cell. Levels 1–2
 * use an entirely different shape for the odd one (easy); levels 3–5 use the
 * same shape everywhere and distinguish the odd cell by rotation only,
 * avoiding color as a discriminator entirely (icons render in the current
 * text color).
 */
export const generateOddOneOutRound = (
  level: GameLevel,
  random: () => number = Math.random
): OddOneOutRound => {
  const config = getOddOneOutLevelConfig(level);
  const oddIndex = Math.min(
    config.gridSize - 1,
    Math.floor(random() * config.gridSize)
  );

  if (config.mode === "shape") {
    const [mainShape, oddShape] = pickTwoDistinct(ODD_ONE_OUT_SHAPE_POOL, random);
    const cells: OddOneOutCell[] = Array.from({ length: config.gridSize }, (_, index) => ({
      shape: index === oddIndex ? oddShape : mainShape,
      rotationDeg: 0,
    }));
    return { cells, oddIndex, gridColumns: config.gridColumns };
  }

  const shape = pickOne(ODD_ONE_OUT_ROTATION_SHAPES, random);
  const oddOffsetDeg = config.oddOffsetDeg ?? 90;
  const jitterDeg = config.jitterDeg ?? 6;
  const cells: OddOneOutCell[] = Array.from({ length: config.gridSize }, (_, index) => ({
    shape,
    rotationDeg:
      index === oddIndex ? oddOffsetDeg : (random() * 2 - 1) * jitterDeg,
  }));
  return { cells, oddIndex, gridColumns: config.gridColumns };
};

export const evaluateOddOneOutOutcome = (missedRounds: number): GameOutcome =>
  missedRounds === 0 ? "success" : "failure";
