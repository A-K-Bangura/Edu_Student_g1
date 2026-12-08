import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { AxiosError } from "axios";
import type { CourseStudent } from "../../types/course";
import type { PageMeta } from "../../types";

vi.mock("../../services/auth", () => ({ isAuthenticated: vi.fn() }));
vi.mock("../../services/courses", () => ({ getCourseStudents: vi.fn() }));

import { isAuthenticated } from "../../services/auth";
import { getCourseStudents } from "../../services/courses";
import { CourseStudentsSection } from "./CourseStudentsSection";

const meta = (overrides: Partial<PageMeta> = {}): PageMeta => ({
  current_page: 1,
  last_page: 1,
  per_page: 6,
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

const axiosError = (status: number) =>
  ({
    isAxiosError: true,
    message: "failed",
    response: { status, data: {} },
  }) as unknown as AxiosError;

const renderSection = (isEnrolled = false, courseId: string | number = "course-1") => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/course/course-1"]}>
        <Routes>
          <Route
            path="/course/:id"
            element={<CourseStudentsSection courseId={courseId} isEnrolled={isEnrolled} />}
          />
          <Route
            path="/course/:id/students"
            element={<div>You are learning with page</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isAuthenticated).mockReturnValue(true);
  vi.mocked(getCourseStudents).mockResolvedValue({ data: [student()], meta: meta() });
});

describe("CourseStudentsSection — guests", () => {
  it("doesn't call the API for a guest (it would 401), and offers a sign-in link", () => {
    vi.mocked(isAuthenticated).mockReturnValue(false);
    renderSection();

    expect(getCourseStudents).not.toHaveBeenCalled();
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("href")).toContain("/auth/login");
  });
});

describe("CourseStudentsSection — heading", () => {
  it("heads the teaser 'Currently Enrolled' when enrolled", async () => {
    renderSection(true);

    expect(await screen.findByRole("heading", { name: "Currently Enrolled" })).toBeInTheDocument();
  });

  it("heads the teaser 'Students taking this course' otherwise", async () => {
    renderSection(false);

    expect(
      await screen.findByRole("heading", { name: "Students taking this course" })
    ).toBeInTheDocument();
  });
});

describe("CourseStudentsSection — the teaser", () => {
  it("shows a handful of circles and the total, and navigates to the full roster page when tapped", async () => {
    vi.mocked(getCourseStudents).mockResolvedValue({
      data: [student(), student({ id: "s-2", name: "James Bangura" })],
      meta: meta({ total: 45 }),
    });
    const user = userEvent.setup();
    renderSection(true, "course-1");

    expect(await screen.findByText("45 students")).toBeInTheDocument();
    expect(getCourseStudents).toHaveBeenCalledWith("course-1", { page: 1, per_page: 6 });

    await user.click(screen.getByRole("button", { name: /45 students/ }));
    expect(await screen.findByText("You are learning with page")).toBeInTheDocument();
  });

  it("shows a friendly empty state for zero, with nothing to tap", async () => {
    vi.mocked(getCourseStudents).mockResolvedValue({ data: [], meta: meta({ total: 0 }) });
    renderSection();

    expect(await screen.findByText("No one is taking this course yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /student/ })).not.toBeInTheDocument();
  });
});

describe("CourseStudentsSection — errors", () => {
  it("hides the section entirely on a 404 (course not published from this view)", async () => {
    vi.mocked(getCourseStudents).mockRejectedValue(axiosError(404));
    const { container } = renderSection();

    await waitFor(() => expect(container.querySelector("h2")).toBeNull());
  });

  it("shows a retry option on another kind of failure", async () => {
    vi.mocked(getCourseStudents).mockRejectedValue(axiosError(500));
    renderSection();

    expect(await screen.findByText(/Couldn't load the students/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
