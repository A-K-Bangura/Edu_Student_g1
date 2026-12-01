import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Hand, ChevronsRight, MousePointerClick } from "lucide-react";
import { BottomSheet } from "../common/BottomSheet";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { ButtonGesture, MiniLessonBlock } from "../../types/lesson";

// Round 18 — interactive reveal buttons (docs/BUTTON_BLOCKS_API.md,
// docs/designs/univybe_button_blocks_student_design_guide.md), restyled per
// the "UniVybe mobile lesson gesture board" mockup: one small, playful,
// gesture-shaped control per block instead of a shared purple bar. Gesture
// logic, feedback and the reveal dialog stay in this file; the reveal's own
// rendering is still `MiniLessonRenderer.tsx`'s `renderBlock`, passed in as
// `renderChild` — never a second renderer.

const KNOWN_GESTURES: readonly ButtonGesture[] = [
  "tap",
  "hold",
  "double_tap",
  "slide",
];

const SUPPORTED_REVEAL_TYPES = new Set([
  "text",
  "image",
  "video",
  "embed",
  "document",
  "audio",
]);

// UI-only constants (the backend stores just the gesture name — "Centralise
// them as UI constants on your side", BUTTON_BLOCKS_API.md).
const HOLD_MS = 1000;
const DOUBLE_TAP_WINDOW_MS = 400;
const SLIDE_THRESHOLD = 0.8;
const DRAG_INTENT_PX = 8;
const HANDLE_PX = 48;
const SNAP_MS = 180;
const HINT_DISMISS_MS = 2200;

const getLabel = (block: MiniLessonBlock): string => {
  const raw = block.media_metadata?.label;
  return typeof raw === "string" && raw.trim() ? raw.trim() : "Reveal content";
};

const getGesture = (block: MiniLessonBlock): ButtonGesture => {
  const raw = block.media_metadata?.gesture;
  return typeof raw === "string" &&
    (KNOWN_GESTURES as readonly string[]).includes(raw)
    ? (raw as ButtonGesture)
    : "tap";
};

const GESTURE_DESCRIPTIONS: Record<ButtonGesture, string> = {
  tap: "Tap to reveal.",
  hold: "Press and hold for one second to reveal.",
  double_tap: "Tap twice quickly to reveal.",
  slide: "Slide the handle to the end to reveal.",
};

/**
 * A keyboard Enter/Space (or an assistive-technology "activate") synthesizes
 * a `click` with `detail: 0` — a real pointer/touch click is always >= 1.
 * Per the design guide, keyboard/AT activation of the control always opens
 * the reveal directly, bypassing hold/double-tap/slide; an ordinary pointer
 * click must not.
 */
const isRealPointerClick = (event: { detail: number }) => event.detail > 0;

/**
 * Best-effort: keeps the hold/slide gesture tracking the pointer even if it
 * leaves the control's box mid-press. Guarded because jsdom (and some older
 * browsers) don't implement pointer capture at all — the gesture still works
 * without it, just less robust to the pointer wandering off the control.
 */
const trySetPointerCapture = (el: Element, pointerId: number) => {
  try {
    (el as Element & { setPointerCapture?: (id: number) => void }).setPointerCapture?.(
      pointerId
    );
  } catch {
    // Not supported here — nothing to clean up.
  }
};

const FOCUS_RING_CLASS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gray-900 dark:focus-visible:outline-white";

/** A small, anchored coaching bubble for a gesture that fell short. */
const HintBubble = ({ text }: { text: string }) => (
  <div
    role="status"
    className="pointer-events-none absolute -top-3 left-1/2 w-max max-w-[min(14rem,85vw)] -translate-x-1/2 -translate-y-full rounded-2xl bg-gray-900 px-3 py-2 text-center text-xs font-semibold leading-snug text-white shadow-lg dark:bg-white dark:text-gray-900"
  >
    {text}
    <span
      aria-hidden
      className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-8 border-transparent border-t-gray-900 dark:border-t-white"
    />
  </div>
);

interface GestureProps {
  labelId: string;
  descriptionId: string;
  onOpen: () => void;
  onHint: (text: string) => void;
}

const TapControl = ({ labelId, descriptionId, onOpen }: GestureProps) => {
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [pressed, setPressed] = useState(false);
  const release = () => setPressed(false);

  return (
    <button
      type="button"
      data-no-swipe
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      onClick={onOpen}
      onPointerDown={() => setPressed(true)}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      className={`flex h-20 w-20 items-center justify-center rounded-full bg-[#3A86FF] text-white ${
        prefersReducedMotion ? "" : "transition-transform duration-100"
      } ${pressed ? "translate-y-[3px] shadow-[0_2px_0_0_#1E63D6]" : "shadow-[0_6px_0_0_#1E63D6]"} ${FOCUS_RING_CLASS}`}
    >
      <MousePointerClick className="h-8 w-8" aria-hidden />
    </button>
  );
};

const HOLD_RING_RADIUS = 44;
const HOLD_RING_CIRCUMFERENCE = 2 * Math.PI * HOLD_RING_RADIUS;

const HoldRing = ({ progress }: { progress: number }) => (
  <svg viewBox="0 0 96 96" className="pointer-events-none absolute inset-0 h-24 w-24 -rotate-90" aria-hidden>
    <circle
      cx="48"
      cy="48"
      r={HOLD_RING_RADIUS}
      strokeWidth="6"
      fill="none"
      className="stroke-black/10 dark:stroke-white/15"
    />
    <circle
      cx="48"
      cy="48"
      r={HOLD_RING_RADIUS}
      strokeWidth="6"
      fill="none"
      strokeLinecap="round"
      stroke="#8338EC"
      strokeDasharray={HOLD_RING_CIRCUMFERENCE}
      strokeDashoffset={HOLD_RING_CIRCUMFERENCE * (1 - progress)}
    />
  </svg>
);

const HoldControl = ({ labelId, descriptionId, onOpen, onHint }: GestureProps) => {
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [progress, setProgress] = useState(0);
  const pointerIdRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const intervalRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const stopTicking = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const cancel = useCallback(() => {
    stopTicking();
    pointerIdRef.current = null;
    setProgress(0);
  }, []);

  // A ~60fps interval, not requestAnimationFrame: elapsed time is measured
  // against `performance.now()` either way (so a dropped/delayed tick never
  // slows the real threshold down), and this way the gesture is driven by
  // the same timer primitives as the rest of this codebase (see
  // useSwipeTabs's settle animation) rather than a second mechanism.
  const tick = useCallback(() => {
    const elapsed = performance.now() - startRef.current;
    const ratio = Math.min(1, elapsed / HOLD_MS);
    if (ratio >= 1) {
      stopTicking();
      pointerIdRef.current = null;
      completedRef.current = true;
      setProgress(0);
      onOpen();
      return;
    }
    // Reduced motion: jump in visible steps rather than a continuous sweep —
    // still "useful" progress feedback, just not a smooth animation.
    setProgress(prefersReducedMotion ? Math.floor(ratio * 10) / 10 : ratio);
  }, [onOpen, prefersReducedMotion]);

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== null) return; // ignore a second simultaneous pointer
    if (event.pointerType === "mouse" && event.button !== 0) return;
    completedRef.current = false;
    pointerIdRef.current = event.pointerId;
    startRef.current = performance.now();
    setProgress(0);
    trySetPointerCapture(event.currentTarget, event.pointerId);
    intervalRef.current = window.setInterval(tick, 16);
  };

  // A deliberate release while still over the control: if it didn't reach
  // the threshold, that's exactly the "quick tap on Hold" case — coach it.
  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    cancel();
    if (!completedRef.current) onHint("Press and hold");
  };

  // The pointer wandered off or the browser reclaimed it (e.g. a page
  // scroll) — stay silent, this isn't a deliberate "fell short" attempt.
  const handleAbandon = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current === event.pointerId) cancel();
  };

  const handleClick = (event: React.MouseEvent) => {
    if (!isRealPointerClick(event)) onOpen(); // keyboard/AT bypass
  };

  useEffect(() => stopTicking, []);

  const isHolding = progress > 0;

  return (
    <div className="relative h-24 w-24">
      {isHolding && <HoldRing progress={progress} />}
      <button
        type="button"
        data-no-swipe
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handleAbandon}
        onLostPointerCapture={handleAbandon}
        onPointerLeave={handleAbandon}
        className={`absolute inset-2 flex h-20 w-20 items-center justify-center rounded-full bg-[#FFBE0B] text-[#3A2508] shadow-[0_6px_0_0_#D99A00] ${
          prefersReducedMotion ? "" : "transition-transform duration-100"
        } ${isHolding ? "translate-y-[2px] shadow-[0_3px_0_0_#D99A00]" : ""} ${FOCUS_RING_CLASS}`}
      >
        <Hand className="h-8 w-8" aria-hidden />
      </button>
    </div>
  );
};

const DoubleTapControl = ({ labelId, descriptionId, onOpen, onHint }: GestureProps) => {
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [armed, setArmed] = useState(false);
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handleClick = (event: React.MouseEvent) => {
    if (!isRealPointerClick(event)) {
      clearTimer();
      setArmed(false);
      onOpen(); // keyboard/AT bypass
      return;
    }
    if (armed) {
      clearTimer();
      setArmed(false);
      onOpen();
      return;
    }
    setArmed(true);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setArmed(false);
      onHint("Tap twice quickly");
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const release = () => setPressed(false);

  return (
    <button
      type="button"
      data-no-swipe
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      onClick={handleClick}
      onPointerDown={() => setPressed(true)}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      className={`flex h-20 w-20 items-center justify-center rounded-2xl bg-[#FF006E] text-white ${
        prefersReducedMotion ? "" : "transition-transform duration-100"
      } ${pressed ? "translate-y-[3px] shadow-[0_2px_0_0_#C40057]" : "shadow-[0_6px_0_0_#C40057]"} ${FOCUS_RING_CLASS}`}
    >
      <span className="flex items-center gap-2" aria-hidden>
        <span
          className={`h-3.5 w-3.5 rounded-full border-2 border-white ${
            prefersReducedMotion ? "" : "transition-colors duration-150"
          } ${armed ? "bg-white" : "bg-transparent"}`}
        />
        <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-transparent" />
      </span>
    </button>
  );
};

const SlideControl = ({ labelId, descriptionId, onOpen, onHint }: GestureProps) => {
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const stateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    intent: "pending" | "horizontal" | "vertical";
    usableWidth: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    intent: "pending",
    usableWidth: 1,
    moved: false,
  });

  const resetToStart = useCallback(() => {
    stateRef.current.pointerId = null;
    stateRef.current.intent = "pending";
    stateRef.current.moved = false;
    setDragging(false);
    setProgress(0);
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (stateRef.current.pointerId !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    stateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      intent: "pending",
      usableWidth: Math.max(1, event.currentTarget.offsetWidth - HANDLE_PX),
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (stateRef.current.pointerId !== event.pointerId) return;
    const dx = event.clientX - stateRef.current.startX;
    const dy = event.clientY - stateRef.current.startY;

    if (stateRef.current.intent === "pending") {
      if (Math.abs(dx) < DRAG_INTENT_PX && Math.abs(dy) < DRAG_INTENT_PX) return;
      stateRef.current.moved = true;
      if (Math.abs(dy) > Math.abs(dx)) {
        // Vertical intent — this is a page scroll, not a slide. Leave it alone.
        stateRef.current.intent = "vertical";
        return;
      }
      stateRef.current.intent = "horizontal";
      trySetPointerCapture(event.currentTarget, event.pointerId);
      setDragging(true);
    }

    if (stateRef.current.intent !== "horizontal") return;
    event.preventDefault();

    const next = Math.min(1, Math.max(0, dx / stateRef.current.usableWidth));
    if (next >= SLIDE_THRESHOLD) {
      stateRef.current.pointerId = null;
      stateRef.current.intent = "pending";
      setDragging(false);
      setProgress(0);
      onOpen();
      return;
    }
    setProgress(next);
  };

  // A genuine end to the gesture (lifted the finger/button, or the browser
  // cancelled it): tell the student what to do differently, unless they
  // never actually dragged anywhere — nothing to coach there beyond a tap.
  const endDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (stateRef.current.pointerId !== event.pointerId) return;
    const { intent, moved } = stateRef.current;
    resetToStart();
    if (intent === "horizontal") {
      onHint("Slide a little further");
    } else if (!moved) {
      onHint("Drag the handle");
    }
    // Vertical intent: this was a page scroll — stay silent.
  };

  // No pointer capture is held until horizontal intent is confirmed, so a
  // scroll can carry the pointer off the control before any pointerup
  // arrives here. Reset quietly so the next gesture isn't blocked.
  const handlePointerLeave = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (stateRef.current.pointerId !== event.pointerId) return;
    if (stateRef.current.intent !== "horizontal") resetToStart();
  };

  const handleClick = (event: React.MouseEvent) => {
    if (!isRealPointerClick(event)) onOpen(); // keyboard/AT bypass
  };

  useEffect(() => resetToStart, [resetToStart]);

  // Both read from the same `(100% - HANDLE_PX)` travel distance that
  // `usableWidth` (handlePointerDown) uses to turn pointer `dx` into
  // `progress` — any mismatch here makes the fill/handle drift out of sync
  // with each other and with where the pointer actually is.
  const travel = `(100% - ${HANDLE_PX}px)`;
  const fillWidth = `calc(${HANDLE_PX / 2}px + ${travel} * ${progress})`;
  const handleLeft = `calc(${travel} * ${progress})`;
  const markerLeft = `calc(${travel} * ${SLIDE_THRESHOLD} + ${HANDLE_PX / 2}px)`;
  // "none" must stand alone — `transition: width none` is invalid, and a
  // browser rejects an invalid shorthand by silently keeping whatever value
  // was already set, which during a drag meant the 180ms snap-back easing
  // never actually turned off, so the handle visibly lagged the pointer.
  const noTransition = dragging || prefersReducedMotion;

  return (
    <button
      type="button"
      data-no-swipe
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={handlePointerLeave}
      onLostPointerCapture={resetToStart}
      style={{ touchAction: "pan-y" }}
      className={`relative flex h-16 w-full items-center overflow-hidden rounded-full bg-gray-100 shadow-inner dark:bg-gray-800 ${FOCUS_RING_CLASS}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 bg-[#00F5D4]"
        style={{ width: fillWidth, transition: noTransition ? "none" : `width ${SNAP_MS}ms ease-out` }}
      />
      {/* Marks where the slide actually succeeds (SLIDE_THRESHOLD), not just
          the end of the track, so "reaching the marker" and "opening the
          reveal" are the same moment. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-gray-400 dark:border-gray-500"
        style={{ left: markerLeft }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white text-gray-900 shadow-md"
        style={{ left: handleLeft, transition: noTransition ? "none" : `left ${SNAP_MS}ms ease-out` }}
      >
        <ChevronsRight className="h-5 w-5" aria-hidden />
      </span>
    </button>
  );
};

const GestureControl = ({
  gesture,
  ...props
}: GestureProps & { gesture: ButtonGesture }) => {
  switch (gesture) {
    case "hold":
      return <HoldControl {...props} />;
    case "double_tap":
      return <DoubleTapControl {...props} />;
    case "slide":
      return <SlideControl {...props} />;
    default:
      return <TapControl {...props} />;
  }
};

const WIDE_REVEAL_TYPES = new Set(["image", "video", "embed", "document"]);

export const ButtonBlock = ({
  block,
  renderChild,
}: {
  block: MiniLessonBlock;
  renderChild: (block: MiniLessonBlock) => ReactNode;
}): ReactElement => {
  const reveal = block.reveal_block;
  // Missing, unsupported, or (invalid, but defend anyway) a nested button.
  const unavailable =
    !reveal ||
    reveal.content_type === "button" ||
    !SUPPORTED_REVEAL_TYPES.has(reveal.content_type);

  const [isOpen, setIsOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const labelId = useId();
  const descriptionId = useId();

  const clearHintTimer = () => {
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  };

  const showHint = useCallback((text: string) => {
    clearHintTimer();
    setHint(text);
    hintTimerRef.current = window.setTimeout(() => setHint(null), HINT_DISMISS_MS);
  }, []);

  useEffect(() => clearHintTimer, []);

  const open = useCallback(() => {
    clearHintTimer();
    setHint(null);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  if (unavailable) {
    return (
      <p className="rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
        This reveal is unavailable.
      </p>
    );
  }

  const label = getLabel(block);
  const gesture = getGesture(block);

  return (
    <div data-no-swipe className="flex flex-col items-center gap-4 py-2 text-center">
      <p id={labelId} className="max-w-xs text-base font-bold text-gray-900 dark:text-white">
        {label}
      </p>
      <p id={descriptionId} className="sr-only">
        {GESTURE_DESCRIPTIONS[gesture]}
      </p>
      <div className="relative flex w-full max-w-[300px] justify-center">
        {hint && <HintBubble text={hint} />}
        <GestureControl
          gesture={gesture}
          labelId={labelId}
          descriptionId={descriptionId}
          onOpen={open}
          onHint={showHint}
        />
      </div>

      <BottomSheet
        open={isOpen}
        onClose={close}
        title={label}
        maxWidthClassName={
          WIDE_REVEAL_TYPES.has(reveal.content_type) ? "sm:max-w-2xl" : "sm:max-w-xl"
        }
      >
        <div aria-hidden className="mb-4 h-1 w-12 rounded-full bg-amber-500" />
        {renderChild(reveal)}
      </BottomSheet>
    </div>
  );
};
