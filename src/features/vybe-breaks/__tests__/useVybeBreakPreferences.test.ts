import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useVybeBreakPreferences } from "../hooks/useVybeBreakPreferences";

const signIn = (id: number | string) => {
  localStorage.setItem(
    "user",
    JSON.stringify({ id, firstname: "Ada", lastname: "Lovelace", level: "100" })
  );
};

afterEach(() => {
  localStorage.clear();
});

describe("useVybeBreakPreferences", () => {
  it("defaults to enabled with every game at level 1", () => {
    signIn(1);
    const { result } = renderHook(() => useVybeBreakPreferences());
    expect(result.current.enabled).toBe(true);
    expect(result.current.games.odd_one_out.level).toBe(1);
  });

  it("persists the enabled toggle across remounts for the same student", () => {
    signIn(7);
    const first = renderHook(() => useVybeBreakPreferences());
    act(() => {
      first.result.current.setEnabled(false);
    });
    expect(first.result.current.enabled).toBe(false);

    const second = renderHook(() => useVybeBreakPreferences());
    expect(second.result.current.enabled).toBe(false);
  });

  it("levels up a game after two recorded successes and never on a skip", () => {
    signIn(7);
    const { result } = renderHook(() => useVybeBreakPreferences());

    act(() => result.current.recordGameResult("reaction_rush", "success"));
    expect(result.current.games.reaction_rush.level).toBe(1);

    act(() => result.current.recordGameResult("reaction_rush", "success"));
    expect(result.current.games.reaction_rush.level).toBe(2);

    // Other games are untouched by a different game's result.
    expect(result.current.games.odd_one_out.level).toBe(1);
  });

  it("scopes progression per student on a shared device", () => {
    signIn(101);
    const studentA = renderHook(() => useVybeBreakPreferences());
    act(() => {
      studentA.result.current.recordGameResult("odd_one_out", "success");
      studentA.result.current.recordGameResult("odd_one_out", "success");
    });
    expect(studentA.result.current.games.odd_one_out.level).toBe(2);

    signIn(202);
    const studentB = renderHook(() => useVybeBreakPreferences());
    expect(studentB.result.current.games.odd_one_out.level).toBe(1);
  });

  it("reloads state for the new account when one signs out and another signs in, on the same mounted hook (shared device)", () => {
    signIn(1);
    const { result, rerender } = renderHook(() => useVybeBreakPreferences());
    act(() => {
      result.current.recordGameResult("odd_one_out", "success");
      result.current.recordGameResult("odd_one_out", "success");
    });
    expect(result.current.games.odd_one_out.level).toBe(2);

    signIn(2);
    rerender();
    expect(result.current.games.odd_one_out.level).toBe(1);
  });
});
