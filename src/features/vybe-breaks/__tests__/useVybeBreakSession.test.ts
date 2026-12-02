import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useVybeBreakSession } from "../hooks/useVybeBreakSession";

/** Queues fixed Math.random() results so chooseBreak's roll is deterministic. */
const mockRandomSequence = (values: number[]) => {
  let i = 0;
  vi.spyOn(Math, "random").mockImplementation(
    () => values[Math.min(i++, values.length - 1)]
  );
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useVybeBreakSession", () => {
  it("never offers a break for an ineligible lesson", () => {
    mockRandomSequence([0, 0, 0]); // would otherwise always schedule
    const { result } = renderHook(() =>
      useVybeBreakSession({ lessonId: 1, miniLessonCount: 2, enabled: true })
    );
    expect(result.current.pendingBeforeScreenIndex).toBeNull();
    expect(result.current.gameId).toBeNull();
  });

  it("gates the schedule behind the enabled preference without rerolling it", () => {
    mockRandomSequence([0, 0, 0]); // schedules, picks the first destination/game
    const { result, rerender } = renderHook(
      ({ enabled }) =>
        useVybeBreakSession({ lessonId: 1, miniLessonCount: 3, enabled }),
      { initialProps: { enabled: true } }
    );
    expect(result.current.pendingBeforeScreenIndex).toBe(1);
    const scheduledGameId = result.current.gameId;

    rerender({ enabled: false });
    expect(result.current.pendingBeforeScreenIndex).toBeNull();
    // The underlying roll is unaffected by the toggle — it's merely hidden.
    expect(result.current.gameId).toBe(scheduledGameId);

    rerender({ enabled: true });
    expect(result.current.pendingBeforeScreenIndex).toBe(1);
    expect(result.current.gameId).toBe(scheduledGameId);
  });

  it("never shows the break again this session once consumed", () => {
    mockRandomSequence([0, 0, 0]);
    const { result } = renderHook(() =>
      useVybeBreakSession({ lessonId: 1, miniLessonCount: 3, enabled: true })
    );
    expect(result.current.pendingBeforeScreenIndex).toBe(1);

    act(() => result.current.consume());
    expect(result.current.pendingBeforeScreenIndex).toBeNull();
  });

  it("rolls a fresh schedule when the lesson id changes, rather than reusing a consumed one", () => {
    mockRandomSequence([0, 0, 0, 0, 0.999, 0]);
    const { result, rerender } = renderHook(
      ({ lessonId }) =>
        useVybeBreakSession({ lessonId, miniLessonCount: 3, enabled: true }),
      { initialProps: { lessonId: 1 } }
    );
    expect(result.current.pendingBeforeScreenIndex).toBe(1);
    act(() => result.current.consume());
    expect(result.current.pendingBeforeScreenIndex).toBeNull();

    rerender({ lessonId: 2 });
    // A new lesson session rolls fresh and is not suppressed by the previous
    // lesson's consume() — this roll lands on destination 2.
    expect(result.current.pendingBeforeScreenIndex).toBe(2);
  });
});
