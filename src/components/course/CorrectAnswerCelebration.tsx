import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  CORRECT_ANSWER_CELEBRATION_MS,
  correctAnswerFontSize,
  type CorrectAnswerPhrase,
  type CorrectAnswerVariantId,
} from "../../constants/correctAnswerCelebrations";
import { playEffectSound } from "../../utils/effectsSound";

interface CorrectAnswerCelebrationProps {
  phrase: CorrectAnswerPhrase;
  /** Read once on mount: the cue either plays with this celebration or not. */
  playSound: boolean;
  /** Called once, when the celebration finishes or is skipped. */
  onDone: () => void;
}

// White on azure-500 is 3.5:1 and on aquamarine-300 3.8:1, past the 3:1
// large-text minimum with room to spare at this size. Inverted scale:
// amber-100 is the darkest amber (9:1 on amber-500).
const SURFACES: Record<CorrectAnswerVariantId, string> = {
  "you-got-it": "bg-azure-500 text-white",
  "good-job": "bg-aquamarine-300 text-white",
  "killing-it": "bg-blue-violet-500 text-white",
  "yu-get-am": "bg-amber-500 text-amber-100",
};

const renderPhrase = ({ variantId, lines }: CorrectAnswerPhrase): ReactNode => {
  const [first, ...rest] = lines;
  switch (variantId) {
    case "good-job":
      // The first line lands; any later line slides in below it.
      return (
        <>
          <span className="block animate-cheer-land">{first}</span>
          {rest.map((line) => (
            <Fragment key={line}>
              {" "}
              <span className="block animate-cheer-slide-up">{line}</span>
            </Fragment>
          ))}
        </>
      );
    case "killing-it":
      // Later lines carry the warm yellow accent (3.4:1 on blue-violet-500,
      // large text).
      return (
        <>
          <span className="block animate-cheer-pop">{first}</span>
          {rest.map((line) => (
            <Fragment key={line}>
              {" "}
              <span className="block text-amber-500 animate-cheer-slide-up">
                {line}
              </span>
            </Fragment>
          ))}
        </>
      );
    case "yu-get-am":
      return (
        <span className="relative inline-block animate-cheer-pop">
          {lines.join(" ")}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 -bottom-[0.08em] h-[0.12em] rounded-full bg-blue-violet-500 animate-cheer-sweep"
          />
        </span>
      );
    case "you-got-it":
    default:
      return (
        <span className="block animate-cheer-pop">{lines.join(" ")}</span>
      );
  }
};

/**
 * Full-screen, ~1.2 s celebration after a correct quiz answer.
 *
 * - The whole phrase is in the DOM from the first frame. Its entrance is
 *   CSS-only, so with reduced motion it simply shows complete.
 * - It's a modal dialog for its short life. Focus moves into it so Enter,
 *   Space or Escape skip it at once, Tab reaches the visible Skip button, and
 *   focus goes back to where it was afterwards. Its accessible name starts
 *   with "Correct!". The quiz's own written feedback stays on the page too,
 *   so the result never depends on the animation or the sound.
 * - The sound is fire-and-forget. If it's blocked or fails to load, the
 *   visual runs exactly the same.
 */
export const CorrectAnswerCelebration = ({
  phrase,
  playSound,
  onDone,
}: CorrectAnswerCelebrationProps) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const [withSound] = useState(playSound);

  // Latest onDone without making it an effect dependency: a parent re-render
  // passes a new function, and that must not restart the timer or the sound.
  const onDoneRef = useRef(onDone);
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
  });

  const doneRef = useRef(false);
  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current();
  }, []);

  useEffect(() => {
    doneRef.current = false;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current?.focus({ preventScroll: true });

    const stopSound = withSound ? playEffectSound("correct-answer") : undefined;
    const timer = window.setTimeout(finish, CORRECT_ANSWER_CELEBRATION_MS);

    return () => {
      window.clearTimeout(timer);
      stopSound?.();
      if (previous && previous !== document.body && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [finish, withSound]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      // Skip is the only control: keep focus inside the dialog.
      event.preventDefault();
      skipRef.current?.focus({ preventScroll: true });
      return;
    }
    // A held key (e.g. the Enter that submitted the answer) must not skip.
    if (event.repeat) return;
    if (
      event.key === "Escape" ||
      ((event.key === "Enter" || event.key === " ") &&
        event.target === event.currentTarget)
    ) {
      event.preventDefault();
      finish();
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      // The overlay's own animation ends with its exit fade. Once that has
      // played out there's nothing left to see, so finish then rather than
      // leave an invisible layer over the page if the timer runs late. The
      // timer stays the source of truth (reduced motion has no animation).
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) finish();
      }}
      data-testid="correct-answer-celebration"
      data-variant={phrase.variantId}
      className={`fixed inset-0 z-[80] flex items-center justify-center overflow-hidden px-6 outline-none animate-cheer-overlay ${SURFACES[phrase.variantId]}`}
      // Keeps the CSS exit fade in step with the timer above.
      style={{ animationDuration: `${CORRECT_ANSWER_CELEBRATION_MS}ms` }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.28),transparent_62%)]"
      />
      <h2
        id={titleId}
        className="relative max-w-5xl text-balance break-words text-center font-title leading-[0.95] tracking-wide drop-shadow-[0_3px_0_rgba(0,0,0,0.12)]"
        style={{ fontSize: correctAnswerFontSize(phrase) }}
      >
        <span className="sr-only">Correct! </span>
        {renderPhrase(phrase)}
      </h2>
      <button
        ref={skipRef}
        type="button"
        onClick={finish}
        className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] min-h-11 min-w-11 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-gray-900 shadow-lg"
      >
        Skip
      </button>
    </div>
  );
};
