import { afterEach, describe, expect, it } from "vitest";
import { GAME_IDS, VYBE_BREAKS_STORAGE_VERSION } from "../config";
import {
  createDefaultVybeBreaksState,
  loadVybeBreaksState,
  saveVybeBreaksState,
} from "../utils/vybeBreakStorage";

afterEach(() => {
  localStorage.clear();
});

describe("loadVybeBreaksState", () => {
  it("returns safe defaults when there is no stable student id", () => {
    expect(loadVybeBreaksState(null)).toEqual(createDefaultVybeBreaksState());
  });

  it("returns safe defaults when nothing is stored for the student", () => {
    expect(loadVybeBreaksState("student-1")).toEqual(createDefaultVybeBreaksState());
  });

  it("round-trips a saved state for its own student", () => {
    const state = createDefaultVybeBreaksState();
    state.enabled = false;
    state.games.memory_match = { level: 3, winsAtLevel: 1, recentFailures: 0 };
    saveVybeBreaksState("student-1", state);

    expect(loadVybeBreaksState("student-1")).toEqual(state);
  });

  it("scopes storage per student — one student's data never leaks to another", () => {
    const state = createDefaultVybeBreaksState();
    state.enabled = false;
    saveVybeBreaksState("student-1", state);

    expect(loadVybeBreaksState("student-2")).toEqual(createDefaultVybeBreaksState());
  });

  it("falls back to defaults for corrupt JSON", () => {
    localStorage.setItem(
      `univybe:vybe-breaks:v${VYBE_BREAKS_STORAGE_VERSION}:student-1`,
      "{not valid json"
    );
    expect(loadVybeBreaksState("student-1")).toEqual(createDefaultVybeBreaksState());
  });

  it("falls back to defaults for a mismatched version", () => {
    localStorage.setItem(
      `univybe:vybe-breaks:v${VYBE_BREAKS_STORAGE_VERSION}:student-1`,
      JSON.stringify({ version: 999, enabled: false, games: {} })
    );
    expect(loadVybeBreaksState("student-1")).toEqual(createDefaultVybeBreaksState());
  });

  it("sanitizes a partially-malformed stored shape instead of discarding it outright", () => {
    localStorage.setItem(
      `univybe:vybe-breaks:v${VYBE_BREAKS_STORAGE_VERSION}:student-1`,
      JSON.stringify({
        version: VYBE_BREAKS_STORAGE_VERSION,
        enabled: "yes", // wrong type -> sanitized to the default (true)
        games: { odd_one_out: { level: 999, winsAtLevel: -1 } }, // missing games fall back
      })
    );
    const result = loadVybeBreaksState("student-1");
    expect(result.enabled).toBe(true);
    expect(result.games.odd_one_out).toEqual({ level: 5, winsAtLevel: 0, recentFailures: 0 });
    for (const id of GAME_IDS) {
      expect(result.games[id]).toBeDefined();
    }
  });

  it("does not throw and leaves nothing written when storage is unavailable", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage blocked");
      },
    });
    try {
      expect(loadVybeBreaksState("student-1")).toEqual(createDefaultVybeBreaksState());
      expect(() => saveVybeBreaksState("student-1", createDefaultVybeBreaksState())).not.toThrow();
    } finally {
      if (original) {
        Object.defineProperty(window, "localStorage", original);
      }
    }
  });
});

describe("saveVybeBreaksState", () => {
  it("is a no-op when there is no stable student id", () => {
    saveVybeBreaksState(null, createDefaultVybeBreaksState());
    expect(localStorage.length).toBe(0);
  });
});
