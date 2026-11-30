import type { UserProfile } from "../types/profile";

/** What Edit Profile can change and other pages read from the stored `user`. */
const SYNCED_FIELDS = [
  "firstname",
  "lastname",
  "full_name",
  "level",
  "year_of_study",
  "university",
  "faculty",
  "department",
  "organization",
] as const;

/**
 * Courses, the Dashboard and the Leaderboard take the student's level and
 * affiliation from the `user` saved at sign-in. Copy a saved profile into it,
 * or they keep using the old ones until the next sign-in. A field the server
 * didn't return is left alone; one it returned as `null` is cleared.
 */
export const syncStoredUser = (saved: Partial<UserProfile> | undefined): void => {
  if (!saved) return;
  try {
    const user: unknown = JSON.parse(localStorage.getItem("user") ?? "null");
    if (!user || typeof user !== "object") return;
    const changes = Object.fromEntries(
      SYNCED_FIELDS.filter((field) => saved[field] !== undefined).map((field) => [
        field,
        saved[field],
      ])
    );
    localStorage.setItem("user", JSON.stringify({ ...user, ...changes }));
  } catch {
    // Unreadable or unavailable storage: the next sign-in writes it afresh.
  }
};
