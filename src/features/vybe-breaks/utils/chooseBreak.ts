import { BREAK_SCHEDULE_CHANCE, GAME_IDS, MIN_ELIGIBLE_MINI_LESSONS } from "../config";
import type { BreakSchedule } from "../types";

const NOT_SCHEDULED: BreakSchedule = {
  scheduled: false,
  beforeScreenIndex: null,
  gameId: null,
};

export interface ChooseBreakInput {
  /** Count of mini-lesson screens only — never includes quizzes. */
  miniLessonCount: number;
  /** Chance (0–1) of scheduling a break for an eligible lesson. Defaults to the V1 constant. */
  chance?: number;
  /** Injectable RNG (returns [0, 1)) so scheduling is deterministic in tests. */
  random?: () => number;
}

/**
 * Decides, once per eligible lesson session, whether to schedule a Vybe
 * Break and — if so — which forward mini-lesson-to-mini-lesson transition it
 * precedes and which game to show. Pure and deterministic given `random`, so
 * the caller (a hook) is responsible for computing this once per lesson and
 * holding the result for the rest of that session.
 *
 * Eligible transitions are exactly the forward transitions between two
 * mini-lesson screens (indices 1..miniLessonCount-1 in `lessonScreens`,
 * mini-lessons always sort before quizzes there) — never before the first
 * mini-lesson and never the boundary into a quiz or lesson completion.
 */
export const chooseBreak = ({
  miniLessonCount,
  chance = BREAK_SCHEDULE_CHANCE,
  random = Math.random,
}: ChooseBreakInput): BreakSchedule => {
  if (miniLessonCount < MIN_ELIGIBLE_MINI_LESSONS) {
    return NOT_SCHEDULED;
  }

  if (random() >= chance) {
    return NOT_SCHEDULED;
  }

  // Destination screen indices of every mini-lesson-to-mini-lesson forward
  // transition: 1, 2, ..., miniLessonCount - 1.
  const eligibleDestinations: number[] = [];
  for (let index = 1; index < miniLessonCount; index += 1) {
    eligibleDestinations.push(index);
  }

  const destinationPick = Math.floor(random() * eligibleDestinations.length);
  const beforeScreenIndex =
    eligibleDestinations[Math.min(destinationPick, eligibleDestinations.length - 1)];

  const gamePick = Math.floor(random() * GAME_IDS.length);
  const gameId = GAME_IDS[Math.min(gamePick, GAME_IDS.length - 1)];

  return { scheduled: true, beforeScreenIndex, gameId };
};
