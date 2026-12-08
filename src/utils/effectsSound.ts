import fanfareUrl from "../assets/sounds/tada-fanfare.mp3";
import { CORRECT_ANSWER_CELEBRATION_MS } from "../constants/correctAnswerCelebrations";

/**
 * The correct-answer celebration cue.
 *
 * The supplied fanfare (src/assets/sounds/tada-fanfare.mp3, kept byte-for-byte
 * as provided) runs 1.78 s; the celebration lasts 1.2 s. Instead of shipping a
 * trimmed copy, a window of it as long as the celebration is played through
 * Web Audio with a gain envelope: start just after the ~0.06 s of leading
 * encoder padding so the hit lands with the phrase, then fade to silence as
 * the overlay exits (the fanfare is already tailing off by then).
 *
 * Web Audio rather than an <audio> element because iOS ignores
 * HTMLMediaElement.volume, so a comfortable level and a clean fade are only
 * possible with a GainNode. It also honours the iPhone silent switch.
 */
export const CORRECT_ANSWER_CUE = {
  offsetSeconds: 0.05,
  durationSeconds: CORRECT_ANSWER_CELEBRATION_MS / 1000,
  fadeInSeconds: 0.01,
  fadeOutSeconds: 0.25,
  /** Source peaks at about -5 dBFS; half gain puts it near -11 dBFS. */
  volume: 0.5,
} as const;

/**
 * If the audio context is still waking up after this long, the phrase is
 * already on screen without it, so the cue is dropped rather than played late.
 */
const MAX_START_DELAY_MS = 150;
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
let decoded: AudioBuffer | null = null;
let decoding: Promise<AudioBuffer | null> | null = null;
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
// key press after a quiz appears, so it's already running when they get an
// answer right.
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
 * Fetches and decodes the fanfare ahead of time (and arms the gesture unlock).
 * Cheap to call repeatedly; does nothing where Web Audio is unavailable. A
 * failed fetch (offline, say) is retried on the next call.
 */
export const prepareCorrectAnswerSound = (): void => {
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

  if (decoded || decoding) return;
  decoding = fetch(fanfareUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    // An OfflineAudioContext decodes without needing a user gesture; the
    // resulting AudioBuffer plays in any context.
    .then((bytes) => new Offline(2, 1, 44100).decodeAudioData(bytes))
    .then((buffer) => {
      decoded = buffer;
      return buffer;
    })
    .catch(() => null)
    .finally(() => {
      decoding = null;
    });
};

/**
 * Plays the cue once and returns a function that stops it (with a short fade
 * so it doesn't click). Starting a cue stops any cue already playing, so cues
 * never overlap. Silently does nothing if the sound isn't decoded yet, Web
 * Audio is missing, or the browser won't let audio start.
 */
export const playCorrectAnswerSound = (): (() => void) => {
  stopActiveCue?.();

  const buffer = decoded;
  const ctx = buffer ? ensureContext() : null;
  if (!buffer || !ctx) return noop;

  const requestedAt = Date.now();
  let stopped = false;
  let source: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;

  const release = () => {
    if (stopActiveCue === stop) stopActiveCue = null;
  };

  const start = () => {
    if (stopped || ctx.state !== "running") return;
    if (Date.now() - requestedAt > MAX_START_DELAY_MS) return;

    try {
      const { offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume } =
        CORRECT_ANSWER_CUE;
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
  decoded = null;
  decoding = null;
};
