import { useState } from "react";
import { chooseBreak } from "../utils/chooseBreak";
import type { BreakSchedule } from "../types";

export interface UseVybeBreakSessionOptions {
  /** Identifies the lesson session; the scheduling decision is rolled once per id. */
  lessonId: number | null;
  /** Count of mini-lesson screens only — never includes quizzes. */
  miniLessonCount: number;
  /** The reversible "No more breaks" preference. */
  enabled: boolean;
}

interface Session {
  lessonId: number | null;
  schedule: BreakSchedule;
  consumed: boolean;
}

const rollSession = (lessonId: number | null, miniLessonCount: number): Session => ({
  lessonId,
  schedule: chooseBreak({ miniLessonCount }),
  consumed: false,
});

/**
 * The lesson-session controller from the implementation guide: makes its
 * placement decision once per eligible lesson (via `chooseBreak`) rather
 * than re-rolling on every next click, and tracks — in memory only —
 * whether this lesson's break has already been shown so back/forward
 * navigation within the same lesson never replays or rerolls it. A fresh
 * mount (e.g. a reload) is allowed to roll a new schedule, per the guide's
 * "On reload, a lesson-session may be newly scheduled."
 *
 * Rerolls during render when `lessonId` changes (React's documented pattern
 * for resetting derived state on a prop change — see "Adjusting state when
 * a prop changes" in the React docs), rather than an effect: the very next
 * render already reflects the new lesson, with no stale-schedule frame.
 */
export const useVybeBreakSession = ({
  lessonId,
  miniLessonCount,
  enabled,
}: UseVybeBreakSessionOptions) => {
  const [session, setSession] = useState<Session>(() =>
    rollSession(lessonId, miniLessonCount)
  );

  if (session.lessonId !== lessonId) {
    setSession(rollSession(lessonId, miniLessonCount));
  }

  const pendingBeforeScreenIndex =
    enabled && session.schedule.scheduled && !session.consumed
      ? session.schedule.beforeScreenIndex
      : null;

  const consume = () => {
    setSession((current) => (current.consumed ? current : { ...current, consumed: true }));
  };

  return {
    pendingBeforeScreenIndex,
    gameId: session.schedule.gameId,
    consume,
  };
};
