import { describe, expect, it } from "vitest";
import type { AxiosError } from "axios";
import { ACADEMIC_LEVEL_OPTIONS } from "../constants/academicLevels";
import type { UpdateProfileData, UserProfile } from "../types/profile";
import {
  SOCIAL_LINK_KEYS,
  buildProfileUpdate,
  describeProfileUpdateError,
  toDateInputValue,
  toProfileForm,
} from "./profileUpdate";

/** What `GET /student/profile` returns for a student who has only done onboarding. */
const freshStudent = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "uuid-1",
    email: "amara@example.com",
    firstname: "Amara",
    lastname: "Kamara",
    phone: null,
    date_of_birth: null,
    gender: null,
    bio: null,
    interests: null,
    university: { id: 1, name: "Fourah Bay College" },
    faculty: { id: 2, name: "Engineering" },
    department: { id: 3, name: "Electrical" },
    student_id: null,
    level: "200",
    social_links: null,
    ...overrides,
  }) as unknown as UserProfile;

const filledStudent = () =>
  freshStudent({
    phone: "+232 76 123456",
    // Laravel's `date` cast serialises as a full UTC timestamp.
    date_of_birth: "2003-05-01T00:00:00.000000Z",
    gender: "female",
    bio: "Engineering student.",
    interests: ["Robotics", "Maths"],
    student_id: "FBC/123",
    social_links: { linkedin: "https://linkedin.com/in/amara", github: "https://github.com/amara" },
  });

/** The student opens the form and makes `edit` to it. */
const submit = (profile: UserProfile, edit: Partial<UpdateProfileData> = {}) => {
  const initial = toProfileForm(profile);
  return buildProfileUpdate(initial, { ...initial, ...edit });
};

describe("toDateInputValue", () => {
  it("turns the API's timestamp into what a date box accepts", () => {
    expect(toDateInputValue("2003-05-01T00:00:00.000000Z")).toBe("2003-05-01");
  });

  it("keeps a plain date, and is empty for nothing or nonsense", () => {
    expect(toDateInputValue("2003-05-01")).toBe("2003-05-01");
    expect(toDateInputValue(null)).toBe("");
    expect(toDateInputValue(undefined)).toBe("");
    expect(toDateInputValue("")).toBe("");
    expect(toDateInputValue("not a date")).toBe("");
  });
});

describe("toProfileForm", () => {
  it("fills the form from a profile whose optional fields are all null", () => {
    expect(toProfileForm(freshStudent())).toEqual({
      firstname: "Amara",
      lastname: "Kamara",
      phone: "",
      date_of_birth: "",
      gender: undefined,
      bio: "",
      interests: [],
      university_id: 1,
      faculty_id: 2,
      department_id: 3,
      student_id: "",
      level: "200",
      social_links: {},
    });
  });

  it("shows a saved date of birth (it used to appear blank)", () => {
    expect(toProfileForm(filledStudent()).date_of_birth).toBe("2003-05-01");
  });

  it("copes with an empty list for social links, blank entries and unknown keys", () => {
    // PHP serialises an empty associative array as [].
    expect(toProfileForm(freshStudent({ social_links: [] })).social_links).toEqual({});
    expect(
      toProfileForm(
        freshStudent({
          social_links: { linkedin: "", github: null, twitter: "  ", website: "https://x.test" },
        })
      ).social_links
    ).toEqual({});
  });

  it.each(ACADEMIC_LEVEL_OPTIONS.map((option) => option.value))(
    "starts the level dropdown on a stored %s",
    (level) => {
      expect(toProfileForm(freshStudent({ level })).level).toBe(level);
    }
  );

  it.each([null, undefined, "", "600", "Year 2", "undergrad"])(
    "leaves the dropdown unselected for a stored level of %j",
    (level) => {
      expect(toProfileForm(freshStudent({ level })).level).toBeUndefined();
    }
  );

  it("remembers the saved organization", () => {
    const profile = freshStudent({ level: "graduate", organization: { id: 7, name: "Org" } });
    expect(toProfileForm(profile).organization_id).toBe(7);
  });
});

describe("buildProfileUpdate — only what changed", () => {
  it("sends nothing when nothing changed, for a fresh and a filled-in student", () => {
    expect(submit(freshStudent())).toEqual({});
    expect(submit(filledStudent())).toEqual({});
    expect(submit(freshStudent({ social_links: [] }))).toEqual({});
  });

  // The reported bug: this used to send phone "", date_of_birth "", gender null,
  // bio "", student_id "" alongside the link, and the backend answered 422.
  it("sends only the link when a fresh student adds one social link", () => {
    expect(
      submit(freshStudent(), { social_links: { linkedin: "https://linkedin.com/in/amara" } })
    ).toEqual({ social_links: { linkedin: "https://linkedin.com/in/amara" } });
  });

  it.each([
    ["phone", "+232 76 000000"],
    ["date_of_birth", "2004-01-02"],
    ["gender", "male"],
    ["bio", "New bio"],
    ["student_id", "NEW/1"],
    ["firstname", "Mariama"],
    ["lastname", "Sesay"],
  ])("sends just %s when only it changes", (field, value) => {
    expect(submit(filledStudent(), { [field]: value })).toEqual({ [field]: value });
  });

  it("ignores surrounding whitespace, so a stray space isn't a change", () => {
    expect(submit(filledStudent(), { bio: "  Engineering student.  ", firstname: "Amara " })).toEqual({});
  });

  it("trims what it does send", () => {
    expect(submit(filledStudent(), { bio: "  Changed.  " })).toEqual({ bio: "Changed." });
  });

  it("sends interests when they change, including emptying the list", () => {
    expect(submit(filledStudent(), { interests: ["Maths"] })).toEqual({ interests: ["Maths"] });
    expect(submit(filledStudent(), { interests: [] })).toEqual({ interests: [] });
  });
});

describe("buildProfileUpdate — clearing a field", () => {
  it.each(["phone", "date_of_birth", "bio", "student_id"])(
    "sends null (meaning 'clear it') when the student empties %s",
    (field) => {
      expect(submit(filledStudent(), { [field]: "" })).toEqual({ [field]: null });
    }
  );

  it("sends null when gender goes back to 'Select gender'", () => {
    expect(submit(filledStudent(), { gender: "" as UpdateProfileData["gender"] })).toEqual({
      gender: null,
    });
  });

  it("treats whitespace only as cleared", () => {
    expect(submit(filledStudent(), { bio: "   " })).toEqual({ bio: null });
  });

  it("never sends null for a field that was already empty", () => {
    expect(submit(freshStudent(), { bio: "", phone: "  ", student_id: "" })).toEqual({});
  });

  it("never blanks a name — those are required, so a blank one is left out", () => {
    expect(submit(filledStudent(), { firstname: "", lastname: "   " })).toEqual({});
  });
});

describe("buildProfileUpdate — university, faculty and department", () => {
  // ProfileController applies faculty/department only inside the university
  // block, and sending university_id on its own wipes both.
  it("sends all three when only the department changes", () => {
    expect(submit(filledStudent(), { department_id: 9 })).toEqual({
      university_id: 1,
      faculty_id: 2,
      department_id: 9,
    });
  });

  it("sends university and faculty (no department) when the faculty changes", () => {
    expect(submit(filledStudent(), { faculty_id: 8, department_id: undefined })).toEqual({
      university_id: 1,
      faculty_id: 8,
    });
  });

  it("sends just the university when it changes and the rest is reset", () => {
    expect(
      submit(filledStudent(), { university_id: 5, faculty_id: undefined, department_id: undefined })
    ).toEqual({ university_id: 5 });
  });

  it("sends none of them when none changed, so other edits don't reset anything", () => {
    expect(Object.keys(submit(filledStudent(), { bio: "x" }))).toEqual(["bio"]);
  });

  it("sends nothing for them when the university is deselected (there's no way to clear it)", () => {
    expect(
      submit(filledStudent(), {
        university_id: undefined,
        faculty_id: undefined,
        department_id: undefined,
      })
    ).toEqual({});
  });
});

describe("buildProfileUpdate — academic level", () => {
  const orgStudent = (level = "UnderGrad") =>
    freshStudent({
      level,
      university: null,
      faculty: null,
      department: null,
      organization: { id: 7, name: "Org" },
    });

  // `year_of_study` (what the old number box sent) is only converted for 1–5;
  // 6–10 answered "success" and changed nothing.
  it("sends the chosen level itself, and never a year of study", () => {
    expect(submit(filledStudent(), { level: "300" })).toEqual({ level: "300" });
  });

  it("sends nothing for a level that can't be emptied", () => {
    expect(submit(filledStudent(), { level: undefined })).toEqual({});
  });

  it("sends only the level when moving to Graduate, though the form still holds a university", () => {
    expect(submit(filledStudent(), { level: "graduate" })).toEqual({ level: "graduate" });
  });

  it("drops a university choice made before switching to Undergraduate", () => {
    expect(submit(filledStudent(), { department_id: 9, level: "UnderGrad" })).toEqual({
      level: "UnderGrad",
    });
  });

  it("sends the organization chosen with a move to Graduate", () => {
    expect(submit(filledStudent(), { level: "graduate", organization_id: 7 })).toEqual({
      level: "graduate",
      organization_id: 7,
    });
  });

  it("keeps the organization between Undergraduate and Graduate", () => {
    expect(submit(orgStudent(), { level: "graduate" })).toEqual({ level: "graduate" });
  });

  it("sends a changed organization, and nothing for a deselected one", () => {
    expect(submit(orgStudent(), { organization_id: 8 })).toEqual({ organization_id: 8 });
    expect(submit(orgStudent(), { organization_id: undefined })).toEqual({});
  });

  // The backend answers 400 to an organization for a 100–500 level.
  it("sends the university set, and no organization, when moving to a numbered level", () => {
    expect(
      submit(orgStudent(), {
        level: "100",
        university_id: 1,
        faculty_id: 2,
        department_id: 3,
        organization_id: 8,
      })
    ).toEqual({ level: "100", university_id: 1, faculty_id: 2, department_id: 3 });
  });
});

describe("buildProfileUpdate — social links (the backend replaces the whole set)", () => {
  const saved = { linkedin: "https://linkedin.com/in/amara", github: "https://github.com/amara" };

  it("keeps the other links when one is added", () => {
    expect(
      submit(filledStudent(), { social_links: { ...saved, tiktok: "https://tiktok.com/@amara" } })
    ).toEqual({ social_links: { ...saved, tiktok: "https://tiktok.com/@amara" } });
  });

  it("removes a cleared link by leaving it out — never as an empty string", () => {
    expect(submit(filledStudent(), { social_links: { ...saved, linkedin: "" } })).toEqual({
      social_links: { github: saved.github },
    });
  });

  it("sends an empty object when every link is removed", () => {
    expect(submit(filledStudent(), { social_links: { linkedin: "", github: "  " } })).toEqual({
      social_links: {},
    });
  });

  it("supports all seven platforms the form offers", () => {
    const all = Object.fromEntries(SOCIAL_LINK_KEYS.map((k) => [k, `https://example.com/${k}`]));
    expect(submit(freshStudent(), { social_links: all })).toEqual({ social_links: all });
    expect(SOCIAL_LINK_KEYS).toEqual([
      "linkedin",
      "twitter",
      "github",
      "portfolio",
      "facebook",
      "instagram",
      "tiktok",
    ]);
  });

  it("doesn't treat a different key order, or untouched blanks, as a change", () => {
    expect(
      submit(filledStudent(), {
        social_links: { github: saved.github, linkedin: saved.linkedin, facebook: "" },
      })
    ).toEqual({});
  });
});

describe("buildProfileUpdate — never sends an empty string", () => {
  it("holds across a pile of edits at once", () => {
    const body = submit(filledStudent(), {
      phone: "",
      bio: "",
      student_id: " ",
      date_of_birth: "",
      gender: "" as UpdateProfileData["gender"],
      firstname: "",
      social_links: { linkedin: "", github: "" },
    });

    expect(JSON.stringify(body)).not.toContain('""');
  });
});

describe("describeProfileUpdateError", () => {
  const axiosError = (status: number | null, data: unknown = {}) =>
    ({
      isAxiosError: true,
      message: status ? `Request failed with status code ${status}` : "Network Error",
      response: status === null ? undefined : { status, data },
    }) as unknown as AxiosError;

  const validation = (details: unknown) =>
    axiosError(422, {
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Validation failed", details },
    });

  it("shows what the server said about each field, not 'status code 422'", () => {
    const result = describeProfileUpdateError(
      validation({
        "social_links.linkedin": ["LinkedIn URL must be a valid URL."],
        date_of_birth: ["Date of birth must be in the past.", "Second message."],
      })
    );

    expect(result.summary).toMatch(/fix the following/i);
    expect(result.details).toEqual([
      "LinkedIn URL must be a valid URL.",
      "Date of birth must be in the past.",
    ]);
    expect(JSON.stringify(result)).not.toContain("422");
  });

  it("doesn't repeat an identical message", () => {
    expect(
      describeProfileUpdateError(validation({ a: ["Same."], b: ["Same."] })).details
    ).toEqual(["Same."]);
  });

  it("falls back to the server's message when there are no field details", () => {
    const result = describeProfileUpdateError(validation(undefined));
    expect(result).toEqual({ summary: "Validation failed", details: [] });
  });

  it("passes on a plain explanation such as a faculty that doesn't belong to the university", () => {
    const result = describeProfileUpdateError(
      axiosError(404, {
        success: false,
        error: { code: "FACULTY_NOT_FOUND", message: "Faculty not found or not associated with the selected university" },
      })
    );
    expect(result.summary).toMatch(/Faculty not found/);
  });

  it("never shows server internals from a 500", () => {
    const result = describeProfileUpdateError(
      axiosError(500, { success: false, error: { code: "X", message: "SQLSTATE[23000] secret table" } })
    );
    expect(result.summary).not.toMatch(/SQLSTATE|secret/);
    expect(result.summary).toMatch(/try again/i);
  });

  it("says it's the connection when nothing came back", () => {
    expect(describeProfileUpdateError(axiosError(null)).summary).toMatch(/connection/i);
  });

  it("uses an ordinary error's message, and has a fallback", () => {
    expect(describeProfileUpdateError(new Error("Failed to update profile")).summary).toBe(
      "Failed to update profile"
    );
    expect(describeProfileUpdateError("weird").summary).toMatch(/failed to update/i);
  });
});
