import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import type { UserProfile } from "../types/profile";

// The page's network calls and unrelated sections are replaced; the edit form
// and what it sends run for real.
vi.mock("../components/layout/PageShell", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../components/certificates/CertificatesProfileSection", () => ({
  CertificatesProfileSection: () => null,
}));
vi.mock("../components/referrals/AmbassadorProfileSection", () => ({
  AmbassadorProfileSection: () => null,
}));
vi.mock("../services/profile", () => ({
  getUserProfile: vi.fn(),
  updateProfile: vi.fn(),
}));
vi.mock("../services/gamification", () => ({
  getGamificationDashboard: vi.fn(),
  getAchievements: vi.fn(),
}));
vi.mock("../services/dashboard", () => ({ getDashboard: vi.fn() }));
vi.mock("../services/auth", () => ({ logout: vi.fn() }));
vi.mock("../services/onboarding", () => ({
  getUniversities: vi.fn(),
  getFaculties: vi.fn(),
  getDepartments: vi.fn(),
  getOrganizations: vi.fn(),
}));

import { Profile } from "./Profile";
import { getUserProfile, updateProfile } from "../services/profile";
import { getAchievements, getGamificationDashboard } from "../services/gamification";
import { getDashboard } from "../services/dashboard";
import {
  getDepartments,
  getFaculties,
  getOrganizations,
  getUniversities,
} from "../services/onboarding";

/** `GET /student/profile` for a student who has only done onboarding. */
const freshStudent = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "uuid-1",
    email: "amara@example.com",
    firstname: "Amara",
    lastname: "Kamara",
    full_name: "Amara Kamara",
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
    preferences: null,
    social_links: null,
    ...overrides,
  }) as unknown as UserProfile;

const renderPage = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <MemoryRouter initialEntries={["/profile?tab=settings"]}>
        <Profile />
      </MemoryRouter>
    </QueryClientProvider>
  );

const openForm = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Edit Profile" }));
  return screen.getByRole("button", { name: "Save Changes" }).closest("form") as HTMLFormElement;
};

const save = () => userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
const formIsOpen = () => screen.queryByRole("button", { name: "Save Changes" }) !== null;
const linkedinBox = () => screen.getByPlaceholderText("https://linkedin.com/in/username");
const sentBody = () => vi.mocked(updateProfile).mock.calls[0][0];

const validationError = (details: Record<string, string[]>) =>
  ({
    isAxiosError: true,
    message: "Request failed with status code 422",
    response: {
      status: 422,
      data: {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "Validation failed", details },
      },
    },
  }) as unknown as AxiosError;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(getOrganizations).mockResolvedValue([{ id: 8, name: "Sensi Hub" }] as never);
  vi.mocked(getUserProfile).mockResolvedValue(freshStudent());
  vi.mocked(updateProfile).mockResolvedValue({ student: {} });
  vi.mocked(getGamificationDashboard).mockResolvedValue({ xp_stats: {} } as never);
  vi.mocked(getAchievements).mockResolvedValue({ achievements: [] } as never);
  vi.mocked(getDashboard).mockResolvedValue({ student: {}, stats: {} } as never);
  vi.mocked(getUniversities).mockResolvedValue([{ id: 1, name: "Fourah Bay College" }] as never);
  vi.mocked(getFaculties).mockResolvedValue([{ id: 2, name: "Engineering" }] as never);
  vi.mocked(getDepartments).mockResolvedValue([{ id: 3, name: "Electrical" }] as never);
});

describe("Edit Profile — what gets sent", () => {
  // The reported bug: adding a link also sent phone "", date_of_birth "",
  // gender null, bio "" and student_id "", and the backend answered 422.
  it("sends only the new link when a fresh student adds one", async () => {
    renderPage();
    await openForm();

    await userEvent.type(linkedinBox(), "https://linkedin.com/in/amara");
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({
      social_links: { linkedin: "https://linkedin.com/in/amara" },
    });
    await waitFor(() => expect(formIsOpen()).toBe(false));
  });

  it("sends a Facebook, Instagram or TikTok link too — those inputs stay", async () => {
    renderPage();
    await openForm();

    for (const [site, url] of [
      ["facebook.com/username", "https://facebook.com/amara"],
      ["instagram.com/username", "https://instagram.com/amara"],
      ["tiktok.com/@username", "https://tiktok.com/@amara"],
    ]) {
      await userEvent.type(screen.getByPlaceholderText(`https://${site}`), url);
    }
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({
      social_links: {
        facebook: "https://facebook.com/amara",
        instagram: "https://instagram.com/amara",
        tiktok: "https://tiktok.com/@amara",
      },
    });
  });

  it("makes no request when nothing was changed, and just closes", async () => {
    renderPage();
    await openForm();

    await save();

    expect(updateProfile).not.toHaveBeenCalled();
    expect(formIsOpen()).toBe(false);
  });

  it("sends null for a field the student cleared", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(freshStudent({ bio: "Old bio" }));
    renderPage();
    await openForm();

    await userEvent.clear(screen.getByPlaceholderText("Tell us about yourself..."));
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({ bio: null });
  });
});

const levelBox = () => screen.getByLabelText("Academic Level") as HTMLSelectElement;
/** The form's live note about a level change (the page header has its own status). */
const levelNote = () =>
  within(levelBox().closest("form") as HTMLFormElement).getByRole("status");
const choose = async (label: string | RegExp, option: string) => {
  const select = screen.getByLabelText(label);
  await within(select).findByRole("option", { name: option });
  await userEvent.selectOptions(select, option);
};
const optionNames = (select: HTMLSelectElement) =>
  Array.from(select.options, (option) => option.textContent);

/** A student who belongs to an organization instead of a university. */
const organizationStudent = () =>
  freshStudent({
    level: "UnderGrad",
    university: null,
    faculty: null,
    department: null,
    organization: { id: 7, name: "CodeCamp" },
  });

describe("Edit Profile — academic level", () => {
  // It was a free number box ("Year of Study"); onboarding has a dropdown.
  it("is the same dropdown as onboarding, on the saved level, with no number box", async () => {
    renderPage();
    const form = await openForm();

    expect(optionNames(levelBox())).toEqual([
      "Select your level",
      "Undergraduate",
      "100 Level",
      "200 Level",
      "300 Level",
      "400 Level",
      "500 Level",
      "Graduate",
    ]);
    expect(levelBox()).toHaveValue("200");
    expect(form.querySelector('input[type="number"]')).toBeNull();
    expect(screen.queryByText("Year of Study")).not.toBeInTheDocument();
    // A saved level can't be swapped for "nothing".
    expect(within(levelBox()).getByRole("option", { name: "Select your level" })).toBeDisabled();
  });

  it("sends just the new level, and shows no warning between numbered levels", async () => {
    renderPage();
    await openForm();

    await userEvent.selectOptions(levelBox(), "300 Level");
    expect(levelNote()).toBeEmptyDOMElement();
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({ level: "300" });
  });

  it("moving to Graduate warns, swaps university for organization, and sends both choices", async () => {
    renderPage();
    await openForm();

    await userEvent.selectOptions(levelBox(), "Graduate");

    expect(levelNote()).toHaveTextContent(
      "Saving this level will remove your university, faculty and department."
    );
    expect(levelBox()).toHaveAccessibleDescription(/remove your university/);
    for (const gone of ["University", "Faculty", "Department"]) {
      expect(screen.queryByLabelText(gone)).not.toBeInTheDocument();
    }
    await choose("Organization (Optional)", "Sensi Hub");
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({ level: "graduate", organization_id: 8 });
  });

  it("lets the organization be skipped, as onboarding does", async () => {
    renderPage();
    await openForm();

    await userEvent.selectOptions(levelBox(), "Undergraduate");
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({ level: "UnderGrad" });
  });

  it("switching away and back changes nothing", async () => {
    renderPage();
    await openForm();

    await userEvent.selectOptions(levelBox(), "Graduate");
    await userEvent.selectOptions(levelBox(), "200 Level");

    expect(screen.getByLabelText("University")).toHaveValue("1");
    expect(levelNote()).toBeEmptyDOMElement();
    await save();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("shows an Undergraduate their level and organization, even one the lookup omits", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(organizationStudent());
    renderPage();
    await openForm();

    expect(levelBox()).toHaveValue("UnderGrad");
    expect(screen.queryByLabelText("University")).not.toBeInTheDocument();
    const organization = screen.getByLabelText("Organization (Optional)") as HTMLSelectElement;
    await within(organization).findByRole("option", { name: "Sensi Hub" });
    expect(organization).toHaveValue("7");
    // The backend can't remove an organization, so "none" isn't offered.
    expect(
      within(organization).getByRole("option", { name: "Select an organization (optional)" })
    ).toBeDisabled();
    expect(levelNote()).toBeEmptyDOMElement();
  });

  it("moving from Undergraduate to 100 Level asks for what onboarding asks for", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(organizationStudent());
    renderPage();
    const form = await openForm();

    await userEvent.selectOptions(levelBox(), "100 Level");

    expect(levelNote()).toHaveTextContent(
      "Choose your university, faculty and department, and enter your student ID. Saving will remove your organization, CodeCamp."
    );

    // Nothing filled in, then everything but a real student ID: neither saves.
    await save();
    expect(form.checkValidity()).toBe(false);
    await choose(/^University/, "Fourah Bay College");
    expect(screen.getByLabelText(/^Faculty/)).toBeRequired();
    await choose(/^Faculty/, "Engineering");
    expect(screen.getByLabelText(/^Department/)).toBeRequired();
    await choose(/^Department/, "Electrical");
    await userEvent.type(screen.getByLabelText(/^Student ID/), "   ");
    await save();
    expect(updateProfile).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/^Student ID/), "FBC/9");
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).toEqual({
      level: "100",
      university_id: 1,
      faculty_id: 2,
      department_id: 3,
      student_id: "FBC/9",
    });
  });

  it.each(["university", "faculty", "department"])(
    "won't move to a numbered level without the %s",
    async (stopBefore) => {
      vi.mocked(getUserProfile).mockResolvedValue(organizationStudent());
      renderPage();
      await openForm();
      await userEvent.selectOptions(levelBox(), "100 Level");
      await userEvent.type(screen.getByLabelText(/^Student ID/), "FBC/9");

      for (const [kind, label, option] of [
        ["university", /^University/, "Fourah Bay College"],
        ["faculty", /^Faculty/, "Engineering"],
        ["department", /^Department/, "Electrical"],
      ] as const) {
        if (kind === stopBefore) break;
        await choose(label, option);
      }
      await save();

      expect(updateProfile).not.toHaveBeenCalled();
      expect(formIsOpen()).toBe(true);
    }
  );

  // Spaces are caught by the pattern; an empty box needs `required` itself.
  it("won't move to a numbered level with an empty student ID", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(organizationStudent());
    renderPage();
    await openForm();
    await userEvent.selectOptions(levelBox(), "100 Level");
    await choose(/^University/, "Fourah Bay College");
    await choose(/^Faculty/, "Engineering");
    await choose(/^Department/, "Electrical");

    await save();

    expect(screen.getByLabelText(/^Student ID/)).toHaveValue("");
    expect(updateProfile).not.toHaveBeenCalled();
    expect(formIsOpen()).toBe(true);
  });

  it("doesn't force a numbered-level student with gaps to fill them for an unrelated edit", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(
      freshStudent({ university: null, faculty: null, department: null })
    );
    renderPage();
    await openForm();

    expect(screen.getByLabelText("University")).not.toBeRequired();
    await userEvent.type(linkedinBox(), "https://linkedin.com/in/amara");
    await save();

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
  });
});

describe("Edit Profile — the signed-in student other pages read", () => {
  const signedIn = {
    id: "uuid-1",
    email: "amara@example.com",
    level: "200",
    university: { id: 1, name: "Fourah Bay College" },
    organization: null,
  };
  const stored = () => JSON.parse(localStorage.getItem("user") as string);

  it("takes the saved level and affiliation, so Courses stops using the old ones", async () => {
    localStorage.setItem("user", JSON.stringify(signedIn));
    vi.mocked(updateProfile).mockResolvedValue({
      student: { level: "graduate", university: null, organization: { id: 8, name: "Sensi Hub" } },
    } as never);
    renderPage();
    await openForm();
    await userEvent.selectOptions(levelBox(), "Graduate");

    await save();

    await waitFor(() => expect(stored().level).toBe("graduate"));
    expect(stored()).toEqual({
      ...signedIn,
      level: "graduate",
      university: null,
      organization: { id: 8, name: "Sensi Hub" },
    });
  });

  it("is left alone when saving fails", async () => {
    localStorage.setItem("user", JSON.stringify(signedIn));
    vi.mocked(updateProfile).mockRejectedValue(validationError({ level: ["Nope."] }));
    renderPage();
    await openForm();
    await userEvent.selectOptions(levelBox(), "300 Level");

    await save();
    await screen.findByRole("alert");

    expect(stored()).toEqual(signedIn);
  });
});

describe("Edit Profile — date of birth", () => {
  it("shows a saved date (it appeared blank) and doesn't send it back unchanged", async () => {
    vi.mocked(getUserProfile).mockResolvedValue(
      freshStudent({ date_of_birth: "2003-05-01T00:00:00.000000Z" })
    );
    renderPage();
    const form = await openForm();

    expect(form.querySelector('input[type="date"]')).toHaveValue("2003-05-01");

    await userEvent.type(linkedinBox(), "https://linkedin.com/in/amara");
    await save();
    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1));
    expect(sentBody()).not.toHaveProperty("date_of_birth");
  });
});

describe("Edit Profile — names", () => {
  it.each([
    ["first name", "Amara", "emptied", ""],
    ["first name", "Amara", "only spaces", "   "],
    ["last name", "Kamara", "emptied", ""],
    ["last name", "Kamara", "only spaces", "   "],
  ])("won't submit a %s (%s) that is %s", async (_field, saved, _how, value) => {
    renderPage();
    await openForm();
    const box = screen.getByDisplayValue(saved) as HTMLInputElement;

    await userEvent.clear(box);
    if (value) await userEvent.type(box, value);
    await save();

    expect(box.checkValidity()).toBe(false);
    expect(updateProfile).not.toHaveBeenCalled();
    expect(formIsOpen()).toBe(true);
  });
});

describe("Edit Profile — when saving fails", () => {
  it("lists the server's reason for each field, not 'status code 422'", async () => {
    vi.mocked(updateProfile).mockRejectedValue(
      validationError({
        "social_links.linkedin": ["LinkedIn URL must be a valid URL."],
        bio: ["The bio field must be a string."],
      })
    );
    renderPage();
    await openForm();
    await userEvent.type(linkedinBox(), "https://linkedin.com/in/amara");

    await save();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "LinkedIn URL must be a valid URL.",
      "The bio field must be a string.",
    ]);
    expect(alert).not.toHaveTextContent(/status code|422/);
    // The form stays open with what they typed.
    expect(linkedinBox()).toHaveValue("https://linkedin.com/in/amara");
  });

  it("doesn't greet the student with the old error when the form is reopened", async () => {
    vi.mocked(updateProfile).mockRejectedValue(validationError({ bio: ["Nope."] }));
    renderPage();
    await openForm();
    await userEvent.type(linkedinBox(), "https://linkedin.com/in/amara");
    await save();
    await screen.findByRole("alert");

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await openForm();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(linkedinBox()).toHaveValue("");
  });
});
