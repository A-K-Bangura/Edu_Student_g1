import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import type { AxiosError } from "axios";
import type { CourseStudent } from "../types/course";
import type { CourseDetail } from "../types/course";
import type { PageMeta } from "../types";
import type { UserProfile } from "../types/profile";

vi.mock("../components/layout/PageShell", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../services/courses", () => ({
  getCourseStudents: vi.fn(),
  getCourseDetail: vi.fn(),
}));
vi.mock("../services/profile", () => ({ getStudentProfile: vi.fn() }));

import { getCourseStudents, getCourseDetail } from "../services/courses";
import { getStudentProfile } from "../services/profile";
import { CourseStudentsPage } from "./CourseStudentsPage";

const meta = (overrides: Partial<PageMeta> = {}): PageMeta => ({
  current_page: 1,
  last_page: 1,
  per_page: 20,
  total: 1,
  from: 1,
  to: 1,
  ...overrides,
});

const student = (overrides: Partial<CourseStudent> = {}): CourseStudent => ({
  id: "s-1",
  name: "Fatmata Conteh",
  firstname: "Fatmata",
  lastname: "Conteh",
  avatar_url: null,
  university: { id: 1, name: "Fourah Bay College" },
  enrolled_at: "2026-12-01T10:15:00+00:00",
  is_me: false,
  ...overrides,
});

const courseDetail = (overrides: Partial<CourseDetail> = {}): CourseDetail => ({
  id: 9,
  uuid: "course-uuid-9",
  title: "Course Design Basics",
  description: "",
  level: "100",
  ...overrides,
});

const axiosError = (status: number) =>
  ({
    isAxiosError: true,
    message: "failed",
    response: { status, data: {} },
  }) as unknown as AxiosError;

const renderPage = (courseId = "9") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/course/${courseId}/students`]}>
        <Routes>
          <Route path="/course/:courseId/students" element={<CourseStudentsPage />} />
          <Route path="/course/:courseId" element={<div>Course detail page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getCourseDetail).mockResolvedValue(courseDetail());
  vi.mocked(getCourseStudents).mockResolvedValue({ data: [student()], meta: meta() });
});

describe("CourseStudentsPage", () => {
  it("shows the heading and the course title", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "You are learning with" })
    ).toBeInTheDocument();
    expect(await screen.findByText("Course Design Basics")).toBeInTheDocument();
  });

  it("navigates back to the course on the back button", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Back to course" }));
    expect(await screen.findByText("Course detail page")).toBeInTheDocument();
  });

  it("lists every student, marks 'You', and shows university when present", async () => {
    vi.mocked(getCourseStudents).mockResolvedValue({
      data: [
        student({ is_me: true }),
        student({ id: "s-2", name: "James Bangura", university: null }),
      ],
      meta: meta({ total: 2 }),
    });
    renderPage();

    const row = (await screen.findByText("Fatmata Conteh")).closest("button") as HTMLElement;
    expect(within(row).getByText("You")).toBeInTheDocument();
    expect(within(row).getByText("Fourah Bay College")).toBeInTheDocument();

    const otherRow = screen.getByText("James Bangura").closest("button") as HTMLElement;
    expect(within(otherRow).queryByText("You")).not.toBeInTheDocument();
    expect(screen.getByText("2 students")).toBeInTheDocument();
  });

  it("loads more with meta.current_page + 1, accumulating the roster", async () => {
    vi.mocked(getCourseStudents).mockImplementation(async (_courseId, options) => {
      if (options?.page === 2) {
        return {
          data: [student({ id: "s-2", name: "James Bangura" })],
          meta: meta({ current_page: 2, last_page: 2, total: 2 }),
        };
      }
      return { data: [student()], meta: meta({ current_page: 1, last_page: 2, total: 2 }) };
    });
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("Fatmata Conteh");
    await user.click(screen.getByRole("button", { name: "Show more" }));

    await screen.findByText("James Bangura");
    expect(getCourseStudents).toHaveBeenLastCalledWith("9", { page: 2, per_page: 20 });
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });

  it("opens the tapped student's profile", async () => {
    vi.mocked(getStudentProfile).mockResolvedValue({
      id: "s-1",
      email: "",
      full_name: "Fatmata Conteh",
    } as UserProfile);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByText("Fatmata Conteh"));

    expect(screen.getByRole("dialog", { name: "Student profile" })).toBeInTheDocument();
    expect(getStudentProfile).toHaveBeenCalledWith("s-1");
  });

  it("shows a friendly empty state for zero", async () => {
    vi.mocked(getCourseStudents).mockResolvedValue({ data: [], meta: meta({ total: 0 }) });
    renderPage();

    expect(await screen.findByText("No one is taking this course yet")).toBeInTheDocument();
  });

  it("shows a retry option on failure", async () => {
    vi.mocked(getCourseStudents).mockRejectedValue(axiosError(500));
    renderPage();

    expect(await screen.findByText(/Couldn't load the students/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
