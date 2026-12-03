import { describe, expect, it } from "vitest";
import {
  COURSE_COMPLETE_POSES,
  LESSON_COMPLETE_POSES,
  getLastCelebrationPoseKey,
  pickCelebrationPose,
  rememberCelebrationPose,
  type CelebrationPose,
} from "./celebrationPoses";
import {
  INSPIRATION_MESSAGES,
  fillInspirationMessage,
  getRandomInspirationMessage,
  pickInspirationTemplate,
} from "./inspirationMessages";

const pose = (key: string): CelebrationPose => ({ key, src: `/${key}.webp`, width: 100, height: 200 });
const pool = [pose("a"), pose("b"), pose("c")];

describe("the approved pose pools", () => {
  it.each([
    ["lesson", LESSON_COMPLETE_POSES],
    ["course", COURSE_COMPLETE_POSES],
  ])("%s pool has several real, uniquely named poses to rotate through", (_name, poses) => {
    expect(poses.length).toBeGreaterThanOrEqual(3);
    expect(new Set(poses.map((p) => p.key)).size).toBe(poses.length);
    for (const p of poses) {
      expect(p.src).toMatch(/\.webp$/);
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
    }
  });

  it("keeps the flame (streak) pose out of both: a zero streak is a normal result", () => {
    const keys = [...LESSON_COMPLETE_POSES, ...COURSE_COMPLETE_POSES].map((p) => p.key);
    expect(keys).not.toContain("player-streak");
  });
});

describe("pickCelebrationPose", () => {
  it("never returns the pose that was shown last, wherever the random number lands", () => {
    for (const last of ["a", "b", "c"]) {
      for (let r = 0; r < 1; r += 0.01) {
        expect(pickCelebrationPose(pool, last, () => r)?.key).not.toBe(last);
      }
    }
  });

  it("can still reach every other pose", () => {
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.01) seen.add(pickCelebrationPose(pool, "a", () => r)!.key);
    expect([...seen].sort()).toEqual(["b", "c"]);
  });

  it("treats an unknown or missing last pose as no restriction", () => {
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.01) seen.add(pickCelebrationPose(pool, null, () => r)!.key);
    for (let r = 0; r < 1; r += 0.01) seen.add(pickCelebrationPose(pool, "gone", () => r)!.key);
    expect([...seen].sort()).toEqual(["a", "b", "c"]);
  });

  it("uses the one pose it has, even if that is the one just shown", () => {
    expect(pickCelebrationPose([pose("only")], "only", () => 0.5)?.key).toBe("only");
  });

  it("returns nothing for an empty pool, so the modal can drop the mascot", () => {
    expect(pickCelebrationPose([], null)).toBeNull();
  });

  it("stays in range at the edges of the random number", () => {
    expect(pickCelebrationPose(pool, null, () => 0)?.key).toBe("a");
    expect(pickCelebrationPose(pool, null, () => 0.999999)?.key).toBe("c");
    expect(pickCelebrationPose(pool, null, () => 1)?.key).toBe("c");
  });

  it("is a pure read: only remembering changes what 'last' is", () => {
    rememberCelebrationPose("x");
    pickCelebrationPose(pool, getLastCelebrationPoseKey());
    expect(getLastCelebrationPoseKey()).toBe("x");
    rememberCelebrationPose("y");
    expect(getLastCelebrationPoseKey()).toBe("y");
  });
});

describe("motivation messages", () => {
  it("picks a template that still holds the name placeholder, and fills it on demand", () => {
    const withName = INSPIRATION_MESSAGES.casual_friendly.findIndex((m) => m.includes("{{student_name}}"));
    expect(withName).toBeGreaterThanOrEqual(0);
    const random = (withName + 0.5) / INSPIRATION_MESSAGES.casual_friendly.length;

    // Whatever it picks is one of the existing messages, untouched.
    expect(INSPIRATION_MESSAGES.casual_friendly).toContain(pickInspirationTemplate("casual_friendly"));

    const real = Math.random;
    Math.random = () => random;
    try {
      const picked = pickInspirationTemplate("casual_friendly");
      expect(picked).toContain("{{student_name}}");
      expect(fillInspirationMessage(picked, "Aminata")).toContain("Aminata");
      expect(fillInspirationMessage(picked, "Aminata")).not.toContain("{{");
      expect(fillInspirationMessage(picked, "  ")).toContain("friend");
      expect(fillInspirationMessage(picked, undefined)).toContain("friend");
    } finally {
      Math.random = real;
    }
  });

  it("keeps Krio and English messages in the pools", () => {
    expect(INSPIRATION_MESSAGES.casual_friendly).toContain("Another lesson done—levels dey change.");
    expect(INSPIRATION_MESSAGES.krio_motivation.length).toBeGreaterThan(0);
    expect(INSPIRATION_MESSAGES.gentle_supportive.length).toBeGreaterThan(0);
  });

  it("getRandomInspirationMessage still returns a finished, name-filled message", () => {
    for (let i = 0; i < 50; i++) {
      const message = getRandomInspirationMessage("casual_friendly", "Aminata");
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain("{{");
    }
  });
});
