import { afterEach, describe, expect, it } from "vitest";
import { useUIStore } from "./uiStore";

const STORAGE_KEY = "edulift-ui-storage";

afterEach(() => {
  localStorage.clear();
  useUIStore.setState(useUIStore.getInitialState(), true);
});

describe("uiStore — effects sound", () => {
  it("is on by default", () => {
    expect(useUIStore.getInitialState().effectsSoundEnabled).toBe(true);
  });

  it("is on for a device with no saved settings", async () => {
    localStorage.clear();
    await useUIStore.persist.rehydrate();
    expect(useUIStore.getState().effectsSoundEnabled).toBe(true);
  });

  it("is on for a device whose settings were saved before this setting existed, and keeps the rest", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { darkMode: true, lowBandwidthMode: true },
        version: 0,
      })
    );
    await useUIStore.persist.rehydrate();

    const state = useUIStore.getState();
    expect(state.effectsSoundEnabled).toBe(true);
    expect(state.darkMode).toBe(true);
    expect(state.lowBandwidthMode).toBe(true);
  });

  it("remembers a student turning it off, and back on", async () => {
    useUIStore.getState().toggleEffectsSound();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).state.effectsSoundEnabled).toBe(false);

    await useUIStore.persist.rehydrate();
    expect(useUIStore.getState().effectsSoundEnabled).toBe(false);

    useUIStore.getState().toggleEffectsSound();
    await useUIStore.persist.rehydrate();
    expect(useUIStore.getState().effectsSoundEnabled).toBe(true);
  });
});
