import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { TransitionScreen } from "./TransitionScreen";

/**
 * 07, the pause before the first activity. The school and /me draw it from
 * one frame: design's "Nevo Transition Frame" is the same file in both
 * folders, so each fix here is right on both routes (the Hub, 9 Dec).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("07's pause", () => {
  it("moves on after the frame's 1.5 seconds", () => {
    const onDone = vi.fn();
    render(<TransitionScreen onDone={onDone} />);

    act(() => void vi.advanceTimersByTime(1499));
    expect(onDone).not.toHaveBeenCalled();

    act(() => void vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("07's wordmark", () => {
  it("stands its letters 16, 18 and 19 tall, from the frame's corner", () => {
    render(<TransitionScreen onDone={() => {}} />);

    expect(screen.getByRole("img", { name: "Nevo" })).toHaveClass(
      "top-[18px]",
      "left-5",
      "h-[17.2px]",
      "sm:top-6",
      "sm:left-6",
      "sm:h-[19.3px]",
      "lg:left-7",
      "lg:h-[20.4px]",
    );
  });
});

describe("07's line", () => {
  it("rises as the frame's does, 600ms ease-out, and holds its first frame through the delay", () => {
    render(<TransitionScreen onDone={() => {}} />);
    const line = screen.getByText("Now let's get to know how you learn");

    expect(line).toHaveClass(
      "motion-safe:delay-200",
      "motion-safe:duration-600",
      "motion-safe:ease-[ease-out]",
      "motion-safe:fill-mode-both",
    );
    expect(line).not.toHaveClass("motion-safe:duration-500");
  });
});
