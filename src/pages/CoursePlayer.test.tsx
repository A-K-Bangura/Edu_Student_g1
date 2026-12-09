import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LessonDetail } from "../types/lesson";
import type { CourseDetail, CourseProgress } from "../types/course";
import type { UserProfile } from "../types/profile";
import { AccessExpiredError } from "../utils/accessExpiredError";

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
// jsdom has no Web Audio; spy on the cue instead (see effectsSound.test.ts).
const stopCelebrationSound = vi.fn();
vi.mock("../utils/effectsSound", () => ({
  prepareEffectSound: vi.fn(),
  playEffectSound: vi.fn(() => stopCelebrationSound),
}));

import { getLessonDetail } from "../services/lessons";
import {
  getCourseDetail,
  getCourseProgress,
  getCourseStudents,
  updateCourseProgress,
} from "../services/courses";
import { getUserProfile } from "../services/profile";
import {
  playEffectSound,
  prepareEffectSound,
} from "../utils/effectsSound";
import { useUIStore } from "../store/uiStore";
import { CoursePlayer } from "./CoursePlayer";

/** How many times a cue has been started (the mock stands in for Web Audio). */
const played = (cue: "correct-answer" | "lesson-complete") =>
  vi.mocked(playEffectSound).mock.calls.filter(([name]) => name === cue).length;

const lessonDetail: LessonDetail = {
  id: 501,
  title: "Fractions Basics",
  order_index: 1,
  module_id: 10,
  mini_lessons: [
    {
      id: 1,
      lesson_id: 501,
      order_index: 0,
      blocks: [
        {
          id: 1,
          mini_lesson_id: 1,
          content_type: "text",
          text_type: "plain",
          content: "A fraction represents part of a whole.",
          order_index: 0,
        },
      ],
    },
    {
      id: 2,
      lesson_id: 501,
      order_index: 1,
      blocks: [
        {
          id: 2,
          mini_lesson_id: 2,
          content_type: "text",
          text_type: "simply_put",
          content: "Fractions are just divided pieces.",
          order_index: 0,
        },
        {
          id: 3,
          mini_lesson_id: 2,
          content_type: "text",
          text_type: "important",
          content: "The denominator can never be zero.",
          order_index: 1,
        },
        {
          id: 4,
          mini_lesson_id: 2,
          content_type: "text",
          text_type: "remember",
          content: "Simplify fractions whenever possible.",
          order_index: 2,
        },
      ],
    },
  ],
  quizzes: [
    {
      id: 900,
      quiz_type: "multiple_choice",
      question: "What is 1/2 + 1/2?",
      order_index: 0,
      options: ["1", "2", "1/2"],
      // The real backend's correct_answer is the option TEXT, not an index
      // (docs/STUDENT_API_PAYLOADS.md §25/26) — see QuizRenderer.tsx.
      correct_answer: ["1"],
    },
  ],
};

const courseDetail: CourseDetail = {
  id: 7,
  uuid: "course-uuid-7",
  title: "Intro to Maths",
  description: "Basics of maths.",
  level: "100",
  modules: [
    {
      id: 10,
      title: "Module 1",
      order_index: 1,
      lessons: [
        {
          id: 501,
          title: "Fractions Basics",
          description: "",
          order_index: 1,
          quizzes: [{ id: 900, order_index: 0 }],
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
      <MemoryRouter
        initialEntries={["/course/7/module/10/lesson/501"]}
      >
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
});

describe("CoursePlayer — screen-position progress", () => {
  it("shows an accessible progress bar instead of a numeric counter, and it tracks navigation", async () => {
    renderPlayer();

    await screen.findByRole("heading", { name: "Fractions Basics" });

    // No numeric "x / y" counter anywhere in the header or toolbar.
    expect(screen.queryByText(/\d+\s*\/\s*\d+/)).not.toBeInTheDocument();

    const bar = screen.getByRole("progressbar", { name: /lesson progress/i });
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "3");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));

    await waitFor(() =>
      expect(bar).toHaveAttribute("aria-valuenow", "2")
    );

    await user.click(screen.getByRole("button", { name: "Previous screen" }));
    await waitFor(() =>
      expect(bar).toHaveAttribute("aria-valuenow", "1")
    );
  });

  it("hides the main bottom/top navigation while a lesson is open", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    expect(screen.queryAllByRole("navigation")).toHaveLength(0);
  });

  it("disables Previous on the first screen and shows a distinguishable, initially-disabled Complete action on the last screen", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    expect(screen.getByRole("button", { name: "Previous screen" })).toBeDisabled();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));

    // Now on the quiz (last) screen.
    await screen.findByText("What is 1/2 + 1/2?");
    const completeButton = await screen.findByRole("button", {
      name: "Complete Lesson",
    });
    expect(completeButton).toBeDisabled();
  });
});

describe("CoursePlayer — scroll position between screens", () => {
  // The lesson body is one persistent scroll container that every screen is
  // rendered into, so its scroll offset used to carry over to the next screen.
  const scrollAreaOf = (text: string) =>
    screen.getByText(text).closest(".overflow-y-auto") as HTMLElement;

  it("starts each new screen at the top, going forward, back, and into the quiz", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const area = scrollAreaOf("A fraction represents part of a whole.");
    const user = userEvent.setup();

    area.scrollTop = 480; // the student has read down the first screen
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("Fractions are just divided pieces.");
    // Same element as before — that persistence is what carried the offset over.
    expect(scrollAreaOf("Fractions are just divided pieces.")).toBe(area);
    expect(area.scrollTop).toBe(0);

    area.scrollTop = 300;
    await user.click(screen.getByRole("button", { name: "Previous screen" }));
    await screen.findByText("A fraction represents part of a whole.");
    expect(area.scrollTop).toBe(0);

    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("Fractions are just divided pieces.");
    area.scrollTop = 250;
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    expect(area.scrollTop).toBe(0);
  });

  it("doesn't touch the scroll position while the student stays on a screen", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const area = scrollAreaOf("A fraction represents part of a whole.");
    area.scrollTop = 120;

    // Re-renders that aren't a screen change (opening/closing the notes panel).
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Toggle notes" }));
    await user.click(screen.getByRole("button", { name: "Toggle notes" }));

    expect(area.scrollTop).toBe(120);
  });
});

describe("CoursePlayer — swiping between screens", () => {
  const scrollAreaOf = (text: string) =>
    screen.getByText(text).closest(".overflow-y-auto") as HTMLElement;

  const touch = (
    el: Element,
    type: "pointerdown" | "pointermove" | "pointerup",
    x: number,
    y = 200
  ) =>
    fireEvent(
      el,
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
      })
    );

  // A decisive horizontal drag (450px of a 1024px-wide jsdom window).
  const swipeLeft = (el: Element) => {
    touch(el, "pointerdown", 700);
    touch(el, "pointermove", 500);
    touch(el, "pointermove", 250);
    touch(el, "pointerup", 250);
  };
  const swipeRight = (el: Element) => {
    touch(el, "pointerdown", 250);
    touch(el, "pointermove", 450);
    touch(el, "pointermove", 700);
    touch(el, "pointerup", 700);
  };

  // Lets the 220ms settle animation finish, for asserting that nothing moved.
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

  const progressBar = () =>
    screen.getByRole("progressbar", { name: /lesson progress/i });

  const secondQuiz = {
    id: 901,
    quiz_type: "multiple_choice" as const,
    question: "What is 1/4 + 1/4?",
    order_index: 1,
    options: ["1/2", "1", "2"],
    correct_answer: ["1/2"],
  };

  it("swipes left to the next screen and right to go back", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const area = scrollAreaOf("A fraction represents part of a whole.");

    swipeLeft(area);
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "2"));
    expect(screen.getByText("Fractions are just divided pieces.")).toBeInTheDocument();

    swipeRight(area);
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "1"));
    expect(screen.getByText("A fraction represents part of a whole.")).toBeInTheDocument();
  });

  it("opens the screen it swipes to at the top, not where the last one was scrolled", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const area = scrollAreaOf("A fraction represents part of a whole.");

    area.scrollTop = 400;
    swipeLeft(area);
    await screen.findByText("Fractions are just divided pieces.");
    expect(area.scrollTop).toBe(0);
  });

  it("does nothing when swiping back on the first screen", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    swipeRight(scrollAreaOf("A fraction represents part of a whole."));
    await settle();
    expect(progressBar()).toHaveAttribute("aria-valuenow", "1");
  });

  it("can't be swiped past an unanswered quiz, but can be swiped back, and moves on once it's answered", async () => {
    vi.mocked(getLessonDetail).mockResolvedValue({
      ...lessonDetail,
      quizzes: [...(lessonDetail.quizzes ?? []), secondQuiz],
    });
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    const area = scrollAreaOf("What is 1/2 + 1/2?");
    expect(progressBar()).toHaveAttribute("aria-valuenow", "3");

    swipeLeft(area); // quiz 1 is unanswered: same lock as the disabled Next button
    await settle();
    expect(progressBar()).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByText("What is 1/2 + 1/2?")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Next screen" })).not.toBeDisabled()
    );

    swipeLeft(area);
    await screen.findByText("What is 1/4 + 1/4?");
    expect(progressBar()).toHaveAttribute("aria-valuenow", "4");

    // ...and going back is never locked.
    swipeRight(area);
    await screen.findByText("What is 1/2 + 1/2?");
  });

  it("can always swipe back from a quiz that hasn't been answered", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");

    swipeRight(scrollAreaOf("What is 1/2 + 1/2?"));
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "2"));
  });

  it("never completes the lesson by swiping left on the last screen", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Complete Lesson" })).not.toBeDisabled()
    );

    swipeLeft(scrollAreaOf("What is 1/2 + 1/2?"));
    await settle();

    expect(updateCourseProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lesson_id: expect.anything() })
    );
    expect(screen.queryByText("Lesson Complete!")).not.toBeInTheDocument();
    expect(screen.getByText("What is 1/2 + 1/2?")).toBeInTheDocument();
  });

  it("doesn't page the lesson from behind the open outline drawer", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const area = scrollAreaOf("A fraction represents part of a whole.");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open course outline" }));
    swipeLeft(area);
    await settle();
    expect(progressBar()).toHaveAttribute("aria-valuenow", "1");

    // Both the header toggle and the drawer's own X close it.
    await user.click(screen.getAllByRole("button", { name: "Close course outline" })[0]);
    swipeLeft(area);
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "2"));
  });

  it("keeps pinch-zoom available on the lesson body", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const { touchAction } = scrollAreaOf("A fraction represents part of a whole.").style;
    expect(touchAction).toContain("pan-y");
    expect(touchAction).toContain("pinch-zoom");
  });

  it("keeps the Next and Previous buttons working", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "2"));
    await user.click(screen.getByRole("button", { name: "Previous screen" }));
    await waitFor(() => expect(progressBar()).toHaveAttribute("aria-valuenow", "1"));
  });
});

describe("CoursePlayer — quiz gating", () => {
  it("blocks Complete until the quiz is answered correctly, and never auto-submits lesson completion just by reaching the last screen", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");

    // Reaching the final screen must not itself call lesson completion.
    expect(updateCourseProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lesson_id: expect.anything() })
    );

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Complete Lesson" })
      ).not.toBeDisabled()
    );

    expect(updateCourseProgress).toHaveBeenCalledWith(
      "7",
      expect.objectContaining({ quiz_id: 900, completed: true })
    );
    // Still not auto-completed — only an explicit click submits lesson completion.
    expect(updateCourseProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lesson_id: expect.anything() })
    );
  });
});

describe("CoursePlayer — already-completed lesson", () => {
  it("skips re-submitting lesson completion to the backend and shows an 'already completed' modal instead", async () => {
    // This lesson is the only one in the course, so lessons_completed: 1
    // means the server already has it marked done.
    vi.mocked(getCourseProgress).mockResolvedValue({
      ...courseProgress,
      lessons_completed: 1,
    });

    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");

    // Quiz gating is unchanged — still has to be answered to unlock Complete.
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));

    const completeButton = await waitFor(() => {
      const button = screen.getByRole("button", { name: "Complete Lesson" });
      expect(button).not.toBeDisabled();
      return button;
    });

    await user.click(completeButton);

    expect(
      await screen.findByText("Lesson Already Completed")
    ).toBeInTheDocument();

    // Quiz-progress sync is unaffected (still a real network call)...
    expect(updateCourseProgress).toHaveBeenCalledWith(
      "7",
      expect.objectContaining({ quiz_id: 900, completed: true })
    );
    // ...but lesson completion must never be re-submitted for an
    // already-completed lesson.
    expect(updateCourseProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lesson_id: expect.anything() })
    );
  });
});

describe("CoursePlayer — already-completed quiz", () => {
  it("skips re-submitting quiz progress for an already-completed quiz, still unlocks Complete, and leaves lesson completion (a separate, not-yet-completed thing in this fixture) unaffected", async () => {
    // quizzes_completed: 1 means the server already has this course's one
    // quiz marked done; lessons_completed stays 0 so the lesson-completion
    // skip path (tested separately above) does NOT also kick in here.
    vi.mocked(getCourseProgress).mockResolvedValue({
      ...courseProgress,
      quizzes_completed: 1,
    });

    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));

    expect(
      await screen.findByText(
        "This quiz is already completed — your earlier result still counts."
      )
    ).toBeInTheDocument();

    // Complete still unlocks from the already-completed state, without a
    // network round trip.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Complete Lesson" })
      ).not.toBeDisabled()
    );

    expect(updateCourseProgress).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ quiz_id: 900 })
    );

    // Lesson completion itself is a separate, independent skip path — since
    // this fixture's lesson is NOT already completed, clicking Complete must
    // still submit it normally.
    await user.click(screen.getByRole("button", { name: "Complete Lesson" }));
    await waitFor(() =>
      expect(updateCourseProgress).toHaveBeenCalledWith(
        "7",
        expect.objectContaining({ lesson_id: 501, completed: true })
      )
    );
  });
});

describe("CoursePlayer — access expired (Round 16)", () => {
  it("shows a renewal screen instead of the lesson when the content fetch answers ACCESS_EXPIRED", async () => {
    vi.mocked(getLessonDetail).mockRejectedValue(
      new AccessExpiredError(
        "Your access to this course ended when your university's academic period closed."
      )
    );

    renderPlayer();

    expect(await screen.findByText("Access ended")).toBeInTheDocument();
    expect(
      screen.getByText(/academic period closed/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Renew access" })
    ).toBeInTheDocument();
    // Never the (wrong) "Lesson Locked" sequential-access message.
    expect(screen.queryByText("Lesson Locked")).not.toBeInTheDocument();
  });

  it("shows the same renewal screen when completing a lesson answers ACCESS_EXPIRED", async () => {
    // Quiz already completed server-side, so Complete unlocks without a
    // quiz-progress call — the one updateCourseProgress call this makes is
    // the lesson-completion POST, which we fail with ACCESS_EXPIRED.
    vi.mocked(getCourseProgress).mockResolvedValue({
      ...courseProgress,
      quizzes_completed: 1,
    });
    vi.mocked(updateCourseProgress).mockRejectedValue(
      new AccessExpiredError("Access ended mid-lesson.")
    );

    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Complete Lesson" })
      ).not.toBeDisabled()
    );

    await user.click(screen.getByRole("button", { name: "Complete Lesson" }));

    expect(await screen.findByText("Access ended")).toBeInTheDocument();
    expect(screen.getByText("Access ended mid-lesson.")).toBeInTheDocument();
  });
});

describe("CoursePlayer — text block rendering", () => {
  it("renders highlighted variant labels for simply put / important / remember blocks", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));

    expect(await screen.findByText("Simply Put")).toBeInTheDocument();
    expect(screen.getByText("Important")).toBeInTheDocument();
    expect(screen.getByText("Remember")).toBeInTheDocument();
  });
});

describe("CoursePlayer — lesson completion celebration", () => {
  // The module has a second lesson, so finishing lesson 501 is an ordinary
  // lesson (not the end of the course).
  const twoLessonCourse: CourseDetail = {
    ...courseDetail,
    modules: [
      {
        id: 10,
        title: "Module 1",
        order_index: 1,
        lessons: [
          {
            id: 501,
            title: "Fractions Basics",
            description: "",
            order_index: 1,
            quizzes: [{ id: 900, order_index: 0 }],
          },
          { id: 502, title: "Decimals", description: "", order_index: 2, quizzes: [] },
        ],
      },
    ],
  };

  const respondToCompletion = (
    onLesson: Partial<CourseProgress>,
    extra: { course_completed?: boolean } = {}
  ) =>
    vi.mocked(updateCourseProgress).mockImplementation(async (_courseId, data) =>
      data.lesson_id !== undefined
        ? {
            progress: { ...courseProgress, ...onLesson },
            course_completed: extra.course_completed ?? false,
          }
        : { progress: courseProgress, course_completed: false }
    );

  const finishLesson = async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    const complete = await waitFor(() => {
      const button = screen.getByRole("button", { name: "Complete Lesson" });
      expect(button).not.toBeDisabled();
      return button;
    });
    await user.click(complete);
    return user;
  };

  it("shows Vybe's message, the live XP / progress / streak and a Continue button, then leaves on Continue", async () => {
    vi.mocked(getCourseDetail).mockResolvedValue(twoLessonCourse);
    respondToCompletion({ xp_earned: 75, progress_percentage: 74, streak_count: 3 });

    const user = await finishLesson();

    const dialog = await screen.findByRole("dialog", { name: "Lesson Complete!" });
    expect(dialog).toHaveAccessibleDescription(/\S/);
    expect(screen.getByText("XP earned").nextSibling).toHaveTextContent("+75");
    expect(screen.getByText("Course progress").nextSibling).toHaveTextContent("74%");
    expect(screen.getByText("Current streak").nextSibling).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: "Continue Learning" })).toBeEnabled();
    expect(screen.queryByText("Course Completed!")).not.toBeInTheDocument();

    // Continue works while the entrance is still going, and closes the modal.
    expect(screen.getByTestId("vybe-reveal")).toHaveAttribute("data-state", "hidden");
    await user.click(screen.getByRole("button", { name: "Continue Learning" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Lesson Complete!" })).not.toBeInTheDocument()
    );
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("shows a zero streak as 0 (not blank) when the server has none", async () => {
    vi.mocked(getCourseDetail).mockResolvedValue(twoLessonCourse);
    respondToCompletion({ xp_earned: 10, progress_percentage: 50, streak_count: 0 });

    await finishLesson();

    await screen.findByRole("dialog", { name: "Lesson Complete!" });
    expect(screen.getByText("Current streak").nextSibling).toHaveTextContent(/^0$/);
  });

  it("keeps the same pose and message while the profile and course progress refresh behind it", async () => {
    vi.mocked(getCourseDetail).mockResolvedValue(twoLessonCourse);
    respondToCompletion({ xp_earned: 20, progress_percentage: 40, streak_count: 1 });
    // 6/15 → "Good job, {{student_name}}! You sabi book!" for the default style.
    vi.spyOn(Math, "random").mockReturnValue(0.4);

    // Every progress read after the page load (the quiz and lesson completions
    // invalidate it) comes back different, so the player re-renders under the modal.
    vi.mocked(getCourseProgress)
      .mockResolvedValueOnce(courseProgress)
      .mockResolvedValue({ ...courseProgress, xp_earned: 999, streak_count: 9 });

    // The profile arrives only after the modal is already open.
    let releaseProfile: (profile: UserProfile) => void = () => {};
    vi.mocked(getUserProfile).mockReturnValue(
      new Promise<UserProfile>((resolve) => {
        releaseProfile = resolve;
      })
    );

    await finishLesson();
    const dialog = await screen.findByRole("dialog", { name: "Lesson Complete!" });
    const img = dialog.querySelector("img");
    const srcBefore = img?.getAttribute("src");
    expect(srcBefore).toBeTruthy();
    expect(screen.getByText("Good job, friend! You sabi book!")).toBeInTheDocument();

    await act(async () => {
      releaseProfile({ ...userProfile, full_name: "Aminata Kamara" });
    });

    // Same message, the name now filled in; same pose; modal still the same one.
    expect(await screen.findByText("Good job, Aminata Kamara! You sabi book!")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Lesson Complete!" })).toBe(dialog);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(srcBefore);

    // Completing the lesson invalidated the progress query, so it refetched around the time the modal opened.
    await waitFor(() => expect(vi.mocked(getCourseProgress).mock.calls.length).toBeGreaterThanOrEqual(2));
    await act(async () => {});
    expect(screen.getByRole("dialog", { name: "Lesson Complete!" })).toBe(dialog);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(srcBefore);
    expect(screen.getByText("Good job, Aminata Kamara! You sabi book!")).toBeInTheDocument();
    // The numbers are the lesson's own result, not whatever the refetch brought back.
    expect(screen.getByText("XP earned").nextSibling).toHaveTextContent("+20");
    expect(screen.getByText("Current streak").nextSibling).toHaveTextContent(/^1$/);
  });

  it("celebrates the end of the course with Course Completed!, Finish and the congratulation in the bubble", async () => {
    // The default fixture is a one-lesson course, so this is its last lesson.
    respondToCompletion({ xp_earned: 120, progress_percentage: 100, streak_count: 5 }, { course_completed: true });

    await finishLesson();

    const dialog = await screen.findByRole("dialog", { name: "Course Completed!" });
    expect(dialog).toHaveAccessibleDescription(
      "Outstanding work! You've completed every lesson in this course."
    );
    expect(screen.getByRole("button", { name: "Finish" })).toBeInTheDocument();
    expect(screen.getByText("Course progress").nextSibling).toHaveTextContent("100%");
    expect(screen.queryByRole("button", { name: "Continue Learning" })).not.toBeInTheDocument();
  });
});

describe("CoursePlayer — correct-answer celebration", () => {
  const celebration = () => screen.queryByRole("dialog", { name: /^Correct!/ });

  const goToQuiz = async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    return user;
  };

  const lessonCompletionCalls = () =>
    vi
      .mocked(updateCourseProgress)
      .mock.calls.filter(([, data]) => data.lesson_id !== undefined);

  beforeEach(() => {
    useUIStore.setState({ effectsSoundEnabled: true });
    vi.mocked(playEffectSound).mockClear();
    vi.mocked(prepareEffectSound).mockClear();
    stopCelebrationSound.mockClear();
  });

  it("celebrates a correct answer with the fanfare, then hands back to the written feedback and the existing Complete", async () => {
    const user = await goToQuiz();
    // Sound is loaded while the student reads the question.
    expect(prepareEffectSound).toHaveBeenCalledWith("correct-answer");

    await user.click(screen.getByRole("radio", { name: "1" }));
    const submit = screen.getByRole("button", { name: /submit quiz/i });
    await user.click(submit);

    expect(celebration()).toBeInTheDocument();
    expect(played("correct-answer")).toBe(1);
    // The written result is on the page underneath, independent of the
    // animation and the sound.
    expect(screen.getByText("Great job! That's correct.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(celebration()).not.toBeInTheDocument();
    expect(stopCelebrationSound).toHaveBeenCalledTimes(1);
    expect(submit).toHaveFocus();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Complete Lesson" })).not.toBeDisabled()
    );
    // The progress refetch re-rendered the page; nothing replayed, and the
    // lesson still only completes on the student's own tap.
    expect(played("correct-answer")).toBe(1);
    expect(lessonCompletionCalls()).toHaveLength(0);
  });

  it("ends by itself after about 1.2 s and gives focus back", async () => {
    const user = await goToQuiz();
    await user.click(screen.getByRole("radio", { name: "1" }));
    const submit = screen.getByRole("button", { name: /submit quiz/i });
    await user.click(submit);
    expect(celebration()).toBeInTheDocument();

    await waitFor(() => expect(celebration()).not.toBeInTheDocument(), {
      timeout: 3000,
    });
    expect(submit).toHaveFocus();
  });

  it("doesn't celebrate a wrong answer, but does when the student gets it right on a retry", async () => {
    vi.mocked(getLessonDetail).mockResolvedValue({
      ...lessonDetail,
      quizzes: [{ ...lessonDetail.quizzes![0], attempts_allowed: 3 }],
    });
    const user = await goToQuiz();

    await user.click(screen.getByRole("radio", { name: "2" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(await screen.findByText(/not quite right/i)).toBeInTheDocument();
    expect(celebration()).not.toBeInTheDocument();
    expect(played("correct-answer")).toBe(0);
    expect(updateCourseProgress).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).toBeInTheDocument();
    expect(played("correct-answer")).toBe(1);
  });

  it("doesn't celebrate the last out-of-attempts wrong answer", async () => {
    vi.mocked(getLessonDetail).mockResolvedValue({
      ...lessonDetail,
      quizzes: [{ ...lessonDetail.quizzes![0], attempts_allowed: 1 }],
    });
    const user = await goToQuiz();

    await user.click(screen.getByRole("radio", { name: "2" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(
      await screen.findByText(/maximum number of attempts/i)
    ).toBeInTheDocument();
    expect(celebration()).not.toBeInTheDocument();
    expect(played("correct-answer")).toBe(0);
  });

  it("celebrates a double tap only once", async () => {
    const user = await goToQuiz();
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.dblClick(screen.getByRole("button", { name: /submit quiz/i }));

    expect(screen.getAllByRole("dialog", { name: /^Correct!/ })).toHaveLength(1);
    expect(played("correct-answer")).toBe(1);
  });

  it("never replays for the same quiz: not on re-submitting, nor on answering again after going back to it", async () => {
    const user = await goToQuiz();
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    await user.click(screen.getByRole("button", { name: "Skip" }));

    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Previous screen" }));
    await screen.findByText("Fractions are just divided pieces.");
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(await screen.findByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).not.toBeInTheDocument();

    expect(played("correct-answer")).toBe(1);
  });

  it("doesn't celebrate an answer accepted without being checked (no answer key)", async () => {
    vi.mocked(getLessonDetail).mockResolvedValue({
      ...lessonDetail,
      quizzes: [
        {
          id: 900,
          quiz_type: "short_answer",
          question: "What is 1/2 + 1/2?",
          order_index: 0,
        },
      ],
    });
    const user = await goToQuiz();
    await user.type(screen.getByRole("textbox"), "One whole");
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));

    expect(await screen.findByText("Quiz Passed")).toBeInTheDocument();
    expect(celebration()).not.toBeInTheDocument();
    expect(played("correct-answer")).toBe(0);
  });

  it("with effects sound off, still celebrates, silently, and never loads the sound", async () => {
    useUIStore.setState({ effectsSoundEnabled: false });
    const user = await goToQuiz();
    expect(prepareEffectSound).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).toBeInTheDocument();
    expect(played("correct-answer")).toBe(0);
  });

  it("on the final question, Complete ends the celebration before the Lesson Complete modal opens", async () => {
    const user = await goToQuiz();
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).toBeInTheDocument();

    const complete = await waitFor(() => {
      const button = screen.getByRole("button", { name: "Complete Lesson" });
      expect(button).not.toBeDisabled();
      return button;
    });
    fireEvent.click(complete);

    expect(celebration()).not.toBeInTheDocument();
    expect(stopCelebrationSound).toHaveBeenCalledTimes(1);
    // This fixture's only lesson is the course's last, hence "Course Completed!".
    expect(
      await screen.findByRole("dialog", { name: "Course Completed!" })
    ).toBeInTheDocument();
    expect(lessonCompletionCalls()).toHaveLength(1);
  });

  it("leaving the quiz screen mid-celebration ends it and stops the sound, and the next quiz celebrates on its own", async () => {
    vi.mocked(getLessonDetail).mockResolvedValue({
      ...lessonDetail,
      quizzes: [
        ...(lessonDetail.quizzes ?? []),
        {
          id: 901,
          quiz_type: "multiple_choice",
          question: "What is 1/4 + 1/4?",
          order_index: 1,
          options: ["1/2", "1", "2"],
          correct_answer: ["1/2"],
        },
      ],
    });
    const user = await goToQuiz();
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).toBeInTheDocument();

    const next = await waitFor(() => {
      const button = screen.getByRole("button", { name: "Next screen" });
      expect(button).not.toBeDisabled();
      return button;
    });
    fireEvent.click(next);
    await screen.findByText("What is 1/4 + 1/4?");
    expect(celebration()).not.toBeInTheDocument();
    expect(stopCelebrationSound).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("radio", { name: "1/2" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    expect(celebration()).toBeInTheDocument();
    expect(played("correct-answer")).toBe(2);
  });
});

describe("CoursePlayer — classmates avatar stack in the toolbar", () => {
  const renderPlayerWithStudentsRoute = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/course/7/module/10/lesson/501"]}>
          <Routes>
            <Route
              path="/course/:courseId/module/:moduleId/lesson/:lessonId"
              element={<CoursePlayer />}
            />
            <Route
              path="/course/:courseId/students"
              element={<div>You are learning with page</div>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  it("doesn't show a stack when no classmates are returned", async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    expect(
      screen.queryByRole("button", { name: "See who you're learning with" })
    ).not.toBeInTheDocument();
  });

  it("shows the stack and navigates to the roster page when tapped", async () => {
    vi.mocked(getCourseStudents).mockResolvedValue({
      data: [
        {
          id: "s-1",
          name: "Fatmata Conteh",
          firstname: "Fatmata",
          lastname: "Conteh",
          avatar_url: null,
          university: null,
          enrolled_at: "2026-12-01T10:15:00+00:00",
          is_me: false,
        },
      ],
      meta: { current_page: 1, last_page: 1, per_page: 5, total: 1, from: 1, to: 1 },
    });
    const user = userEvent.setup();
    renderPlayerWithStudentsRoute();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    const stackButton = await screen.findByRole("button", {
      name: "See who you're learning with",
    });
    await user.click(stackButton);

    expect(await screen.findByText("You are learning with page")).toBeInTheDocument();
  });
});

describe("CoursePlayer — completion applause", () => {
  // The module has a second lesson, so finishing lesson 501 is an ordinary
  // lesson, not the end of the course.
  const twoLessonCourse: CourseDetail = {
    ...courseDetail,
    modules: [
      {
        id: 10,
        title: "Module 1",
        order_index: 1,
        lessons: [
          {
            id: 501,
            title: "Fractions Basics",
            description: "",
            order_index: 1,
            quizzes: [{ id: 900, order_index: 0 }],
          },
          { id: 502, title: "Decimals", description: "", order_index: 2, quizzes: [] },
        ],
      },
    ],
  };

  const finishLesson = async () => {
    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await user.click(screen.getByRole("button", { name: "Next screen" }));
    await screen.findByText("What is 1/2 + 1/2?");
    await user.click(screen.getByRole("radio", { name: "1" }));
    await user.click(screen.getByRole("button", { name: /submit quiz/i }));
    const complete = await waitFor(() => {
      const button = screen.getByRole("button", { name: "Complete Lesson" });
      expect(button).not.toBeDisabled();
      return button;
    });
    await user.click(complete);
    return user;
  };

  beforeEach(() => {
    useUIStore.setState({ effectsSoundEnabled: true });
    vi.mocked(playEffectSound).mockClear();
    vi.mocked(prepareEffectSound).mockClear();
    stopCelebrationSound.mockClear();
  });

  it("is on by default and fetched as soon as a lesson opens, before any quiz is reached", async () => {
    // A fresh device: nothing saved, so the setting's own default applies.
    useUIStore.setState(useUIStore.getInitialState(), true);
    expect(useUIStore.getState().effectsSoundEnabled).toBe(true);

    renderPlayer();
    await screen.findByRole("heading", { name: "Fractions Basics" });

    expect(prepareEffectSound).toHaveBeenCalledWith("lesson-complete");
    // The fanfare waits for a quiz screen.
    expect(prepareEffectSound).not.toHaveBeenCalledWith("correct-answer");
  });

  it("claps when an ordinary lesson is completed, and stops when the student continues", async () => {
    vi.mocked(getCourseDetail).mockResolvedValue(twoLessonCourse);
    const user = await finishLesson();

    expect(
      await screen.findByRole("dialog", { name: "Lesson Complete!" })
    ).toBeInTheDocument();
    expect(played("lesson-complete")).toBe(1);
    // The quiz fanfare belongs to the answer, not to the modal.
    expect(played("correct-answer")).toBe(1);

    stopCelebrationSound.mockClear();
    await user.click(screen.getByRole("button", { name: "Continue Learning" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Lesson Complete!" })).not.toBeInTheDocument()
    );
    expect(stopCelebrationSound).toHaveBeenCalledTimes(1);
  });

  it("claps for completing the whole course too", async () => {
    // The default fixture's only lesson is the course's last.
    await finishLesson();

    expect(
      await screen.findByRole("dialog", { name: "Course Completed!" })
    ).toBeInTheDocument();
    expect(played("lesson-complete")).toBe(1);
  });

  it("stays silent, and fetches nothing, when effects sound is off", async () => {
    useUIStore.setState({ effectsSoundEnabled: false });
    vi.mocked(getCourseDetail).mockResolvedValue(twoLessonCourse);
    await finishLesson();

    expect(
      await screen.findByRole("dialog", { name: "Lesson Complete!" })
    ).toBeInTheDocument();
    expect(prepareEffectSound).not.toHaveBeenCalled();
    expect(playEffectSound).not.toHaveBeenCalled();
  });
});
