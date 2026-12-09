import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Award, Coins } from "lucide-react";
import { CertificateCelebrationAction } from "../certificates/CertificateCelebrationAction";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { playEffectSound } from "../../utils/effectsSound";
import {
  COURSE_COMPLETE_POSES,
  LESSON_COMPLETE_POSES,
  getLastCelebrationPoseKey,
  pickCelebrationPose,
  rememberCelebrationPose,
} from "../../constants/celebrationPoses";
import {
  fillInspirationMessage,
  pickInspirationTemplate,
  type InspoType,
} from "../../constants/inspirationMessages";
import type { CourseProgress } from "../../types/course";
import type { CoinsAwarded } from "../../types/coins";
import type { RoadmapCompletedEvent } from "../../types/roadmap";
import confettiVideo from "../../assets/animations/Confetti.webm";
import successCheckVideo from "../../assets/animations/SuccessCheck.webm";

/** What the completion request returned: the live values the modal shows. */
export interface LessonCompletionSummary {
  progress: CourseProgress;
  courseCompleted: boolean;
  coinsAwarded?: CoinsAwarded;
  roadmapsCompleted?: RoadmapCompletedEvent[];
}

interface LessonCompleteModalProps {
  completion: LessonCompletionSummary;
  /** This was the course's final lesson, whether or not the server has said so yet. */
  isLastLessonInCourse: boolean;
  courseId?: string;
  inspirationType: InspoType;
  studentName?: string;
  /**
   * Whether to play the applause (the Effects Sound setting). Read once, when
   * the modal opens.
   */
  playSound: boolean;
  onContinue: () => void;
}

/**
 * SuccessCheck.webm is 2.17 s: the disc swells in, then the white tick is
 * drawn between about 1.3 s and 1.9 s and the clip holds on the finished
 * tick. Vybe and the speech bubble arrive as the tick finishes. `timeupdate`
 * only fires about every 250 ms, so this sits a little early: the first tick
 * after it lands inside the last stretch of the stroke, ahead of `ended`.
 */
const CHECK_DRAWN_AT_SECONDS = 1.75;
/** Never leave the message hidden longer than this, whatever the video does. */
const REVEAL_FALLBACK_MS = 4000;

const OUTSTANDING_WORK_MESSAGE =
  "Outstanding work! You've completed every lesson in this course.";
const FALLBACK_MESSAGE = "Keep going—you've got this!";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const readPercent = (progress: CourseProgress | undefined): string => {
  const raw = progress?.progress_percentage ?? progress?.progress_percent ?? 0;
  const percent =
    typeof raw === "string" ? parseFloat(raw) : typeof raw === "number" ? raw : 0;
  return `${Number.isFinite(percent) ? Math.round(percent) : 0}%`;
};

const Stat = ({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: ReactNode;
  valueClassName: string;
}) => (
  // dt before dd keeps "label: value" for screen readers; flex-col-reverse puts
  // the number above its label on screen.
  <div className="flex min-w-0 flex-col-reverse items-center gap-0.5 px-1.5 text-center">
    <dt className="text-xs font-medium leading-tight text-gray-500 dark:text-gray-400">
      {label}
    </dt>
    <dd
      className={`text-2xl font-extrabold leading-none tabular-nums ${valueClassName}`}
    >
      {value}
    </dd>
  </div>
);

/** The finished green tick, for reduced motion and for when the clip can't play. */
const StaticCheck = () => (
  <svg
    viewBox="0 0 100 100"
    className="h-full w-full"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="50" cy="50" r="45" fill="#2dda94" />
    <path
      d="M30 52 L44 66 L71 36"
      fill="none"
      stroke="#ffffff"
      strokeWidth="8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * The celebration shown when a lesson (or the whole course) is completed.
 *
 * Everything that must stay put while it is open is chosen once, on mount:
 * Vybe's pose and the motivation message. The numbers are read live from
 * `completion`, so they follow any refresh of the progress underneath.
 */
export const LessonCompleteModal = ({
  completion,
  isLastLessonInCourse,
  courseId,
  inspirationType,
  studentName,
  playSound,
  onContinue,
}: LessonCompleteModalProps) => {
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const courseDone = completion.courseCompleted || isLastLessonInCourse;

  const [pose] = useState(() =>
    pickCelebrationPose(
      courseDone ? COURSE_COMPLETE_POSES : LESSON_COMPLETE_POSES,
      getLastCelebrationPoseKey()
    )
  );
  const [messageTemplate] = useState(() => pickInspirationTemplate(inspirationType));
  useEffect(() => {
    if (pose) rememberCelebrationPose(pose.key);
  }, [pose]);

  // Applause for finishing a lesson or a course (this one modal serves both):
  // starts as the modal opens, stops when it closes. Fire-and-forget: if the
  // browser blocks audio or the file didn't load, the modal is unchanged.
  const [withSound] = useState(playSound);
  useEffect(() => {
    if (!withSound) return;
    return playEffectSound("lesson-complete");
  }, [withSound]);

  const [poseImageFailed, setPoseImageFailed] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const showStaticCheck = reducedMotion || checkFailed;
  // Reduced motion: no entrance at all, the message is simply there.
  const showReveal = revealed || reducedMotion;
  const showMascot = pose !== null && !poseImageFailed;

  const reveal = useCallback(() => setRevealed(true), []);
  const failCheck = useCallback(() => {
    setCheckFailed(true);
    setRevealed(true);
  }, []);

  // The hard stop: the video may never play (data saver, low-power mode, a
  // codec this browser lacks), and the encouragement must not depend on it.
  useEffect(() => {
    const timer = window.setTimeout(reveal, REVEAL_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [reveal]);

  // `autoPlay` alone gives no signal when a browser refuses it; play() does.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Optional chaining: very old WebViews return undefined rather than a promise.
    video.play()?.catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        failCheck();
      }
    });
  }, [showStaticCheck, failCheck]);

  // Dialog behaviour: take focus, keep Tab inside, stop the page scrolling
  // behind, and hand focus back afterwards. Like the lesson screen before it,
  // Escape and the backdrop don't dismiss: the only way out is the button.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  const { progress } = completion;
  const xp = progress?.xp_earned ?? progress?.xp_awarded ?? 0;
  const streak = progress?.streak_count ?? 0;

  const message = courseDone
    ? OUTSTANDING_WORK_MESSAGE
    : fillInspirationMessage(messageTemplate, studentName) || FALLBACK_MESSAGE;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      {/* Confetti for finishing a whole course. Decorative motion: skipped for reduced motion. */}
      {courseDone && !reducedMotion && (
        <video
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          src={confettiVideo}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 select-none"
      >
        <div className="absolute -top-10 left-1/4 h-24 w-24 rounded-full bg-amber-400/40 blur-3xl motion-safe:animate-pulse" />
        <div className="absolute bottom-0 right-0 h-32 w-32 rounded-full bg-azure-500/30 blur-3xl motion-safe:animate-pulse" />
        <div className="absolute right-1/4 top-1/3 h-20 w-20 rounded-full bg-rose-500/30 blur-3xl motion-safe:animate-pulse" />
      </div>

      {/* The panel is the scroller (so arrow keys scroll it once it has focus) and the button
          row sticks to its bottom: a long message or a short screen can't push Continue out of reach. */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        tabIndex={-1}
        className="relative z-10 flex max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md flex-col overflow-y-auto overflow-x-hidden overscroll-contain rounded-3xl border border-white/40 bg-white text-gray-900 shadow-2xl outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white sm:max-w-lg"
      >
        <div className="flex-1 px-5 pt-7 sm:px-8 sm:pt-9 [@media(max-height:560px)]:pt-5">
          {/* The clip has a solid white background, so it is cropped to a circle: invisible on the
              light panel, a white ring on the dark one. 130% puts the finished disc at 90% of the circle. */}
          <div
            aria-hidden="true"
            className="relative mx-auto h-[72px] w-[72px] overflow-hidden rounded-full bg-white sm:h-[84px] sm:w-[84px] [@media(max-height:560px)]:h-14 [@media(max-height:560px)]:w-14"
          >
            {showStaticCheck ? (
              <StaticCheck />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                preload="auto"
                src={successCheckVideo}
                onTimeUpdate={(event) => {
                  if (event.currentTarget.currentTime >= CHECK_DRAWN_AT_SECONDS) {
                    reveal();
                  }
                }}
                onEnded={reveal}
                onError={failCheck}
                className="absolute left-1/2 top-1/2 h-[130%] w-[130%] max-w-none -translate-x-1/2 -translate-y-1/2"
              />
            )}
          </div>

          <h2
            id={titleId}
            className="mt-4 text-center text-2xl font-bold text-gray-900 dark:text-white sm:text-3xl"
          >
            {courseDone ? "Course Completed!" : "Lesson Complete!"}
          </h2>

          <div
            data-testid="vybe-reveal"
            data-state={showReveal ? "visible" : "hidden"}
            className={`mt-5 flex origin-bottom items-center gap-3 sm:gap-4 transition-[opacity,translate,scale] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${
              showReveal
                ? "translate-y-0 scale-100 opacity-100"
                : "translate-y-4 scale-90 opacity-0"
            }`}
          >
            {showMascot && pose && (
              <img
                src={pose.src}
                width={pose.width}
                height={pose.height}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setPoseImageFailed(true)}
                className="h-24 w-auto shrink-0 select-none object-contain drop-shadow-md sm:h-36 [@media(max-height:560px)]:h-20"
              />
            )}
            <div className="relative min-w-0 flex-1 rounded-3xl bg-amber-600 px-3.5 py-3.5 text-gray-900 shadow-md sm:px-5 sm:py-4">
              {/* The tail: a square half-hidden behind the bubble, its corner pointing at Vybe. */}
              {showMascot && (
                <span
                  aria-hidden="true"
                  className="absolute -left-2 top-1/2 h-5 w-5 -translate-y-1/2 rotate-45 rounded-[4px] bg-amber-600"
                />
              )}
              <p
                id={messageId}
                className="relative break-words text-xl font-extrabold leading-snug sm:text-2xl"
              >
                {message}
              </p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-3 divide-x divide-gray-200 border-t border-gray-200 pt-4 dark:divide-gray-700 dark:border-gray-700">
            <Stat
              label="XP earned"
              value={xp > 0 ? `+${xp}` : xp}
              valueClassName="text-amber-200 dark:text-amber-400"
            />
            <Stat
              label="Course progress"
              value={readPercent(progress)}
              valueClassName="text-azure-400 dark:text-azure-700"
            />
            <Stat
              label="Current streak"
              value={streak}
              valueClassName={
                streak > 0
                  ? "text-rose-400 dark:text-rose-700"
                  : "text-gray-600 dark:text-gray-300"
              }
            />
          </dl>

          {completion.coinsAwarded && (
            <div className="mt-5 flex items-center justify-center gap-3 rounded-xl border border-amber-700 bg-linear-to-r from-amber-900 to-amber-50 px-4 py-3 dark:border-amber-400/40 dark:from-amber-100/50 dark:to-amber-100/20">
              <Coins className="h-8 w-8 shrink-0 text-amber-500" aria-hidden="true" />
              <p className="text-lg font-bold text-amber-200 dark:text-amber-800">
                +{completion.coinsAwarded.amount} Vybe Coins earned!
              </p>
            </div>
          )}

          {/* Shown only when this very request finished a roadmap. */}
          {completion.roadmapsCompleted?.map((roadmap) => (
            <div
              key={roadmap.id}
              className="own-links mt-5 rounded-xl border border-blue-violet-600 bg-blue-violet-900 px-4 py-4 text-center dark:border-blue-violet-300 dark:bg-blue-violet-100"
            >
              <Award
                className="mx-auto mb-1 h-8 w-8 text-blue-violet-400 dark:text-blue-violet-700"
                aria-hidden="true"
              />
              <p className="text-lg font-bold text-blue-violet-200 dark:text-blue-violet-800">
                Roadmap complete!
              </p>
              <p className="mt-0.5 text-sm text-gray-700 dark:text-gray-300">
                You finished {roadmap.title} and earned the{" "}
                <strong>{roadmap.badge.name}</strong> badge.
              </p>
              <Link
                to={`/roadmaps/${roadmap.uuid}`}
                className="mt-2 inline-block text-sm font-semibold text-blue-violet-400 underline dark:text-blue-violet-700"
              >
                View roadmap
              </Link>
            </div>
          ))}

          {courseId && courseDone && (
            <div className="mt-5">
              <CertificateCelebrationAction
                courseId={courseId}
                expectedComplete={!!completion.courseCompleted}
              />
            </div>
          )}
        </div>

        <div className="sticky bottom-0 mt-4 bg-white px-5 pb-5 pt-1 before:pointer-events-none before:absolute before:inset-x-0 before:-top-5 before:h-5 before:bg-linear-to-t before:from-white before:to-transparent dark:bg-gray-900 dark:before:from-gray-900 sm:px-8 sm:pb-7">
          <button
            type="button"
            onClick={onContinue}
            className="min-h-12 w-full transform rounded-xl bg-green-700 px-6 py-3 font-semibold text-white shadow-lg transition-[translate,background-color] hover:-translate-y-0.5 hover:bg-green-800 motion-reduce:transition-none motion-reduce:hover:transform-none"
          >
            {courseDone ? "Finish" : "Continue Learning"}
          </button>
        </div>
      </div>
    </div>
  );
};
