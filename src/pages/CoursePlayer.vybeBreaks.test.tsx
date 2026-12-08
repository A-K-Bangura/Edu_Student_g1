import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LessonDetail } from "../types/lesson";
import type { CourseDetail, CourseProgress } from "../types/course";
import type { UserProfile } from "../types/profile";

// Vybe Breaks integration: verifies the scheduled interstitial sits on top of
// the existing mini-lesson navigation without ever duplicating or bypassing
// it (see docs/designs/UNIVYBE_VYBE_BREAKS_V1_FRONTEND_IMPLEMENTATION_GUIDE.md).
// A separate fixture from CoursePlayer.test.tsx: this one needs 3 mini-lessons
// (the minimum eligible for a break) instead of 2.

vi.mock("../services/lessons", async () => {
  const actual = await vi.importActual<typeof import("../services/lessons")>(
    "../services/lessons"
  );
  return {
    ...actual,
    getLessonDetail: vi.fn(),
  };
});
vi.mock("../services/courses", () => ({
  getCourseDetail: vi.fn(),
  getCourseProgress: vi.fn(),
  getCourseStudents: vi.fn(),
  updateCourseProgress: vi.fn(),
}));
vi.mock("../services/profile", () => ({
  getUserProfile: vi.fn(),
}));

import { getLessonDetail } from "../services/lessons";
import {
  getCourseDetail,
  getCourseProgress,
  getCourseStudents,
  updateCourseProgress,
} from "../services/courses";
import { getUserProfile } from "../services/profile";
import { CoursePlayer } from "./CoursePlayer";

const lessonDetail: LessonDetail = {
  id: 701,
  title: "Vybe Breaks Lesson",
  order_index: 1,
  module_id: 20,
  mini_lessons: [1, 2, 3].map((n) => ({
    id: n,
    lesson_id: 701,
    order_index: n - 1,
    blocks: [
      {
        id: n,
        mini_lesson_id: n,
        content_type: "text",
        text_type: "plain",
        content: `Mini lesson ${n} content.`,
        order_index: 0,
      },
    ],
  })),
  quizzes: [],
};

const courseDetail: CourseDetail = {
  id: 9,
  uuid: "course-uuid-9",
  title: "Vybe Breaks Course",
  description: "A course for testing Vybe Breaks.",
  level: "100",
  modules: [
    {
      id: 20,
      title: "Module 1",
      order_index: 1,
      lessons: [
        {
          id: 701,
          title: "Vybe Breaks Lesson",
          description: "",
          order_index: 1,
        },
      ],
    },
  ],
};

const courseProgress: CourseProgress = {
  id: 1,
  lessons_completed: 0,
  quizzes_completed: 0,
  is_completed: false,
};

const userProfile: UserProfile = {
  id: 1,
  email: "student@example.com",
  full_name: "Test Student",
};

const renderPlayer = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/course/9/module/20/lesson/701"]}>
        <Routes>
          <Route
            path="/course/:courseId/module/:moduleId/lesson/:lessonId"
            element={<CoursePlayer />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

/** Queues fixed Math.random() results so chooseBreak's roll is deterministic. */
const mockRandomSequence = (values: number[]) => {
  let i = 0;
  vi.spyOn(Math, "random").mockImplementation(
    () => values[Math.min(i++, values.length - 1)]
  );
};

beforeEach(() => {
  vi.mocked(getLessonDetail).mockResolvedValue(lessonDetail);
  vi.mocked(getCourseDetail).mockResolvedValue(courseDetail);
  vi.mocked(getCourseProgress).mockResolvedValue(courseProgress);
  vi.mocked(getCourseStudents).mockResolvedValue({
    data: [],
    meta: { current_page: 1, last_page: 1, per_page: 5, total: 0, from: null, to: null },
  });
  vi.mocked(getUserProfile).mockResolvedValue(userProfile);
  vi.mocked(updateCourseProgress).mockResolvedValue({
    progress: courseProgress,
    course_completed: false,
  });
  // getOnboardingAccountId (reused to scope Vybe Breaks storage) reads this
  // directly from localStorage — independent of the getUserProfile mock.
  localStorage.setItem(
    "user",
    JSON.stringify({ id: 1, firstname: "Test", lastname: "Student", level: "100" })
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("CoursePlayer — Vybe Breaks", () => {
  it("shows the scheduled break before its destination mini-lesson and performs the original navigation exactly once on Skip", async () => {
    // Roll sequence: eligibility hits (0 < 0.35); destination picks index 1
    // of the eligible [1, 2] — screen index 2, "between mini-lessons 2 and
    // 3"; game roll picks the first game.
    mockRandomSequence([0, 0.99, 0]);
    renderPlayer();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Vybe Breaks Lesson" });

    // 1 -> 2 is not the scheduled transition: advances straight through.
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("Mini lesson 2 content.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // 2 -> 3 is the scheduled transition: intercepted by the break instead
    // of landing on mini-lesson 3 right away.
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByRole("dialog", { name: /vybe break/i });
    expect(screen.queryByText("Mini lesson 3 content.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Skip & Continue" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    await screen.findByText("Mini lesson 3 content.");

    // The screen-position progress bar reflects only the 3 real mini-lesson
    // screens — the break was never counted as an extra screen.
    const bar = screen.getByRole("progressbar", { name: /lesson progress/i });
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveAttribute("aria-valuemax", "3");
  });

  it("never replays the break once shown, even after navigating back and forward again", async () => {
    mockRandomSequence([0, 0.99, 0]);
    renderPlayer();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Vybe Breaks Lesson" });
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByRole("dialog", { name: /vybe break/i });
    await user.click(screen.getByRole("button", { name: "Skip & Continue" }));
    await screen.findByText("Mini lesson 3 content.");

    await user.click(screen.getByRole("button", { name: "Previous screen" }));
    await screen.findByText("Mini lesson 2 content.");
    await user.click(screen.getByRole("button", { name: "Next screen" }));

    await screen.findByText("Mini lesson 3 content.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never schedules or shows a break once the student has turned Vybe Breaks off", async () => {
    mockRandomSequence([0, 0.99, 0]); // would otherwise schedule on the very first roll
    localStorage.setItem(
      "univybe:vybe-breaks:v1:1",
      JSON.stringify({ version: 1, enabled: false, games: {} })
    );
    renderPlayer();
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Vybe Breaks Lesson" });
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));

    await screen.findByText("Mini lesson 3 content.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
