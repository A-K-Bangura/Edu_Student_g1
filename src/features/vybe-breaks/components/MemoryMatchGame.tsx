import { useEffect, useRef, useState } from "react";
import { Cloud, Gift, Leaf, Moon, Music, Rocket, Sun, Zap } from "lucide-react";
import {
  evaluateMemoryMatchOutcome,
  generateMemoryMatchBoard,
  getMemoryMatchLevelConfig,
  type MemoryMatchCard,
  type MemoryMatchSymbol,
} from "../utils/memoryMatch";
import type { GameComponentProps } from "./VybeBreakScreen";

const SYMBOL_ICONS: Record<MemoryMatchSymbol, typeof Sun> = {
  Sun,
  Moon,
  Cloud,
  Zap,
  Leaf,
  Music,
  Gift,
  Rocket,
};

const MISMATCH_REVEAL_MS = 650;
const MATCH_SETTLE_MS = 350;

export const MemoryMatchGame = ({ level, onResult }: GameComponentProps) => {
  const { gridColumns, maxMismatches } = getMemoryMatchLevelConfig(level);
  const [cards] = useState<MemoryMatchCard[]>(() => generateMemoryMatchBoard(level));
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [matchedIds, setMatchedIds] = useState<Set<number>>(new Set());
  const [mismatchCount, setMismatchCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const timeoutsRef = useRef<number[]>([]);

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const scheduleTimeout = (callback: () => void, delayMs: number) => {
    const id = window.setTimeout(callback, delayMs);
    timeoutsRef.current.push(id);
  };

  const handleFlip = (card: MemoryMatchCard) => {
    if (checking || matchedIds.has(card.id) || flippedIds.includes(card.id)) {
      return;
    }
    if (flippedIds.length === 2) {
      return;
    }

    const nextFlipped = [...flippedIds, card.id];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length < 2) {
      return;
    }

    setChecking(true);
    const [firstId, secondId] = nextFlipped;
    const firstCard = cards.find((c) => c.id === firstId);
    const secondCard = cards.find((c) => c.id === secondId);
    const isMatch = firstCard?.symbol === secondCard?.symbol;

    if (isMatch) {
      scheduleTimeout(() => {
        const nextMatched = new Set(matchedIds);
        nextMatched.add(firstId);
        nextMatched.add(secondId);
        setMatchedIds(nextMatched);
        setFlippedIds([]);
        setChecking(false);
        if (nextMatched.size >= cards.length) {
          onResult(evaluateMemoryMatchOutcome(mismatchCount, maxMismatches));
        }
      }, MATCH_SETTLE_MS);
    } else {
      setMismatchCount((count) => count + 1);
      scheduleTimeout(() => {
        setFlippedIds([]);
        setChecking(false);
      }, MISMATCH_REVEAL_MS);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
        {matchedIds.size / 2} of {cards.length / 2} pairs found
      </p>

      <div
        className="grid w-full max-w-xs gap-2.5"
        style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
      >
        {cards.map((card) => {
          const isMatched = matchedIds.has(card.id);
          const isFaceUp = isMatched || flippedIds.includes(card.id);
          const Icon = SYMBOL_ICONS[card.symbol];
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleFlip(card)}
              disabled={isMatched}
              aria-label={isFaceUp ? card.symbol : "Face-down card"}
              className={`flex aspect-square items-center justify-center rounded-xl border-2 transition-colors ${
                isMatched
                  ? "border-aquamarine-500 bg-aquamarine-900/30"
                  : isFaceUp
                  ? "border-azure-400 bg-azure-900/40 dark:border-azure-600"
                  : "border-transparent bg-blue-violet-500/90 hover:bg-blue-violet-500 dark:bg-blue-violet-400/80"
              }`}
            >
              {isFaceUp ? (
                <Icon className="h-6 w-6 text-azure-500 dark:text-azure-300" aria-hidden="true" />
              ) : (
                <span className="sr-only">Hidden</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
