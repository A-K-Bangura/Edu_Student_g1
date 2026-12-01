import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ButtonBlock } from "./ButtonBlock";
import type { MiniLessonBlock } from "../../types/lesson";

const revealText: MiniLessonBlock = {
  id: 702,
  mini_lesson_id: 42,
  content_type: "text",
  text_type: "plain",
  content: "The revealed answer.",
  order_index: 0,
};

const buttonBlock = (overrides: Partial<MiniLessonBlock> = {}): MiniLessonBlock => ({
  id: 701,
  mini_lesson_id: 42,
  content_type: "button",
  media_metadata: { label: "See the worked example", gesture: "tap" },
  reveal_block: revealText,
  order_index: 5,
  ...overrides,
});

// Stands in for MiniLessonRenderer's real `renderBlock` without pulling in
// KaTeX/audio/embeds — ButtonBlock only needs to prove it calls this with
// the reveal block and renders whatever it returns, once, inside the dialog.
const renderChild = vi.fn((block: MiniLessonBlock) => (
  <p data-testid="rendered-child">{block.content}</p>
));

beforeEach(() => {
  renderChild.mockClear();
});

const pointerId = 1;
const down = (el: Element, x = 0, y = 0) =>
  fireEvent(
    el,
    new window.PointerEvent("pointerdown", {
      pointerId,
      clientX: x,
      clientY: y,
      bubbles: true,
    })
  );
const move = (el: Element, x: number, y = 0) =>
  fireEvent(
    el,
    new window.PointerEvent("pointermove", {
      pointerId,
      clientX: x,
      clientY: y,
      bubbles: true,
    })
  );
const up = (el: Element, x = 0, y = 0) =>
  fireEvent(
    el,
    new window.PointerEvent("pointerup", {
      pointerId,
      clientX: x,
      clientY: y,
      bubbles: true,
    })
  );

describe("ButtonBlock — reveal validity", () => {
  it("shows a local unavailable message when the reveal block is missing", () => {
    render(
      <ButtonBlock block={buttonBlock({ reveal_block: null })} renderChild={renderChild} />
    );
    expect(screen.getByText("This reveal is unavailable.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a local unavailable message for a nested button reveal", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ reveal_block: { ...revealText, content_type: "button" } })}
        renderChild={renderChild}
      />
    );
    expect(screen.getByText("This reveal is unavailable.")).toBeInTheDocument();
  });

  it("falls back to 'Reveal content' when the label is missing", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { gesture: "tap" } })}
        renderChild={renderChild}
      />
    );
    expect(screen.getByRole("button", { name: "Reveal content" })).toBeInTheDocument();
  });

  it("falls back to tap for a missing or unknown gesture", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Go", gesture: "swipe-up" } })}
        renderChild={renderChild}
      />
    );
    // A tap control opens on a plain click.
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByTestId("rendered-child")).toBeInTheDocument();
  });

  it("exposes exactly one focusable control per block, with no separate Open-directly action", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText("Open directly")).not.toBeInTheDocument();
  });
});

describe("ButtonBlock — tap gesture", () => {
  it("opens the reveal dialog with exactly the given child, rendered once", () => {
    render(<ButtonBlock block={buttonBlock()} renderChild={renderChild} />);

    const control = screen.getByRole("button", { name: "See the worked example" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(control);

    const dialog = screen.getByRole("dialog", { name: "See the worked example" });
    expect(dialog).toBeInTheDocument();
    // Exactly one mounted copy of the child — `renderChild` itself is a
    // plain function, so JSX evaluates it on every ButtonBlock render (even
    // while closed, to build the inert element BottomSheet discards); what
    // must stay singular is the actual rendered output.
    expect(screen.getAllByTestId("rendered-child")).toHaveLength(1);
    expect(renderChild).toHaveBeenCalledWith(revealText);
  });

  it("closes on Escape and can be reopened with no duplicate content", () => {
    render(<ButtonBlock block={buttonBlock()} renderChild={renderChild} />);

    fireEvent.click(screen.getByRole("button", { name: "See the worked example" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "See the worked example" }));
    expect(screen.getAllByTestId("rendered-child")).toHaveLength(1);
  });
});

describe("ButtonBlock — hold gesture", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("coaches 'Press and hold' on an early release and never opens", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    act(() => down(control));
    act(() => void vi.advanceTimersByTime(300));
    act(() => up(control));

    expect(screen.getByText("Press and hold")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("dismisses the hint automatically after a short delay", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    act(() => down(control));
    act(() => up(control));
    expect(screen.getByText("Press and hold")).toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.queryByText("Press and hold")).not.toBeInTheDocument();
  });

  it("stays silent when the pointer is abandoned (e.g. a page scroll takes over)", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    act(() => down(control));
    act(() => void vi.advanceTimersByTime(200));
    act(() => void fireEvent.pointerCancel(control, { pointerId }));

    expect(screen.queryByText("Press and hold")).not.toBeInTheDocument();
  });

  it("opens once the hold threshold is reached, with no leftover hint", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    act(() => down(control));
    act(() => void vi.advanceTimersByTime(1100));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Press and hold")).not.toBeInTheDocument();
  });

  it("a trailing pointer release after a successful hold doesn't reopen or re-coach", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    act(() => down(control));
    act(() => void vi.advanceTimersByTime(1100));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    act(() => up(control));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByText("Press and hold")).not.toBeInTheDocument();
  });

  it("opens directly on a keyboard activation, bypassing the hold", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    // A real <button> synthesizes `click` with detail: 0 for Enter/Space —
    // jsdom's fireEvent.click defaults detail to 0 too, so this exercises
    // exactly the keyboard/assistive-technology path.
    fireEvent.click(control);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("a plain pointer click that never held is ignored (no dialog, no hint)", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "See the worked solution", gesture: "hold" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "See the worked solution" });

    fireEvent.click(control, { detail: 1 });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Press and hold")).not.toBeInTheDocument();
  });
});

describe("ButtonBlock — double-tap gesture", () => {
  it("requires two taps within the window to open", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Check your prediction", gesture: "double_tap" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Check your prediction" });

    fireEvent.click(control, { detail: 1 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(control, { detail: 1 });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("coaches 'Tap twice quickly' once the window elapses after a single tap", () => {
    vi.useFakeTimers();
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Check your prediction", gesture: "double_tap" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Check your prediction" });

    fireEvent.click(control, { detail: 1 });
    expect(screen.queryByText("Tap twice quickly")).not.toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(500));
    expect(screen.getByText("Tap twice quickly")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // A stray third tap starts the pair over, not a continuation.
    fireEvent.click(control, { detail: 1 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("opens directly on a keyboard activation, bypassing the double-tap requirement", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Check your prediction", gesture: "double_tap" } })}
        renderChild={renderChild}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Check your prediction" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("ButtonBlock — slide gesture", () => {
  it("coaches 'Drag the handle' on a tap with no drag at all", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Reveal the circuit diagram" });
    Object.defineProperty(control, "offsetWidth", { value: 300, configurable: true });

    down(control, 0, 0);
    up(control, 0, 0);

    expect(screen.getByText("Drag the handle")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("coaches 'Slide a little further' and snaps back on an early release", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Reveal the circuit diagram" });
    Object.defineProperty(control, "offsetWidth", { value: 300, configurable: true });

    down(control, 0, 0);
    move(control, 50, 0); // past the drag-intent threshold, well short of 80%
    up(control, 50, 0);

    expect(screen.getByText("Slide a little further")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens once dragged past the threshold, with no leftover hint", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Reveal the circuit diagram" });
    Object.defineProperty(control, "offsetWidth", { value: 300, configurable: true });

    down(control, 0, 0);
    move(control, 230, 0); // (300 - 48px handle) * 0.8 ≈ 202px

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(/drag the handle|slide a little further/i)).not.toBeInTheDocument();
  });

  it("a trailing pointer release after a successful slide doesn't re-coach", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Reveal the circuit diagram" });
    Object.defineProperty(control, "offsetWidth", { value: 300, configurable: true });

    down(control, 0, 0);
    move(control, 230, 0);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    up(control, 230, 0);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByText(/drag the handle|slide a little further/i)).not.toBeInTheDocument();
  });

  it("treats a vertical drag as a page scroll, not a slide, and stays silent", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    const control = screen.getByRole("button", { name: "Reveal the circuit diagram" });
    Object.defineProperty(control, "offsetWidth", { value: 300, configurable: true });

    down(control, 0, 0);
    move(control, 5, 40); // mostly vertical
    move(control, 10, 240); // would clear 80% horizontally if it still counted
    up(control, 10, 240);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/drag the handle|slide a little further/i)).not.toBeInTheDocument();
  });

  it("opens directly on a keyboard activation, bypassing the drag", () => {
    render(
      <ButtonBlock
        block={buttonBlock({ media_metadata: { label: "Reveal the circuit diagram", gesture: "slide" } })}
        renderChild={renderChild}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Reveal the circuit diagram" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("ButtonBlock — audio reveal", () => {
  it("passes the reveal block through unchanged, so the standard audio block handles its own fetch-on-play", () => {
    const audioReveal: MiniLessonBlock = {
      id: 703,
      mini_lesson_id: 42,
      content_type: "audio",
      media_metadata: { title: "Explanation", duration_seconds: 30, format: "m4a" },
      media_url: null,
      order_index: 0,
    };
    render(
      <ButtonBlock
        block={buttonBlock({ reveal_block: audioReveal })}
        renderChild={renderChild}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "See the worked example" }));

    expect(renderChild).toHaveBeenCalledWith(audioReveal);
  });
});
