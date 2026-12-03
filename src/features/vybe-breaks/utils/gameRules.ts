import {
  GENTLE_RETRY_FAILURE_THRESHOLD,
  MAX_LEVEL,
  MIN_LEVEL,
  WINS_TO_LEVEL_UP,
} from "../config";
import type { GameLevel, GameOutcome, GameProgress } from "../types";

const clampLevel = (level: number): GameLevel => {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.trunc(level) || MIN_LEVEL));
  return clamped as GameLevel;
};

/**
 * Applies one play's outcome to a game's progress.
 *
 * - A skip is never passed here — it does not count as success or failure.
 * - Success: two wins at the current level unlock the next (capped at 5);
 *   a single win just increments the counter. Any success clears the
 *   recent-failure streak.
 * - Failure: never downgrades the level; only tracks a streak so the caller
 *   can offer a gentler retry after repeated failures.
 */
export const applyGameOutcome = (
  progress: GameProgress,
  outcome: GameOutcome
): GameProgress => {
  if (outcome === "failure") {
    return { ...progress, recentFailures: progress.recentFailures + 1 };
  }

  const winsAtLevel = progress.winsAtLevel + 1;
  if (winsAtLevel >= WINS_TO_LEVEL_UP && progress.level < MAX_LEVEL) {
    return {
      level: clampLevel(progress.level + 1),
      winsAtLevel: 0,
      recentFailures: 0,
    };
  }

  // Level 5 is capped — never accumulate an unbounded win counter there.
  return {
    ...progress,
    winsAtLevel: progress.level >= MAX_LEVEL ? 0 : winsAtLevel,
    recentFailures: 0,
  };
};

/** After repeated failures at the current level, offer a less demanding retry. */
export const shouldOfferGentlerRetry = (progress: GameProgress): boolean =>
  progress.recentFailures >= GENTLE_RETRY_FAILURE_THRESHOLD;

export const sanitizeGameProgress = (value: unknown): GameProgress => {
  const raw = (value ?? {}) as Partial<GameProgress>;
  const level = clampLevel(Number(raw.level));
  const winsAtLevel = Number.isFinite(raw.winsAtLevel)
    ? Math.min(WINS_TO_LEVEL_UP - 1, Math.max(0, Math.trunc(raw.winsAtLevel as number)))
    : 0;
  const recentFailures = Number.isFinite(raw.recentFailures)
    ? Math.max(0, Math.trunc(raw.recentFailures as number))
    : 0;
  return { level, winsAtLevel, recentFailures };
};
