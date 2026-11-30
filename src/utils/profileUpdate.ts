import axios from "axios";
import { isAcademicLevel } from "../constants/academicLevels";
import type { ApiResponse } from "../types";
import type { UpdateProfileData, UserProfile } from "../types/profile";
import { ApiError } from "./apiError";
import { isSpecialLevel } from "./onboardingValidation";

/** The social platforms the edit form offers, in the order they're listed. */
export const SOCIAL_LINK_KEYS = [
  "linkedin",
  "twitter",
  "github",
  "portfolio",
  "facebook",
  "instagram",
  "tiktok",
] as const;

type SocialLinks = NonNullable<UpdateProfileData["social_links"]>;

/**
 * `<input type="date">` only accepts "2003-05-01", but Laravel serialises the
 * `date` cast as a full timestamp ("2003-05-01T00:00:00.000000Z"), which the
 * box showed as blank. The backend runs in UTC, so the first ten characters
 * are the stored date.
 */
export const toDateInputValue = (value: string | null | undefined): string =>
  /^\d{4}-\d{2}-\d{2}/.exec(value ?? "")?.[0] ?? "";

/** Only the platforms the form knows, and only those actually filled in. */
const filledLinks = (links: unknown): SocialLinks => {
  const source = (links ?? {}) as Record<string, unknown>;
  const result: SocialLinks = {};
  for (const key of SOCIAL_LINK_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) result[key] = value.trim();
  }
  return result;
};

/** The values the edit form starts with. */
export const toProfileForm = (profile: UserProfile): UpdateProfileData => ({
  firstname: profile.firstname || "",
  lastname: profile.lastname || "",
  phone: profile.phone || "",
  date_of_birth: toDateInputValue(profile.date_of_birth),
  gender: profile.gender || undefined,
  bio: profile.bio || "",
  interests: profile.interests || [],
  university_id: profile.university?.id,
  faculty_id: profile.faculty?.id,
  department_id: profile.department?.id,
  student_id: profile.student_id || "",
  level: isAcademicLevel(profile.level) ? profile.level : undefined,
  organization_id: profile.organization?.id,
  social_links: filledLinks(profile.social_links),
});

const text = (value: string | null | undefined): string => (value ?? "").trim();

/** Optional fields a student can empty again. */
const CLEARABLE = ["phone", "date_of_birth", "gender", "bio", "student_id"] as const;

/**
 * The body for `PUT /student/profile`: only what the student changed.
 *
 * - **Untouched fields are left out.** The form used to send everything,
 *   blanks included; Laravel turns "" into null and no rule allows null, so
 *   saving anything (a social link, say) answered 422.
 * - **An optional field the student cleared is sent as `null`**, meaning
 *   "clear it". The backend has to accept that (`nullable`, and
 *   `array_key_exists` rather than `isset`); until it does, it answers 422
 *   with a reason rather than quietly keeping the old value.
 * - **The level being saved decides which affiliation is sent**: an
 *   organization for UnderGrad/graduate, otherwise a university. The backend
 *   ignores a university for the first and rejects an organization for the
 *   second. When a student crosses between the two, it removes the old one.
 * - **University, faculty and department travel together.** The backend
 *   applies faculty and department only when `university_id` is present, and
 *   `university_id` on its own wipes both.
 * - **Social links are replaced as a whole**, so when any of them changes,
 *   every filled-in one is sent; a removed link is simply absent, and `{}`
 *   means "remove them all".
 */
export const buildProfileUpdate = (
  initial: UpdateProfileData,
  current: UpdateProfileData
): UpdateProfileData => {
  const changes: UpdateProfileData = {};

  // Names are required: the form won't submit a blank one, and none is ever sent.
  for (const field of ["firstname", "lastname"] as const) {
    const next = text(current[field]);
    if (next && next !== text(initial[field])) changes[field] = next;
  }

  for (const field of CLEARABLE) {
    const next = text(current[field]);
    if (next !== text(initial[field])) {
      Object.assign(changes, { [field]: next || null });
    }
  }

  if (JSON.stringify(current.interests ?? []) !== JSON.stringify(initial.interests ?? [])) {
    changes.interests = current.interests ?? [];
  }

  // A level or organization can be changed, but not emptied: the backend
  // accepts null for neither.
  if (current.level && current.level !== initial.level) changes.level = current.level;

  if (isSpecialLevel(current.level ?? "")) {
    if (current.organization_id && current.organization_id !== initial.organization_id) {
      changes.organization_id = current.organization_id;
    }
  } else {
    const affiliation = ["university_id", "faculty_id", "department_id"] as const;
    // With no university selected there is nothing the backend can apply.
    if (current.university_id && affiliation.some((f) => current[f] !== initial[f])) {
      for (const field of affiliation) {
        if (current[field]) changes[field] = current[field];
      }
    }
  }

  const before = filledLinks(initial.social_links);
  const after = filledLinks(current.social_links);
  if (SOCIAL_LINK_KEYS.some((key) => before[key] !== after[key])) {
    changes.social_links = after;
  }

  return changes;
};

export interface ProfileUpdateError {
  summary: string;
  /** One line per problem field, in the server's own words. */
  details: string[];
}

/**
 * What to tell the student when saving fails. A 422 from this API carries a
 * message per field in `error.details`; the form used to show only axios's
 * "Request failed with status code 422".
 */
export const describeProfileUpdateError = (error: unknown): ProfileUpdateError => {
  if (axios.isAxiosError<ApiResponse>(error)) {
    if (!error.response) {
      return {
        summary: "We couldn't reach the server. Check your connection and try again.",
        details: [],
      };
    }
    // A 500's message can carry internals; don't show it.
    if (error.response.status >= 500) {
      return {
        summary: "We couldn't save your profile right now. Please try again in a moment.",
        details: [],
      };
    }
    if (error.response.status === 422) {
      const fields = error.response.data?.error?.details as
        | Record<string, unknown>
        | undefined;
      const details = Object.values(fields ?? {})
        .map((messages) => (Array.isArray(messages) ? messages[0] : messages))
        .filter((message): message is string => typeof message === "string");
      if (details.length > 0) {
        return { summary: "Please fix the following:", details: [...new Set(details)] };
      }
    }
    return {
      summary: ApiError.fromAxiosError(error).getUserFriendlyMessage(),
      details: [],
    };
  }

  return {
    summary:
      error instanceof Error ? error.message : "Failed to update profile. Please try again.",
    details: [],
  };
};
