import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { StrictMode, type ComponentProps } from "react";
import { LessonCompleteModal, type LessonCompletionSummary } from "./LessonCompleteModal";
import { COURSE_COMPLETE_POSES, LESSON_COMPLETE_POSES } from "../../constants/celebrationPoses";
import { INSPIRATION_MESSAGES } from "../../constants/inspirationMessages";
import type { CourseProgress } from "../../types/course";

const stopApplause = vi.fn();
vi.mock("../../utils/effectsSound", () => ({
  playEffectSound: vi.fn(() => stopApplause),
}));
import { playEffectSound } from "../../utils/effectsSound";

vi.mock("../certificates/CertificateCelebrationAction", () => ({
  CertificateCelebrationAction: ({
    courseId,
    expectedComplete,
  }: {
    courseId: string;
    expectedComplete: boolean;
  }) => (
    <button type="button" data-testid="certificate-action" data-course={courseId} data-expected={String(expectedComplete)}>
      View certificate
    </button>
  ),
}));

const completion = (
  progress: Partial<CourseProgress> = {},
  rest: Partial<LessonCompletionSummary> = {}
): LessonCompletionSummary => ({
  progress: {
    id: 1,
    is_completed: false,
    xp_earned: 75,
    progress_percentage: 74,
    streak_count: 0,
    ...progress,
  },
  courseCompleted: false,
  ...rest,
});

type Props = ComponentProps<typeof LessonCompleteModal>;

const renderModal = (props: Partial<Props> = {}) => {
  const onContinue = vi.fn();
  const element = (next: Partial<Props>) => (
    <MemoryRouter>
      <LessonCompleteModal
        completion={completion()}
        isLastLessonInCourse={false}
        inspirationType="casual_friendly"
        studentName="Aminata"
        playSound
        onContinue={onContinue}
        {...props}
        {...next}
      />
    </MemoryRouter>
  );
  const view = render(element({}));
  return {
    ...view,
    onContinue,
    update: (next: Partial<Props>) => view.rerender(element(next)),
  };
};

const reveal = () => screen.getByTestId("vybe-reveal");
const checkVideo = (container: HTMLElement) =>
  container.querySelector<HTMLVideoElement>('video[src*="SuccessCheck"]');
const confetti = (container: HTMLElement) => container.querySelector('video[src*="Confetti"]');
const poseImage = (container: HTMLElement) => container.querySelector<HTMLImageElement>("img");
const lessonPoseSrcs = LESSON_COMPLETE_POSES.map((p) => p.src);
const coursePoseSrcs = COURSE_COMPLETE_POSES.map((p) => p.src);

const stubMotionPreference = (reduce: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduce && query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList
  );

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.style.overflow = "";
});

describe("LessonCompleteModal — content", () => {
  it("is a labelled modal dialog: the heading names it and Vybe's message describes it", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    renderModal();

    const dialog = screen.getByRole("dialog", { name: "Lesson Complete!" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(INSPIRATION_MESSAGES.casual_friendly[0]);
    expect(screen.getByRole("heading", { level: 2, name: "Lesson Complete!" })).toBeInTheDocument();
  });

  it("shows an existing Krio/English message in the bubble, with the student's name filled in", () => {
    // 6/15 → "Good job, {{student_name}}! You sabi book!"
    vi.spyOn(Math, "random").mockReturnValue(0.4);
    renderModal({ studentName: "Aminata" });
    expect(screen.getByText("Good job, Aminata! You sabi book!")).toBeInTheDocument();
  });

  it("falls back to 'friend' when the profile has no name", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.4);
    renderModal({ studentName: undefined });
    expect(screen.getByText("Good job, friend! You sabi book!")).toBeInTheDocument();
  });

  it("reads XP, progress and streak from the live completion values", () => {
    renderModal({ completion: completion({ xp_earned: 75, progress_percentage: 74, streak_count: 4 }) });

    expect(screen.getByText("XP earned").nextSibling).toHaveTextContent("+75");
    expect(screen.getByText("Course progress").nextSibling).toHaveTextContent("74%");
    expect(screen.getByText("Current streak").nextSibling).toHaveTextContent("4");
  });

  it.each([
    ["falls back to xp_awarded", { xp_earned: undefined, xp_awarded: 30 }, "XP earned", "+30"],
    ["shows plain 0 (not +0) for no XP", { xp_earned: 0 }, "XP earned", "0"],
    ["shows 0 when XP is missing altogether", { xp_earned: undefined }, "XP earned", "0"],
    ["rounds a numeric-string percentage", { progress_percentage: undefined, progress_percent: "73.6" }, "Course progress", "74%"],
    ["shows 0% when there is no percentage", { progress_percentage: undefined }, "Course progress", "0%"],
    ["shows 0% rather than NaN% for junk", { progress_percentage: undefined, progress_percent: "n/a" }, "Course progress", "0%"],
    ["treats a null streak as 0", { streak_count: null }, "Current streak", "0"],
  ] as const)("%s", (_name, progress, label, expected) => {
    renderModal({ completion: completion(progress) });
    expect(screen.getByText(label).nextSibling).toHaveTextContent(new RegExp(`^${expected.replace("+", "\\+")}$`));
  });

  it("gives a zero streak neutral styling and a running streak its accent colour", () => {
    const { unmount } = renderModal({ completion: completion({ streak_count: 0 }) });
    const zero = screen.getByText("Current streak").nextSibling as HTMLElement;
    expect(zero).toHaveClass("text-gray-600");
    expect(zero.className).not.toMatch(/rose/);
    unmount();

    renderModal({ completion: completion({ streak_count: 5 }) });
    const running = screen.getByText("Current streak").nextSibling as HTMLElement;
    expect(running).toHaveClass("text-rose-400");
    expect(running.className).not.toMatch(/text-gray-600/);
  });

  it("offers Continue Learning, which works straight away and only calls back once per click", async () => {
    const { onContinue } = renderModal();
    const button = screen.getByRole("button", { name: "Continue Learning" });
    expect(button).toBeEnabled();
    // Nothing has revealed yet: the button must not wait for the animation.
    expect(reveal()).toHaveAttribute("data-state", "hidden");

    await userEvent.setup().click(button);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("keeps the coins reward and the roadmap celebration when they apply", () => {
    renderModal({
      completion: completion(
        {},
        {
          coinsAwarded: { amount: 5, balance: { available: 5, reserved: 0, redeemed: 0, total_earned: 5 } },
          roadmapsCompleted: [
            { id: 9, uuid: "rm-uuid", title: "Web Dev", badge: { id: 2, name: "Builder", earned_at: "2026-01-01" } },
          ],
        }
      ),
    });

    expect(screen.getByText("+5 Vybe Coins earned!")).toBeInTheDocument();
    expect(screen.getByText("Roadmap complete!")).toBeInTheDocument();
    expect(screen.getByText("Builder")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View roadmap" })).toHaveAttribute("href", "/roadmaps/rm-uuid");
  });

  it("leaves the coins and roadmap blocks out when there are none", () => {
    renderModal();
    expect(screen.queryByText(/Vybe Coins earned/)).not.toBeInTheDocument();
    expect(screen.queryByText("Roadmap complete!")).not.toBeInTheDocument();
    expect(screen.queryByTestId("certificate-action")).not.toBeInTheDocument();
  });
});

describe("LessonCompleteModal — course completed", () => {
  it("swaps to Course Completed!, the congratulation in the bubble, Finish, the certificate action and confetti", () => {
    const { container } = renderModal({
      completion: completion({}, { courseCompleted: true }),
      courseId: "7",
    });

    expect(screen.getByRole("dialog", { name: "Course Completed!" })).toBeInTheDocument();
    expect(
      screen.getByText("Outstanding work! You've completed every lesson in this course.")
    ).toBeInTheDocument();
    // The ordinary motivation message is not shown on top of it.
    for (const m of INSPIRATION_MESSAGES.casual_friendly) {
      expect(screen.queryByText(m.replace("{{student_name}}", "Aminata"))).not.toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Finish" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue Learning" })).not.toBeInTheDocument();
    expect(screen.getByTestId("certificate-action")).toHaveAttribute("data-course", "7");
    expect(screen.getByTestId("certificate-action")).toHaveAttribute("data-expected", "true");
    expect(confetti(container)).toBeInTheDocument();
  });

  it("treats the last lesson as the end of the course even before the server says so", () => {
    renderModal({ completion: completion({}, { courseCompleted: false }), isLastLessonInCourse: true, courseId: "7" });

    expect(screen.getByRole("dialog", { name: "Course Completed!" })).toBeInTheDocument();
    // …but the certificate action is told the server hasn't confirmed completion.
    expect(screen.getByTestId("certificate-action")).toHaveAttribute("data-expected", "false");
  });

  it("keeps the certificate action off an ordinary lesson, even though the player always passes the course id", () => {
    renderModal({ courseId: "7" });
    expect(screen.queryByTestId("certificate-action")).not.toBeInTheDocument();
  });

  it("shows no certificate action without a course id, and no confetti for an ordinary lesson", () => {
    const { container, unmount } = renderModal({ completion: completion({}, { courseCompleted: true }), courseId: undefined });
    expect(screen.queryByTestId("certificate-action")).not.toBeInTheDocument();
    unmount();

    const lesson = renderModal();
    expect(confetti(lesson.container)).not.toBeInTheDocument();
    expect(container).toBeDefined();
  });
});

describe("LessonCompleteModal — Vybe and the message stay put while it is open", () => {
  it("keeps the same pose and message when the numbers refresh underneath", () => {
    const { container, update } = renderModal({ completion: completion({ xp_earned: 10, streak_count: 0 }) });
    const poseBefore = poseImage(container)?.getAttribute("src");
    const messageBefore = screen.getByRole("dialog").getAttribute("aria-describedby");
    const textBefore = document.getElementById(messageBefore!)?.textContent;

    for (let i = 0; i < 25; i++) {
      update({ completion: completion({ xp_earned: 10 + i, streak_count: i }) });
    }

    expect(poseImage(container)?.getAttribute("src")).toBe(poseBefore);
    expect(document.getElementById(messageBefore!)?.textContent).toBe(textBefore);
    // The numbers did follow the new values.
    expect(screen.getByText("XP earned").nextSibling).toHaveTextContent("+34");
    expect(screen.getByText("Current streak").nextSibling).toHaveTextContent("24");
  });

  it("keeps the message when the student's name or message style changes, filling the name in live", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.4); // "Good job, {{student_name}}! You sabi book!"
    const { update } = renderModal({ studentName: undefined });
    expect(screen.getByText("Good job, friend! You sabi book!")).toBeInTheDocument();

    // The profile query lands after the modal opened.
    update({ studentName: "Aminata" });
    expect(screen.getByText("Good job, Aminata! You sabi book!")).toBeInTheDocument();

    // A different preference must not re-roll the message already on screen.
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    update({ studentName: "Aminata", inspirationType: "hype_energy" });
    expect(screen.getByText("Good job, Aminata! You sabi book!")).toBeInTheDocument();
  });

  it("uses the lesson poses for a lesson and the course poses for a finished course", () => {
    const lesson = renderModal();
    expect(lessonPoseSrcs).toContain(poseImage(lesson.container)?.getAttribute("src"));
    lesson.unmount();

    const course = renderModal({ completion: completion({}, { courseCompleted: true }) });
    expect(coursePoseSrcs).toContain(poseImage(course.container)?.getAttribute("src"));
  });

  it("doesn't switch pose pool if the course flips to finished while open", () => {
    const { container, update } = renderModal();
    const before = poseImage(container)?.getAttribute("src");
    update({ completion: completion({}, { courseCompleted: true }) });
    expect(poseImage(container)?.getAttribute("src")).toBe(before);
    expect(screen.getByRole("dialog", { name: "Course Completed!" })).toBeInTheDocument();
  });

  it("never shows the same pose on two completions in a row", () => {
    const shown: Array<string | null | undefined> = [];
    for (let i = 0; i < 60; i++) {
      const { container, unmount } = renderModal();
      shown.push(poseImage(container)?.getAttribute("src"));
      unmount();
    }
    for (let i = 1; i < shown.length; i++) expect(shown[i]).not.toBe(shown[i - 1]);
    // …and it does rotate through more than one.
    expect(new Set(shown).size).toBeGreaterThan(1);
  });

  it("describes Vybe as decoration (empty alt) with its real size, so nothing shifts when it loads", () => {
    const { container } = renderModal();
    const img = poseImage(container)!;
    expect(img).toHaveAttribute("alt", "");
    expect(Number(img.getAttribute("width"))).toBeGreaterThan(0);
    expect(Number(img.getAttribute("height"))).toBeGreaterThan(0);
  });

  it("drops Vybe but keeps the message readable if the image fails to load", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { container } = renderModal();
    fireEvent.error(poseImage(container)!);

    expect(poseImage(container)).not.toBeInTheDocument();
    expect(screen.getByText(INSPIRATION_MESSAGES.casual_friendly[0])).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue Learning" })).toBeEnabled();
  });

  it("lets a long message wrap whole instead of clipping or shrinking it", () => {
    const long = "The journey to knowledge has no shortcuts—walk it boldly, {{student_name}}.";
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    renderModal({ inspirationType: "african_proverbs", studentName: "Mohamed Abdulrahman Kamara-Bangura" });

    const text = screen.getByText(/The journey to knowledge/);
    expect(text).toHaveTextContent(long.replace("{{student_name}}", "Mohamed Abdulrahman Kamara-Bangura"));
    expect(text).toHaveClass("break-words");
    expect(text.className).not.toMatch(/truncate|line-clamp|overflow-hidden|text-(xs|sm|base)\b/);
  });
});

describe("LessonCompleteModal — entrance", () => {
  it("holds Vybe and the bubble back until the checkmark has finished drawing, then shows them together", () => {
    const { container } = renderModal();
    const video = checkVideo(container)!;
    expect(video).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "hidden");

    // Mid-draw: still hidden.
    Object.defineProperty(video, "currentTime", { configurable: true, value: 1.0 });
    fireEvent.timeUpdate(video);
    expect(reveal()).toHaveAttribute("data-state", "hidden");

    // The tick is done.
    Object.defineProperty(video, "currentTime", { configurable: true, value: 1.8 });
    fireEvent.timeUpdate(video);
    expect(reveal()).toHaveAttribute("data-state", "visible");
    // One wrapper owns both Vybe and the bubble, so they arrive as one.
    expect(reveal()).toContainElement(poseImage(container)!);
    expect(reveal()).toContainElement(screen.getByText(/./, { selector: "p" }));
  });

  it("also reveals when the clip ends", () => {
    const { container } = renderModal();
    fireEvent.ended(checkVideo(container)!);
    expect(reveal()).toHaveAttribute("data-state", "visible");
  });

  it("plays the checkmark once and holds the finished tick instead of redrawing it forever", () => {
    const { container } = renderModal();
    const video = checkVideo(container)!;
    expect(video.loop).toBe(false);
    expect(video).toHaveAttribute("autoplay");
    expect(video.muted).toBe(true);
  });

  it("never leaves the message hidden for long, even if the video never reports anything", () => {
    vi.useFakeTimers();
    renderModal();
    expect(reveal()).toHaveAttribute("data-state", "hidden");

    act(() => vi.advanceTimersByTime(3900));
    expect(reveal()).toHaveAttribute("data-state", "hidden");
    act(() => vi.advanceTimersByTime(200));
    expect(reveal()).toHaveAttribute("data-state", "visible");
  });

  it("clears that timer if the modal is dismissed first", () => {
    const setSpy = vi.spyOn(window, "setTimeout");
    const clearSpy = vi.spyOn(window, "clearTimeout");
    const { unmount } = renderModal();

    const call = setSpy.mock.calls.findIndex(([, delay]) => delay === 4000);
    expect(call).toBeGreaterThanOrEqual(0);
    const timerId = setSpy.mock.results[call].value;

    unmount();
    expect(clearSpy).toHaveBeenCalledWith(timerId);
  });

  it("falls back to a static tick and shows the message at once if the clip can't load", () => {
    const { container } = renderModal();
    fireEvent.error(checkVideo(container)!);

    expect(checkVideo(container)).not.toBeInTheDocument();
    expect(container.querySelector("svg circle")).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "visible");
  });

  it("does the same when the browser refuses to autoplay", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("blocked", "NotAllowedError"));
    const { container } = renderModal();

    await act(async () => {});
    expect(checkVideo(container)).not.toBeInTheDocument();
    expect(container.querySelector("svg circle")).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "visible");
  });

  it("does not treat an interrupted play() (it was just re-rendered) as a failure", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("interrupted", "AbortError"));
    const { container } = renderModal();

    await act(async () => {});
    expect(checkVideo(container)).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "hidden");
  });

  it("copes with a browser whose play() returns nothing", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockReturnValue(undefined as unknown as Promise<void>);
    const { container } = renderModal();
    await act(async () => {});
    expect(checkVideo(container)).toBeInTheDocument();
  });

  it("with reduced motion: no clip, no confetti, the finished tick and the message straight away", () => {
    stubMotionPreference(true);
    const { container } = renderModal({ completion: completion({}, { courseCompleted: true }) });

    expect(checkVideo(container)).not.toBeInTheDocument();
    expect(confetti(container)).not.toBeInTheDocument();
    expect(container.querySelector("svg circle")).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "visible");
    expect(screen.getByText(/Outstanding work/)).toBeVisible();
  });

  it("without reduced motion it does animate (the reduced-motion test is not passing vacuously)", () => {
    stubMotionPreference(false);
    const { container } = renderModal();
    expect(checkVideo(container)).toBeInTheDocument();
    expect(reveal()).toHaveAttribute("data-state", "hidden");
  });
});

describe("LessonCompleteModal — dialog behaviour", () => {
  it("takes focus when it opens, and the page behind can't scroll", () => {
    const { unmount } = renderModal();
    expect(screen.getByRole("dialog")).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("gives focus back to what had it, and restores the page's own overflow setting", () => {
    document.body.style.overflow = "auto";
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { unmount } = renderModal();
    expect(opener).not.toHaveFocus();
    unmount();

    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe("auto");
    opener.remove();
  });

  it("does not dismiss on Escape or on a click on the backdrop: Continue is the way out", async () => {
    const { onContinue } = renderModal();
    const user = userEvent.setup();

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("dialog").parentElement!);

    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps Tab and Shift+Tab inside the dialog, wrapping at both ends", async () => {
    renderModal({
      completion: completion(
        {},
        {
          roadmapsCompleted: [
            { id: 9, uuid: "rm", title: "Web Dev", badge: { id: 2, name: "Builder", earned_at: "2026-01-01" } },
          ],
        }
      ),
    });
    const user = userEvent.setup();
    const link = screen.getByRole("link", { name: "View roadmap" });
    const button = screen.getByRole("button", { name: "Continue Learning" });
    const dialog = screen.getByRole("dialog");

    expect(dialog).toHaveFocus();
    await user.tab();
    expect(link).toHaveFocus();
    await user.tab();
    expect(button).toHaveFocus();
    await user.tab(); // past the last control → back to the first
    expect(link).toHaveFocus();
    await user.tab({ shift: true }); // before the first → on to the last
    expect(button).toHaveFocus();

    // From the dialog itself, Shift+Tab goes to the last control too.
    dialog.focus();
    await user.tab({ shift: true });
    expect(button).toHaveFocus();
  });

  it("pulls focus back in if it was somewhere outside when Tab is pressed", async () => {
    renderModal();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();

    await userEvent.setup().tab();
    expect(screen.getByRole("button", { name: "Continue Learning" })).toHaveFocus();
    outside.remove();
  });

  it("stops listening for Tab once it has closed", async () => {
    const { unmount } = renderModal();
    unmount();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();

    await userEvent.setup().tab();
    // Natural browser order resumed; nothing yanked focus anywhere.
    expect(document.activeElement).not.toBe(document.querySelector('[role="dialog"]'));
    outside.remove();
  });
});

describe("LessonCompleteModal — applause", () => {
  beforeEach(() => {
    vi.mocked(playEffectSound).mockClear();
    stopApplause.mockClear();
  });

  it("plays the applause once as a lesson-complete modal opens", () => {
    renderModal();
    expect(playEffectSound).toHaveBeenCalledTimes(1);
    expect(playEffectSound).toHaveBeenCalledWith("lesson-complete");
    expect(stopApplause).not.toHaveBeenCalled();
  });

  it("plays the same applause when the whole course is completed", () => {
    renderModal({ completion: completion({}, { courseCompleted: true }) });
    expect(screen.getByRole("dialog", { name: "Course Completed!" })).toBeInTheDocument();
    expect(playEffectSound).toHaveBeenCalledTimes(1);
    expect(playEffectSound).toHaveBeenCalledWith("lesson-complete");
  });

  it("plays it for the course's final lesson even before the server says the course is done", () => {
    renderModal({ isLastLessonInCourse: true });
    expect(playEffectSound).toHaveBeenCalledWith("lesson-complete");
  });

  it("stops it when the modal closes (Continue)", async () => {
    const { unmount } = renderModal();
    await userEvent.setup().click(screen.getByRole("button", { name: "Continue Learning" }));
    unmount();
    expect(stopApplause).toHaveBeenCalledTimes(1);
  });

  it("stays silent when effects sound is off, and touches no audio at all", () => {
    const { unmount } = renderModal({ playSound: false });
    unmount();
    expect(playEffectSound).not.toHaveBeenCalled();
    expect(stopApplause).not.toHaveBeenCalled();
  });

  it("doesn't replay or restart on re-renders (new numbers, a new sound setting, a new Continue handler)", () => {
    const { update } = renderModal();
    update({ completion: completion({ xp_earned: 90, progress_percentage: 80 }) });
    update({ playSound: false });
    update({ onContinue: vi.fn() });
    expect(playEffectSound).toHaveBeenCalledTimes(1);
    expect(stopApplause).not.toHaveBeenCalled();
  });

  it("leaves one applause playing under StrictMode's double mount", () => {
    render(
      <StrictMode>
        <MemoryRouter>
          <LessonCompleteModal
            completion={completion()}
            isLastLessonInCourse={false}
            inspirationType="casual_friendly"
            playSound
            onContinue={vi.fn()}
          />
        </MemoryRouter>
      </StrictMode>
    );
    expect(playEffectSound).toHaveBeenCalledTimes(2);
    expect(stopApplause).toHaveBeenCalledTimes(1);
  });
});
