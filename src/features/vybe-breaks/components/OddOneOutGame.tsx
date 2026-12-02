import { useEffect, useRef, useState } from "react";
import { Circle, Flame, Heart, Hexagon, Octagon, Square, Star, Triangle } from "lucide-react";
import {
  ODD_ONE_OUT_MAX_ATTEMPTS_PER_ROUND,
  evaluateOddOneOutOutcome,
  generateOddOneOutRound,
  getOddOneOutLevelConfig,
  type OddOneOutRound,
  type OddOneOutShape,
} from "../utils/oddOneOut";
import type { GameComponentProps } from "./VybeBreakScreen";

const SHAPE_ICONS: Record<OddOneOutShape, typeof Circle> = {
  Circle,
  Square,
  Hexagon,
  Octagon,
  Triangle,
  Star,
  Flame,
  Heart,
};

const FEEDBACK_DELAY_MS = 450;

export const OddOneOutGame = ({ level, onResult }: GameComponentProps) => {
  const totalRounds = getOddOneOutLevelConfig(level).rounds;
  const [roundIndex, setRoundIndex] = useState(0);
  const [round, setRound] = useState<OddOneOutRound>(() => generateOddOneOutRound(level));
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [missedRounds, setMissedRounds] = useState(0);
  const [feedback, setFeedback] = useState<"idle" | "correct" | "wrong">("idle");
  const [locked, setLocked] = useState(false);
  const timeoutsRef = useRef<number[]>([]);

  const scheduleTimeout = (callback: () => void, delayMs: number) => {
    const id = window.setTimeout(callback, delayMs);
    timeoutsRef.current.push(id);
  };

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const advance = (missedThisRound: boolean) => {
    const nextMissed = missedRounds + (missedThisRound ? 1 : 0);
    const nextRoundIndex = roundIndex + 1;

    if (nextRoundIndex >= totalRounds) {
      onResult(evaluateOddOneOutOutcome(nextMissed));
      return;
    }

    setMissedRounds(nextMissed);
    setRoundIndex(nextRoundIndex);
    setRound(generateOddOneOutRound(level));
    setWrongAttempts(0);
    setFeedback("idle");
    setLocked(false);
  };

  const handleTap = (index: number) => {
    if (locked) {
      return;
    }

    if (index === round.oddIndex) {
      setFeedback("correct");
      setLocked(true);
      scheduleTimeout(() => advance(false), FEEDBACK_DELAY_MS);
      return;
    }

    const nextWrongAttempts = wrongAttempts + 1;
    setWrongAttempts(nextWrongAttempts);
    setFeedback("wrong");

    if (nextWrongAttempts >= ODD_ONE_OUT_MAX_ATTEMPTS_PER_ROUND) {
      setLocked(true);
      scheduleTimeout(() => advance(true), FEEDBACK_DELAY_MS);
    } else {
      scheduleTimeout(() => setFeedback("idle"), FEEDBACK_DELAY_MS);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
        Round {roundIndex + 1} of {totalRounds}
      </p>

      <div
        className="grid w-full max-w-xs gap-3"
        style={{ gridTemplateColumns: `repeat(${round.gridColumns}, minmax(0, 1fr))` }}
      >
        {round.cells.map((cell, index) => {
          const Icon = SHAPE_ICONS[cell.shape];
          return (
            <button
              key={index}
              type="button"
              onClick={() => handleTap(index)}
              disabled={locked}
              aria-label={`Symbol ${index + 1}`}
              className={`flex aspect-square items-center justify-center rounded-xl border-2 bg-gray-50 text-gray-700 transition-colors dark:bg-gray-800 dark:text-gray-200 ${
                feedback === "correct" && index === round.oddIndex
                  ? "border-aquamarine-500 bg-aquamarine-900/40"
                  : "border-transparent hover:border-azure-300 dark:hover:border-azure-700"
              }`}
            >
              <Icon
                className="h-7 w-7"
                style={{ transform: `rotate(${cell.rotationDeg}deg)` }}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      <p
        aria-live="polite"
        className="min-h-[1.25rem] text-sm font-medium text-gray-600 dark:text-gray-300"
      >
        {feedback === "wrong" ? "Not quite — try another one!" : " "}
      </p>
    </div>
  );
};
