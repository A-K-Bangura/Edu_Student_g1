import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  CORRECT_ANSWER_CELEBRATION_MS,
  CORRECT_ANSWER_VARIANTS,
  type CorrectAnswerPhrase,
  type CorrectAnswerVariantId,
} from "../../constants/correctAnswerCelebrations";

const stopSound = vi.fn();
vi.mock("../../utils/effectsSound", () => ({
  playEffectSound: vi.fn(() => stopSound),
}));

import { playEffectSound } from "../../utils/effectsSound";
import { CorrectAnswerCelebration } from "./CorrectAnswerCelebration";

const ALL_PHRASES = CORRECT_ANSWER_VARIANTS.flatMap((v) => v.phrases);

/** A look's first phrase (the original one), or the phrase with this text. */
const phraseOf = (idOrText: CorrectAnswerVariantId | string): CorrectAnswerPhrase =>
  CORRECT_ANSWER_VARIANTS.find((v) => v.id === idOrText)?.phrases[0] ??
  ALL_PHRASES.find((p) => p.text === idOrText)!;

const renderCelebration = ({
  id = "you-got-it" as CorrectAnswerVariantId | string,
  playSound = false,
  onDone = vi.fn(),
} = {}) => {
  const utils = render(
    <>
      <button type="button">Submit Quiz</button>
      <CorrectAnswerCelebration
        phrase={phraseOf(id)}
        playSound={playSound}
        onDone={onDone}
      />
    </>
  );
  return { ...utils, onDone };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playEffectSound).mockClear();
  stopSound.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CorrectAnswerCelebration — content", () => {
  it.each(ALL_PHRASES.map((p) => [p.text, p.variantId]))(
    "“%s” (%s): is a modal dialog named “Correct!” plus that phrase alone, all present from the first frame",
    (text) => {
      renderCelebration({ id: text });
      const dialog = screen.getByRole("dialog", { name: `Correct! ${text}` });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      // No JS-driven reveal: every line is already in the DOM, so with
      // reduced motion (CSS animations off) the phrase shows complete.
      expect(dialog.querySelector("h2")).toHaveTextContent(`Correct! ${text}`, {
        normalizeWhitespace: true,
      });
      // Only this phrase: no other phrase's text rides along.
      for (const other of ALL_PHRASES.filter((p) => p.text !== text)) {
        for (const line of other.lines) {
          if (!text.includes(line)) {
            expect(dialog).not.toHaveTextContent(line);
          }
        }
      }
    }
  );

  it("runs its CSS animation for exactly as long as its timer", () => {
    renderCelebration();
    expect(screen.getByTestId("correct-answer-celebration").style.animationDuration).toBe(
      `${CORRECT_ANSWER_CELEBRATION_MS}ms`
    );
  });

  it("gives single-line phrases their look's background and entrance too", () => {
    const look = (text: string) => {
      const { unmount } = renderCelebration({ id: text });
      const dialog = screen.getByTestId("correct-answer-celebration");
      const result = [
        dialog.dataset.variant,
        [...dialog.querySelectorAll('[class*="animate-cheer-"]')].map(
          (el) => el.className.match(/animate-cheer-[a-z-]+/)?.[0]
        ),
      ];
      unmount();
      return result;
    };
    expect(look("Salute!")).toEqual(["good-job", ["animate-cheer-land"]]);
    expect(look("U too good!")).toEqual(["killing-it", ["animate-cheer-pop"]]);
    expect(look("Baddest!")).toEqual(["yu-get-am", ["animate-cheer-pop", "animate-cheer-sweep"]]);
    expect(look("Bra na Bra")).toEqual(["you-got-it", ["animate-cheer-pop"]]);
  });

  it("gives each look its own background and its own entrance", () => {
    const looks = CORRECT_ANSWER_VARIANTS.map((v) => {
      const { unmount } = renderCelebration({ id: v.id });
      const dialog = screen.getByTestId("correct-answer-celebration");
      const look = {
        id: v.id,
        surface: dialog.className.match(/bg-[a-z-]+-\d00/)?.[0],
        motion: [...dialog.querySelectorAll('[class*="animate-cheer-"]')].map(
          (el) => el.className.match(/animate-cheer-[a-z-]+/)?.[0]
        ),
      };
      unmount();
      return look;
    });
    expect(looks).toEqual([
      { id: "you-got-it", surface: "bg-azure-500", motion: ["animate-cheer-pop"] },
      {
        id: "good-job",
        surface: "bg-aquamarine-300",
        motion: ["animate-cheer-land", "animate-cheer-slide-up"],
      },
      {
        id: "killing-it",
        surface: "bg-blue-violet-500",
        motion: ["animate-cheer-pop", "animate-cheer-slide-up"],
      },
      {
        id: "yu-get-am",
        surface: "bg-amber-500",
        motion: ["animate-cheer-pop", "animate-cheer-sweep"],
      },
    ]);
  });

  it("puts the second line of “That’s right!” in the warm yellow accent", () => {
    renderCelebration({ id: "killing-it" });
    expect(screen.getByText("You’re killing it.")).toHaveClass("text-amber-500");
    expect(screen.getByText("That’s right!")).not.toHaveClass("text-amber-500");
  });

  it("shows a visible Skip button", () => {
    renderCelebration();
    expect(screen.getByRole("button", { name: "Skip" })).toBeVisible();
  });
});

describe("CorrectAnswerCelebration — timing and dismissal", () => {
  it("finishes on its own after 1.2 s, exactly once", () => {
    const { onDone } = renderCelebration();
    act(() => vi.advanceTimersByTime(CORRECT_ANSWER_CELEBRATION_MS - 1));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(5_000));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("Skip finishes it at once, and the timer doesn't finish it again", () => {
    const { onDone } = renderCelebration();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(CORRECT_ANSWER_CELEBRATION_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each(["Escape", "Enter", " "])("“%s” on the dialog skips it", (key) => {
    const { onDone } = renderCelebration();
    fireEvent.keyDown(screen.getByRole("dialog"), { key });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("ignores a held-down key (the Enter that submitted the answer auto-repeating)", () => {
    const { onDone } = renderCelebration();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter", repeat: true });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("finishes when its own exit animation ends, but not when a line's entrance ends", () => {
    const { onDone } = renderCelebration({ id: "good-job" });
    fireEvent.animationEnd(screen.getByText("Good job,"));
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.animationEnd(screen.getByTestId("correct-answer-celebration"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("a parent re-render (new onDone each time) neither restarts the timer nor replays the sound", () => {
    const first = vi.fn();
    const { rerender } = render(
      <CorrectAnswerCelebration phrase={phraseOf("you-got-it")} playSound onDone={first} />
    );
    act(() => vi.advanceTimersByTime(500));
    const second = vi.fn();
    rerender(
      <CorrectAnswerCelebration
        phrase={phraseOf("you-got-it")}
        playSound={false}
        onDone={second}
      />
    );
    act(() => vi.advanceTimersByTime(CORRECT_ANSWER_CELEBRATION_MS - 501));
    expect(second).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(playEffectSound).toHaveBeenCalledTimes(1);
    expect(stopSound).not.toHaveBeenCalled();
  });
});

describe("CorrectAnswerCelebration — focus", () => {
  it("takes focus, keeps Tab on Skip, and gives focus back to where it was", () => {
    render(<button type="button">Submit Quiz</button>);
    const submit = screen.getByRole("button", { name: "Submit Quiz" });
    submit.focus();

    const onDone = vi.fn();
    const { unmount } = render(
      <CorrectAnswerCelebration phrase={phraseOf("yu-get-am")} playSound={false} onDone={onDone} />
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Skip" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Skip" }), {
      key: "Tab",
      shiftKey: true,
    });
    expect(screen.getByRole("button", { name: "Skip" })).toHaveFocus();

    unmount();
    expect(submit).toHaveFocus();
  });
});

describe("CorrectAnswerCelebration — sound", () => {
  it("plays the cue once when sound is on, and stops it when the celebration ends", () => {
    const { unmount } = renderCelebration({ playSound: true });
    expect(playEffectSound).toHaveBeenCalledTimes(1);
    expect(playEffectSound).toHaveBeenCalledWith("correct-answer");
    expect(stopSound).not.toHaveBeenCalled();
    unmount();
    expect(stopSound).toHaveBeenCalledTimes(1);
  });

  it("never touches audio when sound is off", () => {
    const { unmount } = renderCelebration({ playSound: false });
    unmount();
    expect(playEffectSound).not.toHaveBeenCalled();
  });

  it("under StrictMode's double mount, the first cue is stopped and only one is left playing", () => {
    render(
      <StrictMode>
        <CorrectAnswerCelebration phrase={phraseOf("you-got-it")} playSound onDone={vi.fn()} />
      </StrictMode>
    );
    expect(playEffectSound).toHaveBeenCalledTimes(2);
    expect(stopSound).toHaveBeenCalledTimes(1);
  });
});
