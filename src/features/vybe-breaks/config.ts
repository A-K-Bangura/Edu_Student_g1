import type { GameId, GameLevel, GameProgress, GameProgressByGame } from "./types";

/** Vybe Breaks V1 defaults — configurable, not proven optimums (see implementation guide). */

export const GAME_IDS: readonly GameId[] = [
  "odd_one_out",
  "memory_match",
  "reaction_rush",
];

/** A lesson needs at least this many mini-lessons to be eligible for a break. */
export const MIN_ELIGIBLE_MINI_LESSONS = 3;

/** Chance (0–1) that an eligible lesson session schedules a break. */
export const BREAK_SCHEDULE_CHANCE = 0.35;

export const MIN_LEVEL: GameLevel = 1;
export const MAX_LEVEL: GameLevel = 5;

/** Successful plays at the current level required to unlock the next one. */
export const WINS_TO_LEVEL_UP = 2;

/** Consecutive failures at the current level before offering a gentler retry. */
export const GENTLE_RETRY_FAILURE_THRESHOLD = 2;

export const GAME_TITLES: Record<GameId, string> = {
  odd_one_out: "Odd One Out",
  memory_match: "Memory Match",
  reaction_rush: "Reaction Rush",
};

export const GAME_INSTRUCTIONS: Record<GameId, string> = {
  odd_one_out: "Tap the symbol that's different from the rest.",
  memory_match: "Flip two cards at a time to find matching pairs.",
  reaction_rush: "Wait for the signal, then tap as fast as you can.",
};

export const createDefaultGameProgress = (): GameProgress => ({
  level: MIN_LEVEL,
  winsAtLevel: 0,
  recentFailures: 0,
});

export const createDefaultGameProgressByGame = (): GameProgressByGame =>
  GAME_IDS.reduce((acc, id) => {
    acc[id] = createDefaultGameProgress();
    return acc;
  }, {} as GameProgressByGame);

export const VYBE_BREAKS_STORAGE_VERSION = 1;
export const VYBE_BREAKS_STORAGE_PREFIX = "univybe:vybe-breaks";
