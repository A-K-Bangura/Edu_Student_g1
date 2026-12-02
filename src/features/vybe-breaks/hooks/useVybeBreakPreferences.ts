import { useCallback, useEffect, useRef, useState } from "react";
import { getOnboardingAccountId } from "../../../utils/onboardingSession";
import { applyGameOutcome } from "../utils/gameRules";
import { loadVybeBreaksState, saveVybeBreaksState } from "../utils/vybeBreakStorage";
import type { GameId, GameOutcome, GameProgressByGame } from "../types";

/**
 * Student-scoped Vybe Breaks preference + per-game progression, backed by
 * localStorage. `getOnboardingAccountId` (src/utils/onboardingSession.ts) is
 * reused as-is — it already resolves "which account is this session acting
 * as", the same stable id the onboarding draft scopes itself by.
 */
export const useVybeBreakPreferences = () => {
  // Read fresh (not memoized) so a sign-out/sign-in on a shared device is
  // picked up without requiring a full remount of this hook's owner.
  const studentId = getOnboardingAccountId();
  const [state, setState] = useState(() => loadVybeBreaksState(studentId));
  const studentIdRef = useRef(studentId);

  useEffect(() => {
    if (studentIdRef.current !== studentId) {
      studentIdRef.current = studentId;
      setState(loadVybeBreaksState(studentId));
    }
  }, [studentId]);

  const setEnabled = useCallback(
    (enabled: boolean) => {
      setState((current) => {
        const next = { ...current, enabled };
        saveVybeBreaksState(studentId, next);
        return next;
      });
    },
    [studentId]
  );

  /** Skipping never calls this — only an actually-played game's result does. */
  const recordGameResult = useCallback(
    (gameId: GameId, outcome: GameOutcome) => {
      setState((current) => {
        const games: GameProgressByGame = {
          ...current.games,
          [gameId]: applyGameOutcome(current.games[gameId], outcome),
        };
        const next = { ...current, games };
        saveVybeBreaksState(studentId, next);
        return next;
      });
    },
    [studentId]
  );

  return {
    enabled: state.enabled,
    games: state.games,
    setEnabled,
    recordGameResult,
  };
};
