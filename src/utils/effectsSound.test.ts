import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CORRECT_ANSWER_CUE,
  playCorrectAnswerSound,
  prepareCorrectAnswerSound,
  resetEffectsSoundForTests,
} from "./effectsSound";

// --- A minimal fake of the Web Audio pieces the cue uses (jsdom has none). ---

type ParamCall = [string, ...number[]];

class FakeParam {
  calls: ParamCall[] = [];
  value = 0;
  setValueAtTime(v: number, t: number) {
    this.calls.push(["set", v, t]);
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.calls.push(["ramp", v, t]);
  }
  cancelScheduledValues(t: number) {
    this.calls.push(["cancel", t]);
  }
}

class FakeGain {
  gain = new FakeParam();
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeSource {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class FakeContext {
  static instances: FakeContext[] = [];
  static initialState: AudioContextState = "running";
  static resumeImpl: (ctx: FakeContext) => Promise<void> = () =>
    Promise.resolve();

  state: AudioContextState = FakeContext.initialState;
  currentTime = 10;
  destination = { kind: "destination" };
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  resume = vi.fn(() => FakeContext.resumeImpl(this));

  constructor() {
    FakeContext.instances.push(this);
  }
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
}

const decodeAudioData = vi.fn(async () => ({ duration: 1.78 }));
class FakeOfflineContext {
  static args: number[][] = [];
  constructor(...args: number[]) {
    FakeOfflineContext.args.push(args);
  }
  decodeAudioData = decodeAudioData;
}

const fetchMock = vi.fn();
const okResponse = () => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => new ArrayBuffer(8),
});

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const installWebAudio = () => {
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("OfflineAudioContext", FakeOfflineContext);
};

const readyToPlay = async () => {
  installWebAudio();
  prepareCorrectAnswerSound();
  await flush();
};

beforeEach(() => {
  resetEffectsSoundForTests();
  FakeContext.instances = [];
  FakeContext.initialState = "running";
  FakeContext.resumeImpl = () => Promise.resolve();
  FakeOfflineContext.args = [];
  decodeAudioData.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => okResponse());
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  resetEffectsSoundForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("prepareCorrectAnswerSound", () => {
  it("does nothing where Web Audio is unavailable (no download)", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("OfflineAudioContext", undefined);
    prepareCorrectAnswerSound();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(() => playCorrectAnswerSound()()).not.toThrow();
  });

  it("downloads and decodes the fanfare once, without creating a live audio context", async () => {
    installWebAudio();
    prepareCorrectAnswerSound();
    prepareCorrectAnswerSound();
    await flush();
    prepareCorrectAnswerSound();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/tada-fanfare/);
    expect(decodeAudioData).toHaveBeenCalledTimes(1);
    expect(FakeOfflineContext.args).toEqual([[2, 1, 44100]]);
    // Only a user gesture or an actual cue creates the real context.
    expect(FakeContext.instances).toHaveLength(0);
  });

  it("tries the download again later if it failed (e.g. offline)", async () => {
    installWebAudio();
    fetchMock.mockImplementationOnce(async () => ({
      ok: false,
      status: 503,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    prepareCorrectAnswerSound();
    await flush();
    expect(playCorrectAnswerSound).not.toThrow();

    prepareCorrectAnswerSound();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeAudioData).toHaveBeenCalledTimes(1);
  });

  it("wakes the audio context on the student's next tap and stops listening once it runs", async () => {
    FakeContext.initialState = "suspended";
    FakeContext.resumeImpl = async (ctx) => {
      ctx.state = "running";
    };
    await readyToPlay();

    window.dispatchEvent(new Event("pointerdown"));
    await flush();
    expect(FakeContext.instances).toHaveLength(1);
    expect(FakeContext.instances[0].resume).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("keydown"));
    await flush();
    expect(FakeContext.instances).toHaveLength(1);
    expect(FakeContext.instances[0].resume).toHaveBeenCalledTimes(1);
  });
});

describe("playCorrectAnswerSound", () => {
  it("is a silent no-op until the fanfare has been decoded", () => {
    installWebAudio();
    const stop = playCorrectAnswerSound();
    expect(FakeContext.instances).toHaveLength(0);
    expect(stop).not.toThrow();
  });

  it("plays an excerpt as long as the celebration (1.2 s) from just after the leading silence, at half volume, fading in and out", async () => {
    await readyToPlay();
    playCorrectAnswerSound();
    const ctx = FakeContext.instances[0];
    expect(ctx.sources).toHaveLength(0); // deferred a microtask

    await flush();
    const [source] = ctx.sources;
    const [gain] = ctx.gains;
    const { offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume } =
      CORRECT_ANSWER_CUE;

    expect(source.start).toHaveBeenCalledWith(10, offsetSeconds, durationSeconds);
    expect(offsetSeconds).toBe(0.05);
    expect(durationSeconds).toBe(1.2);
    expect(volume).toBe(0.5);
    expect(gain.gain.calls).toEqual([
      ["set", 0, 10],
      ["ramp", volume, 10 + fadeInSeconds],
      ["set", volume, 10 + durationSeconds - fadeOutSeconds],
      ["ramp", 0, 10 + durationSeconds],
    ]);
    expect(source.connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
  });

  it("never starts a cue that was stopped straight away (StrictMode's mount → unmount → mount)", async () => {
    await readyToPlay();
    const stop = playCorrectAnswerSound();
    stop();
    await flush();
    expect(FakeContext.instances[0].sources).toHaveLength(0);
  });

  it("stops with a quick fade rather than a click", async () => {
    await readyToPlay();
    const stop = playCorrectAnswerSound();
    await flush();
    const ctx = FakeContext.instances[0];
    const [source] = ctx.sources;
    const [gain] = ctx.gains;
    ctx.currentTime = 10.3;
    gain.gain.calls = [];

    stop();
    expect(gain.gain.calls[0]).toEqual(["cancel", 10.3]);
    expect(gain.gain.calls.at(-1)).toEqual(["ramp", 0, 10.33]);
    expect(source.stop).toHaveBeenCalledTimes(1);
    expect(source.stop.mock.calls[0][0]).toBeCloseTo(10.335, 5);

    stop(); // idempotent
    expect(source.stop).toHaveBeenCalledTimes(1);
  });

  it("never overlaps: starting a cue stops the one still playing", async () => {
    await readyToPlay();
    playCorrectAnswerSound();
    await flush();
    const ctx = FakeContext.instances[0];

    playCorrectAnswerSound();
    expect(ctx.sources[0].stop).toHaveBeenCalledTimes(1);
    await flush();
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].start).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the browser won't let audio start", async () => {
    FakeContext.initialState = "suspended";
    FakeContext.resumeImpl = () =>
      Promise.reject(new DOMException("blocked", "NotAllowedError"));
    await readyToPlay();

    expect(() => playCorrectAnswerSound()).not.toThrow();
    await flush();
    const ctx = FakeContext.instances[0];
    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.sources).toHaveLength(0);
  });

  it("drops the cue if the audio context only wakes up after the phrase is already showing", async () => {
    FakeContext.initialState = "suspended";
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    FakeContext.resumeImpl = async (ctx) => {
      now += 400; // well past the 150 ms grace
      ctx.state = "running";
    };
    await readyToPlay();

    playCorrectAnswerSound();
    await flush();
    expect(FakeContext.instances[0].sources).toHaveLength(0);
  });

  it("still plays if the audio context wakes up promptly", async () => {
    FakeContext.initialState = "suspended";
    let now = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    FakeContext.resumeImpl = async (ctx) => {
      now += 20;
      ctx.state = "running";
    };
    await readyToPlay();

    playCorrectAnswerSound();
    await flush();
    expect(FakeContext.instances[0].sources[0].start).toHaveBeenCalledTimes(1);
  });
});
