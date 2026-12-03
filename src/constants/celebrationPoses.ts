import { journeyImages } from "../assets/journey";
import { playerImages } from "../assets/player";

/** One approved Vybe pose for the lesson-complete moment. */
export interface CelebrationPose {
  /** Registry name, e.g. `pose-thumbs-up`. Used to avoid showing a pose twice in a row. */
  key: string;
  src: string;
  width: number;
  height: number;
}

interface PoseSource {
  src: string;
  width: number;
  height: number;
}

/**
 * Looks the names up rather than importing each one, so a pose that is
 * renamed or dropped from the generated registry just leaves the pool, and the
 * modal degrades to fewer poses (or none) instead of rendering a broken image.
 */
const fromRegistry = (
  registry: Record<string, PoseSource>,
  names: readonly string[]
): CelebrationPose[] =>
  names
    .filter((name) => Object.prototype.hasOwnProperty.call(registry, name))
    .map((name) => ({ key: name, ...registry[name] }));

/** Encouraging poses for an ordinary lesson. No flame (a zero streak would contradict it) and no check badge (the modal already shows one). */
export const LESSON_COMPLETE_POSES: readonly CelebrationPose[] = [
  ...fromRegistry(journeyImages, ["pose-thumbs-up", "pose-cheer", "pose-aha"]),
  ...fromRegistry(playerImages, ["player-star"]),
];

/** Bigger-occasion poses for the last lesson of a course. */
export const COURSE_COMPLETE_POSES: readonly CelebrationPose[] = [
  ...fromRegistry(playerImages, [
    "player-graduate",
    "player-trophy",
    "player-medal",
    "player-star",
  ]),
  ...fromRegistry(journeyImages, ["pose-cheer"]),
];

/**
 * Picks a pose at random, leaving out `lastKey` when there is anything else to
 * show. A pool of one just returns its only pose; an empty pool returns null.
 * Pure: the caller records what it showed (see `rememberCelebrationPose`), so
 * React's double-invoked initialisers can't corrupt the memory.
 */
export const pickCelebrationPose = (
  pool: readonly CelebrationPose[],
  lastKey: string | null,
  random: () => number = Math.random
): CelebrationPose | null => {
  if (pool.length === 0) return null;
  const candidates =
    pool.length > 1 ? pool.filter((pose) => pose.key !== lastKey) : pool;
  const index = Math.min(
    candidates.length - 1,
    Math.floor(random() * candidates.length)
  );
  return candidates[index];
};

// Survives the modal unmounting between completions, which is the whole point:
// it is what makes "no immediate repeat" possible across successive lessons.
let lastCelebrationPoseKey: string | null = null;

export const getLastCelebrationPoseKey = (): string | null =>
  lastCelebrationPoseKey;

export const rememberCelebrationPose = (key: string): void => {
  lastCelebrationPoseKey = key;
};
