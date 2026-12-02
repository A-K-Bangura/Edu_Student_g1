import type { GameLevel, GameOutcome } from "../types";

interface ReactionRushLevelConfig {
  rounds: number;
  minDelayMs: number;
  maxDelayMs: number;
  /** A round reacted to slower than this still finishes, but counts as "slow". */
  thresholdMs: number;
  /** Slow rounds allowed before the level's outcome tips to "failure". */
  maxSlowRounds: number;
}

export const REACTION_RUSH_LEVEL_CONFIG: Record<GameLevel, ReactionRushLevelConfig> = {
  1: { rounds: 3, minDelayMs: 800, maxDelayMs: 1800, thresholdMs: 1600, maxSlowRounds: 1 },
  2: { rounds: 3, minDelayMs: 700, maxDelayMs: 1900, thresholdMs: 1400, maxSlowRounds: 1 },
  3: { rounds: 4, minDelayMs: 600, maxDelayMs: 2000, thresholdMs: 1200, maxSlowRounds: 1 },
  4: { rounds: 4, minDelayMs: 600, maxDelayMs: 2200, thresholdMs: 1100, maxSlowRounds: 1 },
  5: { rounds: 5, minDelayMs: 500, maxDelayMs: 2400, thresholdMs: 1000, maxSlowRounds: 1 },
};

export const getReactionRushLevelConfig = (level: GameLevel): ReactionRushLevelConfig =>
  REACTION_RUSH_LEVEL_CONFIG[level];

/** A generous, never unsafe pre-signal delay — not a raw-reflex test. */
export const generateReactionDelayMs = (
  level: GameLevel,
  random: () => number = Math.random
): number => {
  const { minDelayMs, maxDelayMs } = getReactionRushLevelConfig(level);
  return minDelayMs + random() * (maxDelayMs - minDelayMs);
};

/** Per-round verdict once the student has reacted (never for a false start). */
export const evaluateReactionRound = (
  reactionMs: number,
  thresholdMs: number
): "on_time" | "slow" => (reactionMs <= thresholdMs ? "on_time" : "slow");

export const evaluateReactionRushOutcome = (
  slowRoundCount: number,
  maxSlowRounds: number
): GameOutcome => (slowRoundCount <= maxSlowRounds ? "success" : "failure");
