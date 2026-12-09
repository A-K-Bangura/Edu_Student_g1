import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EFFECT_CUES,
  playEffectSound,
  prepareEffectSound,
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
  prepareEffectSound("correct-answer");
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

describe("prepareEffectSound", () => {
  it("does nothing where Web Audio is unavailable (no download)", () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("OfflineAudioContext", undefined);
    prepareEffectSound("correct-answer");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(() => playEffectSound("correct-answer")()).not.toThrow();
  });

  it("downloads and decodes the fanfare once, without creating a live audio context", async () => {
    installWebAudio();
    prepareEffectSound("correct-answer");
    prepareEffectSound("correct-answer");
    await flush();
    prepareEffectSound("correct-answer");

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
    prepareEffectSound("correct-answer");
    await flush();
    expect(() => playEffectSound("correct-answer")).not.toThrow();

    prepareEffectSound("correct-answer");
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

describe("playEffectSound", () => {
  it("is a silent no-op until the fanfare has been decoded", () => {
    installWebAudio();
    const stop = playEffectSound("correct-answer");
    expect(FakeContext.instances).toHaveLength(0);
    expect(stop).not.toThrow();
  });

  it("plays an excerpt as long as the celebration (1.2 s) from just after the leading silence, at half volume, fading in and out", async () => {
    await readyToPlay();
    playEffectSound("correct-answer");
    const ctx = FakeContext.instances[0];
    expect(ctx.sources).toHaveLength(0); // deferred a microtask

    await flush();
    const [source] = ctx.sources;
    const [gain] = ctx.gains;
    const { offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume } =
      EFFECT_CUES["correct-answer"];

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
    const stop = playEffectSound("correct-answer");
    stop();
    await flush();
    expect(FakeContext.instances[0].sources).toHaveLength(0);
  });

  it("stops with a quick fade rather than a click", async () => {
    await readyToPlay();
    const stop = playEffectSound("correct-answer");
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
    playEffectSound("correct-answer");
    await flush();
    const ctx = FakeContext.instances[0];

    playEffectSound("correct-answer");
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

    expect(() => playEffectSound("correct-answer")).not.toThrow();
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

    playEffectSound("correct-answer");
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

    playEffectSound("correct-answer");
    await flush();
    expect(FakeContext.instances[0].sources[0].start).toHaveBeenCalledTimes(1);
  });
});

describe("the lesson-complete applause cue", () => {
  const readyBoth = async () => {
    installWebAudio();
    prepareEffectSound("correct-answer");
    prepareEffectSound("lesson-complete");
    await flush();
  };

  it("downloads and decodes its own recording, separately from the fanfare", async () => {
    installWebAudio();
    prepareEffectSound("lesson-complete");
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/claps/);

    prepareEffectSound("correct-answer");
    prepareEffectSound("lesson-complete"); // already loaded: no second download
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/tada-fanfare/);
    expect(decodeAudioData).toHaveBeenCalledTimes(2);
  });

  it("is silent until its own recording has been decoded, even if the fanfare is ready", async () => {
    installWebAudio();
    prepareEffectSound("correct-answer");
    await flush();
    playEffectSound("lesson-complete");
    await flush();
    expect(FakeContext.instances.flatMap((c) => c.sources)).toHaveLength(0);
  });

  it("plays a 4 s window of the applause, softened at both ends, at a level matched to the fanfare", async () => {
    await readyBoth();
    playEffectSound("lesson-complete");
    await flush();
    const ctx = FakeContext.instances[0];
    const [source] = ctx.sources;
    const [gain] = ctx.gains;
    const { offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume } =
      EFFECT_CUES["lesson-complete"];

    expect([offsetSeconds, durationSeconds, fadeInSeconds, fadeOutSeconds, volume]).toEqual([
      0.05, 4, 0.2, 1, 0.4,
    ]);
    expect(source.start).toHaveBeenCalledWith(10, offsetSeconds, durationSeconds);
    expect(gain.gain.calls).toEqual([
      ["set", 0, 10],
      ["ramp", volume, 10 + fadeInSeconds],
      ["set", volume, 10 + durationSeconds - fadeOutSeconds],
      ["ramp", 0, 10 + durationSeconds],
    ]);
    // Quieter than the fanfare's gain: the applause recording is the louder one.
    expect(volume).toBeLessThan(EFFECT_CUES["correct-answer"].volume);
  });

  it("keeps each window inside its recording (fanfare 1.78 s, applause 13.8 s) with room to fade", () => {
    const fanfare = EFFECT_CUES["correct-answer"];
    const claps = EFFECT_CUES["lesson-complete"];
    expect(fanfare.offsetSeconds + fanfare.durationSeconds).toBeLessThanOrEqual(1.78);
    expect(claps.offsetSeconds + claps.durationSeconds).toBeLessThanOrEqual(13.8);
    for (const cue of [fanfare, claps]) {
      expect(cue.fadeInSeconds + cue.fadeOutSeconds).toBeLessThan(cue.durationSeconds);
    }
  });

  it("never overlaps the fanfare: the later cue stops the earlier one", async () => {
    await readyBoth();
    playEffectSound("correct-answer");
    await flush();
    const ctx = FakeContext.instances[0];

    playEffectSound("lesson-complete");
    expect(ctx.sources[0].stop).toHaveBeenCalledTimes(1);
    await flush();
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].start).toHaveBeenCalledTimes(1);
  });

  it("still starts when the audio context wakes up a little late, unlike the fanfare, but not much later", async () => {
    const wake = async (ms: number, cue: "correct-answer" | "lesson-complete") => {
      resetEffectsSoundForTests();
      FakeContext.instances = [];
      FakeContext.initialState = "suspended";
      let now = 1_000;
      vi.spyOn(Date, "now").mockImplementation(() => now);
      FakeContext.resumeImpl = async (ctx) => {
        now += ms;
        ctx.state = "running";
      };
      await readyBoth();
      playEffectSound(cue);
      await flush();
      const started = FakeContext.instances[0].sources.length > 0;
      vi.restoreAllMocks();
      return started;
    };

    expect(await wake(400, "lesson-complete")).toBe(true);
    expect(await wake(400, "correct-answer")).toBe(false);
    expect(await wake(5_000, "lesson-complete")).toBe(false);
  });
});
