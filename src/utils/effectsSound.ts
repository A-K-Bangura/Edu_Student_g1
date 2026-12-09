import fanfareUrl from "../assets/sounds/tada-fanfare.mp3";
import clapsUrl from "../assets/sounds/claps.mp3";
import { CORRECT_ANSWER_CELEBRATION_MS } from "../constants/correctAnswerCelebrations";

/**
 * Short UI sound effects. Each cue is a window of a supplied recording, kept
 * byte-for-byte as provided in src/assets/sounds/, played through Web Audio
 * with a gain envelope instead of shipping trimmed copies.
 *
 * Web Audio rather than an <audio> element because iOS ignores
 * HTMLMediaElement.volume, so a comfortable level and a clean fade are only
 * possible with a GainNode. It also honours the iPhone silent switch.
 */
export type EffectCue = "correct-answer" | "lesson-complete";

interface CueSpec {
  url: string;
  /** Where in the recording the window starts. */
  offsetSeconds: number;
  /** How long the window plays (and so when its fade-out ends). */
  durationSeconds: number;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  /** Gain, 0–1. */
  volume: number;
  /**
   * If the audio context is still waking up after this long the cue is
   * dropped rather than played late (and, if the browser only unblocks audio
   * much later, never played over whatever the student is doing by then).
   */
  maxStartDelayMs: number;
}

export const EFFECT_CUES: Record<EffectCue, CueSpec> = {
  // tada-fanfare.mp3 runs 1.78 s with ~0.06 s of leading encoder padding. The
  // window is as long as the 1.2 s correct-answer celebration, starting just
  // after the padding so the hit lands with the phrase; the fanfare is already
  // tailing off by the time it fades. The source peaks near -5 dBFS, so half
  // gain puts it near -11 dBFS. The phrase is already on screen, so a cue
  // that is more than 150 ms late is skipped.
  "correct-answer": {
    url: fanfareUrl,
    offsetSeconds: 0.05,
    durationSeconds: CORRECT_ANSWER_CELEBRATION_MS / 1000,
    fadeInSeconds: 0.01,
    fadeOutSeconds: 0.25,
    volume: 0.5,
    maxStartDelayMs: 150,
  },
  // claps.mp3 is 13.8 s of applause that starts at full level (no build-up),
  // steady for about 3.5 s and much louder than the fanfare (RMS 0.18, peak
  // -3 dBFS). The completion modal stays until the student taps Continue, so
  // this plays a 4 s window with a quick fade-in (to soften the abrupt start)
  // and a long fade-out, at a gain that matches the fanfare's loudness. The
  // modal is on screen for good, so a late start is still worth having.
  "lesson-complete": {
    url: clapsUrl,
    offsetSeconds: 0.05,
    durationSeconds: 4,
    fadeInSeconds: 0.2,
    fadeOutSeconds: 1,
    volume: 0.4,
    maxStartDelayMs: 1000,
  },
};

const STOP_FADE_SECONDS = 0.03;

type AudioContextCtor = new () => AudioContext;
type OfflineAudioContextCtor = new (
  channels: number,
  length: number,
  sampleRate: number
) => OfflineAudioContext;

const getAudioContextCtor = (): AudioContextCtor | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
};

const getOfflineAudioContextCtor = (): OfflineAudioContextCtor | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    OfflineAudioContext?: OfflineAudioContextCtor;
    webkitOfflineAudioContext?: OfflineAudioContextCtor;
  };
  return w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
};

let context: AudioContext | null = null;
const decoded = new Map<EffectCue, AudioBuffer>();
const decoding = new Map<EffectCue, Promise<AudioBuffer | null>>();
let stopActiveCue: (() => void) | null = null;
let unlockInstalled = false;

const noop = () => {};

/** Created lazily, from a user gesture or a cue, so no autoplay warning. */
const ensureContext = (): AudioContext | null => {
  if (context) return context;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
};

const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;

const removeUnlockListeners = () => {
  UNLOCK_EVENTS.forEach((type) =>
    window.removeEventListener(type, unlockFromGesture, true)
  );
  unlockInstalled = false;
};

// Some browsers (older WebKit in particular) only let an AudioContext start
// inside a real user-gesture handler. Wake it on the student's first tap or
// key press once a lesson is open, so it's already running when a celebration
// or the completion modal wants to play.
function unlockFromGesture() {
  const ctx = ensureContext();
  if (!ctx) {
    removeUnlockListeners();
    return;
  }
  if (ctx.state === "running") {
    removeUnlockListeners();
    return;
  }
  ctx
    .resume()
    .then(() => {
      if (ctx.state === "running") removeUnlockListeners();
    })
    .catch(noop);
}

/**
 * Fetches and decodes a cue's recording ahead of time (and arms the gesture
 * unlock). Cheap to call repeatedly; does nothing where Web Audio is
 * unavailable. A failed fetch (offline, say) is retried on the next call.
 */
export const prepareEffectSound = (cue: EffectCue): void => {
  const Offline = getOfflineAudioContextCtor();
  if (!getAudioContextCtor() || !Offline) return;

  if (!unlockInstalled && !(context && context.state === "running")) {
    UNLOCK_EVENTS.forEach((type) =>
      window.addEventListener(type, unlockFromGesture, {
        capture: true,
        passive: true,
      })
    );
    unlockInstalled = true;
  }

  if (decoded.has(cue) || decoding.has(cue)) return;
  decoding.set(
    cue,
    fetch(EFFECT_CUES[cue].url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      // An OfflineAudioContext decodes without needing a user gesture; the
      // resulting AudioBuffer plays in any context.
      .then((bytes) => new Offline(2, 1, 44100).decodeAudioData(bytes))
      .then((buffer) => {
        decoded.set(cue, buffer);
        return buffer;
      })
      .catch(() => null)
      .finally(() => {
        decoding.delete(cue);
      })
  );
};

/**
 * Plays a cue once and returns a function that stops it (with a short fade so
 * it doesn't click). Starting a cue stops any cue already playing, so cues
 * never overlap. Silently does nothing if the sound isn't decoded yet, Web
 * Audio is missing, or the browser won't let audio start.
 */
export const playEffectSound = (cue: EffectCue): (() => void) => {
  stopActiveCue?.();

  const buffer = decoded.get(cue);
  const ctx = buffer ? ensureContext() : null;
  if (!buffer || !ctx) return noop;

  const spec = EFFECT_CUES[cue];
  const requestedAt = Date.now();
  let stopped = false;
  let source: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;

  const release = () => {
    if (stopActiveCue === stop) stopActiveCue = null;
  };

  const start = () => {
    if (stopped || ctx.state !== "running") return;
    if (Date.now() - requestedAt > spec.maxStartDelayMs) return;

    try {
      const { offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume } =
        spec;
      const t0 = ctx.currentTime;
      gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + fadeInSeconds);
      gain.gain.setValueAtTime(volume, t0 + durationSeconds - fadeOutSeconds);
      gain.gain.linearRampToValueAtTime(0, t0 + durationSeconds);
      gain.connect(ctx.destination);

      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      const playing = source;
      const output = gain;
      playing.onended = () => {
        playing.disconnect();
        output.disconnect();
        if (!stopped) {
          stopped = true;
          release();
        }
      };
      playing.start(t0, offsetSeconds, durationSeconds);
    } catch {
      // A browser that rejects the graph just stays silent.
      stopped = true;
      release();
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    release();
    if (!source || !gain) return;
    try {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + STOP_FADE_SECONDS);
      source.stop(now + STOP_FADE_SECONDS + 0.005);
    } catch {
      // Already stopped.
    }
  };

  stopActiveCue = stop;

  if (ctx.state === "running") {
    // Deferred a microtask so an immediate stop (React StrictMode's
    // mount → unmount → mount in development) cancels cleanly instead of
    // letting a sliver of the first cue through.
    queueMicrotask(start);
  } else {
    ctx.resume().then(start, noop);
  }

  return stop;
};

/** Test-only: drop all module state so each test starts clean. */
export const resetEffectsSoundForTests = (): void => {
  stopActiveCue = null;
  if (unlockInstalled) removeUnlockListeners();
  context = null;
  decoded.clear();
  decoding.clear();
};
