import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TransitionScreen } from "./TransitionScreen";

/**
 * 07, the pause before the first activity. The school and /me draw it from
 * one frame: design's "Nevo Transition Frame" is the same file in both
 * folders, so each fix here is right on both routes (the Hub, 9 Dec).
 */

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
