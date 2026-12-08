import { create } from "zustand";
import { persist } from "zustand/middleware";

interface UIState {
  darkMode: boolean;
  lowBandwidthMode: boolean;
  /**
   * Short UI sound effects (the correct-answer fanfare). Separate from lesson
   * audio and video, which it never touches. On by default and saved per
   * device, like the other app settings; devices that saved settings before
   * this existed get the default through persist's merge.
   */
  effectsSoundEnabled: boolean;
  isMobilePanelOpen: boolean;
  currentMiniLessonId: string | null;
  toggleDarkMode: () => void;
  toggleLowBandwidthMode: () => void;
  toggleEffectsSound: () => void;
  toggleMobilePanel: () => void;
  setCurrentMiniLesson: (id: string | null) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      darkMode: false,
      lowBandwidthMode: false,
      effectsSoundEnabled: true,
      isMobilePanelOpen: false,
      currentMiniLessonId: null,
      toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
      toggleLowBandwidthMode: () =>
        set((state) => ({ lowBandwidthMode: !state.lowBandwidthMode })),
      toggleEffectsSound: () =>
        set((state) => ({ effectsSoundEnabled: !state.effectsSoundEnabled })),
      toggleMobilePanel: () =>
        set((state) => ({ isMobilePanelOpen: !state.isMobilePanelOpen })),
      setCurrentMiniLesson: (id) => set({ currentMiniLessonId: id }),
    }),
    {
      name: "edulift-ui-storage",
    }
  )
);
