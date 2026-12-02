import { useEffect, useRef, useState } from "react";
import {
  evaluateReactionRound,
  evaluateReactionRushOutcome,
  generateReactionDelayMs,
  getReactionRushLevelConfig,
} from "../utils/reactionRush";
import type { GameComponentProps } from "./VybeBreakScreen";

type Phase = "waiting" | "ready" | "false_start" | "round_result";

const FALSE_START_RETRY_MS = 700;
const ROUND_RESULT_PAUSE_MS = 650;

export const ReactionRushGame = ({ level, onResult }: GameComponentProps) => {
  const config = getReactionRushLevelConfig(level);
  const [roundIndex, setRoundIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [slowRounds, setSlowRounds] = useState(0);
  const [lastVerdict, setLastVerdict] = useState<"on_time" | "slow" | null>(null);
  const signalTimeRef = useRef<number | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  const scheduleTimeout = (callback: () => void, delayMs: number) => {
    const id = window.setTimeout(callback, delayMs);
    timeoutsRef.current.push(id);
    return id;
  };

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // (Re)schedules the signal every time this round is attempted — including
  // a false-start retry, which bumps `attempt` for a fresh random delay.
  useEffect(() => {
    setPhase("waiting");
    signalTimeRef.current = null;
    const delay = generateReactionDelayMs(level);
    const id = scheduleTimeout(() => {
      signalTimeRef.current = performance.now();
      setPhase("ready");
    }, delay);
    return () => window.clearTimeout(id);
  }, [roundIndex, attempt, level]);

  const handleTap = () => {
    if (phase === "waiting") {
      setPhase("false_start");
      scheduleTimeout(() => setAttempt((value) => value + 1), FALSE_START_RETRY_MS);
      return;
    }

    if (phase !== "ready") {
      return;
    }

    const reactionMs = performance.now() - (signalTimeRef.current ?? performance.now());
    const verdict = evaluateReactionRound(reactionMs, config.thresholdMs);
    const nextSlowRounds = slowRounds + (verdict === "slow" ? 1 : 0);
    setLastVerdict(verdict);
    setSlowRounds(nextSlowRounds);
    setPhase("round_result");

    scheduleTimeout(() => {
      const nextRoundIndex = roundIndex + 1;
      if (nextRoundIndex >= config.rounds) {
        onResult(evaluateReactionRushOutcome(nextSlowRounds, config.maxSlowRounds));
        return;
      }
      setRoundIndex(nextRoundIndex);
      setAttempt(0);
      setLastVerdict(null);
    }, ROUND_RESULT_PAUSE_MS);
  };

  const panelStyles: Record<Phase, string> = {
    waiting: "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400",
    ready: "bg-aquamarine-500 text-gray-900",
    false_start: "bg-amber-500 text-gray-900",
    round_result: "bg-azure-500 text-white",
  };

  const panelLabel: Record<Phase, string> = {
    waiting: "Wait for it…",
    ready: "Tap now!",
    false_start: "Too soon — wait for the signal!",
    round_result:
      lastVerdict === "on_time" ? "Nice reflexes!" : "Good try — keep going!",
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
        Round {roundIndex + 1} of {config.rounds}
      </p>

      <button
        type="button"
        onClick={handleTap}
        aria-live="polite"
        className={`flex h-40 w-full max-w-xs items-center justify-center rounded-2xl text-lg font-bold transition-colors ${panelStyles[phase]}`}
      >
        {panelLabel[phase]}
      </button>
    </div>
  );
};
