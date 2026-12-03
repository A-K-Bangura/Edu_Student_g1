import {
  Component,
  Suspense,
  lazy,
  useEffect,
  useState,
  type JSX,
  type LazyExoticComponent,
  type ReactNode,
} from "react";
import { Gamepad2 } from "lucide-react";
import { BottomSheet } from "../../../components/common/BottomSheet";
import { GAME_INSTRUCTIONS, GAME_TITLES, MAX_LEVEL } from "../config";
import type { GameId, GameLevel, GameOutcome } from "../types";

const OddOneOutGame = lazy(() =>
  import("./OddOneOutGame").then((m) => ({ default: m.OddOneOutGame }))
);
const MemoryMatchGame = lazy(() =>
  import("./MemoryMatchGame").then((m) => ({ default: m.MemoryMatchGame }))
);
const ReactionRushGame = lazy(() =>
  import("./ReactionRushGame").then((m) => ({ default: m.ReactionRushGame }))
);

export interface GameComponentProps {
  level: GameLevel;
  onResult: (outcome: GameOutcome) => void;
}
type GameComponent = (props: GameComponentProps) => JSX.Element;

const GAME_COMPONENTS: Record<GameId, LazyExoticComponent<GameComponent>> = {
  odd_one_out: OddOneOutGame,
  memory_match: MemoryMatchGame,
  reaction_rush: ReactionRushGame,
};

interface GameErrorBoundaryProps {
  onFailOpen: () => void;
  children: ReactNode;
}
interface GameErrorBoundaryState {
  hasError: boolean;
}

/**
 * A lazy-load or render crash must fail open (guide §8): the student can
 * still continue to the next mini-lesson rather than being stuck on a broken
 * screen. The fallback offers the same continuation the Skip button does.
 */
class GameErrorBoundary extends Component<GameErrorBoundaryProps, GameErrorBoundaryState> {
  state: GameErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): GameErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center gap-4 py-8 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            This game had trouble loading — no worries, let's keep going.
          </p>
          <button
            type="button"
            onClick={this.props.onFailOpen}
            className="px-5 py-2.5 bg-linear-to-r from-azure-500 to-blue-violet-500 text-white rounded-xl font-semibold shadow-md"
          >
            Continue Learning
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const GameLoadingFallback = () => (
  <div className="flex items-center justify-center py-16 text-sm text-gray-500 dark:text-gray-400">
    Loading game…
  </div>
);

const DifficultyPips = ({ level }: { level: GameLevel }) => (
  <div
    className="flex items-center gap-1"
    role="img"
    aria-label={`Difficulty level ${level} of ${MAX_LEVEL}`}
  >
    {Array.from({ length: MAX_LEVEL }, (_, index) => (
      <span
        key={index}
        className={`h-1.5 w-4 rounded-full ${
          index < level ? "bg-azure-500" : "bg-gray-200 dark:bg-gray-700"
        }`}
      />
    ))}
  </div>
);

export interface VybeBreakScreenProps {
  open: boolean;
  gameId: GameId;
  level: GameLevel;
  onSkip: () => void;
  onComplete: (outcome: GameOutcome) => void;
  onDisableBreaks: () => void;
}

export const VybeBreakScreen = ({
  open,
  gameId,
  level,
  onSkip,
  onComplete,
  onDisableBreaks,
}: VybeBreakScreenProps) => {
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const GameComponent = GAME_COMPONENTS[gameId];

  // A fresh game each time the overlay opens — unmounting on close (the
  // BottomSheet renders nothing while !open) already cancels the previous
  // game's own timers/listeners.
  useEffect(() => {
    if (open) {
      setOutcome(null);
    }
  }, [open, gameId]);

  const handleContinue = () => {
    if (outcome) {
      onComplete(outcome);
    } else {
      onSkip();
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onSkip}
      title="Vybe Break"
      description={GAME_TITLES[gameId]}
      footer={
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={handleContinue}
            className="w-full px-5 py-3 bg-linear-to-r from-azure-500 to-blue-violet-500 hover:from-azure-400 hover:to-blue-violet-400 text-white rounded-xl font-semibold shadow-md transition-transform hover:-translate-y-0.5"
          >
            {outcome ? "Continue Learning" : "Skip & Continue"}
          </button>
          <button
            type="button"
            onClick={onDisableBreaks}
            className="text-xs text-gray-500 dark:text-gray-400 underline underline-offset-2"
          >
            No more breaks
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-azure-500 dark:text-azure-400">
            <Gamepad2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-sm text-gray-700 dark:text-gray-300">
              {GAME_INSTRUCTIONS[gameId]}
            </p>
          </div>
          <DifficultyPips level={level} />
        </div>

        <GameErrorBoundary onFailOpen={onSkip}>
          <Suspense fallback={<GameLoadingFallback />}>
            {outcome ? (
              <div
                role="status"
                className="flex flex-col items-center gap-2 py-10 text-center"
              >
                <p className="text-lg font-semibold text-gray-900 dark:text-white">
                  {outcome === "success" ? "Nice one!" : "Good effort!"}
                </p>
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  {outcome === "success"
                    ? "That's a win toward your next level."
                    : "Every try counts — you'll keep your level either way."}
                </p>
              </div>
            ) : (
              <GameComponent level={level} onResult={setOutcome} />
            )}
          </Suspense>
        </GameErrorBoundary>
      </div>
    </BottomSheet>
  );
};
