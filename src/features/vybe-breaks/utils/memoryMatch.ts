import type { GameLevel, GameOutcome } from "../types";

export const MEMORY_MATCH_SYMBOL_POOL = [
  "Sun",
  "Moon",
  "Cloud",
  "Zap",
  "Leaf",
  "Music",
  "Gift",
  "Rocket",
] as const;

export type MemoryMatchSymbol = (typeof MEMORY_MATCH_SYMBOL_POOL)[number];

export interface MemoryMatchCard {
  id: number;
  symbol: MemoryMatchSymbol;
}

interface MemoryMatchLevelConfig {
  pairs: number;
  gridColumns: number;
  /** Mismatched flips allowed before the level's outcome tips to "failure". */
  maxMismatches: number;
}

export const MEMORY_MATCH_LEVEL_CONFIG: Record<GameLevel, MemoryMatchLevelConfig> = {
  1: { pairs: 3, gridColumns: 3, maxMismatches: 8 },
  2: { pairs: 4, gridColumns: 4, maxMismatches: 7 },
  3: { pairs: 5, gridColumns: 5, maxMismatches: 6 },
  4: { pairs: 6, gridColumns: 4, maxMismatches: 6 },
  5: { pairs: 6, gridColumns: 4, maxMismatches: 4 },
};

export const getMemoryMatchLevelConfig = (level: GameLevel): MemoryMatchLevelConfig =>
  MEMORY_MATCH_LEVEL_CONFIG[level];

const shuffle = <T>(items: T[], random: () => number): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/** Builds a shuffled board where every symbol appears exactly twice. */
export const generateMemoryMatchBoard = (
  level: GameLevel,
  random: () => number = Math.random
): MemoryMatchCard[] => {
  const { pairs } = getMemoryMatchLevelConfig(level);
  const symbolCount = Math.min(pairs, MEMORY_MATCH_SYMBOL_POOL.length);
  const symbols = shuffle([...MEMORY_MATCH_SYMBOL_POOL], random).slice(0, symbolCount);

  const cards: MemoryMatchCard[] = symbols.flatMap((symbol, index) => [
    { id: index * 2, symbol },
    { id: index * 2 + 1, symbol },
  ]);

  return shuffle(cards, random);
};

export const evaluateMemoryMatchOutcome = (
  mismatchCount: number,
  maxMismatches: number
): GameOutcome => (mismatchCount <= maxMismatches ? "success" : "failure");
