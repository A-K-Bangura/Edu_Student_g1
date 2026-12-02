import {
  GAME_IDS,
  VYBE_BREAKS_STORAGE_PREFIX,
  VYBE_BREAKS_STORAGE_VERSION,
  createDefaultGameProgressByGame,
} from "../config";
import type { GameId, GameProgressByGame, VybeBreaksState } from "../types";
import { sanitizeGameProgress } from "./gameRules";

// Student-scoped, versioned browser persistence for Vybe Breaks (V1
// requirement: "Do not expose sensitive user details in the storage key" and
// "Handle student-account switching on shared devices without leaking
// another student's preferences/progression"). Mirrors the pattern already
// used for the onboarding draft (src/utils/onboardingDraft.ts): a per-account
// key, a version field, and safe fallback to defaults on anything corrupt,
// stale, or unavailable (quota/private mode).

const keyFor = (studentId: string) =>
  `${VYBE_BREAKS_STORAGE_PREFIX}:v${VYBE_BREAKS_STORAGE_VERSION}:${studentId}`;

export const createDefaultVybeBreaksState = (): VybeBreaksState => ({
  version: VYBE_BREAKS_STORAGE_VERSION,
  enabled: true,
  games: createDefaultGameProgressByGame(),
});

const sanitizeGames = (value: unknown): GameProgressByGame => {
  const raw = (value ?? {}) as Partial<Record<GameId, unknown>>;
  return GAME_IDS.reduce((acc, id) => {
    acc[id] = sanitizeGameProgress(raw[id]);
    return acc;
  }, {} as GameProgressByGame);
};

/** Validates and coerces anything parsed from storage into a safe, complete state. */
const sanitizeState = (parsed: unknown): VybeBreaksState => {
  const raw = (parsed ?? {}) as Partial<VybeBreaksState>;
  return {
    version: VYBE_BREAKS_STORAGE_VERSION,
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
    games: sanitizeGames(raw.games),
  };
};

/**
 * Loads the stored state for one student, or safe defaults when there is no
 * stable id yet (not signed in / still resolving), nothing stored, the data
 * is from a different version, or it's corrupt.
 */
export const loadVybeBreaksState = (studentId: string | null): VybeBreaksState => {
  if (!studentId) {
    return createDefaultVybeBreaksState();
  }
  try {
    const raw = localStorage.getItem(keyFor(studentId));
    if (!raw) {
      return createDefaultVybeBreaksState();
    }
    const parsed = JSON.parse(raw) as Partial<VybeBreaksState> | null;
    if (!parsed || parsed.version !== VYBE_BREAKS_STORAGE_VERSION) {
      // A future version bump invalidates the old shape outright (V1 has no
      // migration to run) rather than risk misreading stale fields.
      return createDefaultVybeBreaksState();
    }
    return sanitizeState(parsed);
  } catch {
    return createDefaultVybeBreaksState();
  }
};

/** No-ops when there is no stable student id — nothing to scope the write to. */
export const saveVybeBreaksState = (
  studentId: string | null,
  state: VybeBreaksState
): void => {
  if (!studentId) {
    return;
  }
  try {
    localStorage.setItem(keyFor(studentId), JSON.stringify(state));
  } catch {
    // Quota exceeded or storage blocked (private mode): the preference and
    // progression simply don't persist this session.
  }
};
