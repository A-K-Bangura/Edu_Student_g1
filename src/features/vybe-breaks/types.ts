export type GameId = "odd_one_out" | "memory_match" | "reaction_rush";

export type GameLevel = 1 | 2 | 3 | 4 | 5;

export type GameOutcome = "success" | "failure";

export interface GameProgress {
  level: GameLevel;
  /** 0 or 1 — a second success at the current level is applied immediately as a level-up. */
  winsAtLevel: number;
  /** Consecutive recent failures at the current level, used only to offer a gentler retry. */
  recentFailures: number;
}

export type GameProgressByGame = Record<GameId, GameProgress>;

export interface VybeBreaksState {
  version: number;
  /** The reversible "No more breaks" preference — true means breaks may be scheduled. */
  enabled: boolean;
  games: GameProgressByGame;
}

/** One lesson-session's scheduling decision, made once per lesson. */
export interface BreakSchedule {
  scheduled: boolean;
  /**
   * The `lessonScreens` index (mini-lessons only, never a quiz) that should be
   * preceded by a break on its next forward transition. Null when not scheduled.
   */
  beforeScreenIndex: number | null;
  gameId: GameId | null;
}
