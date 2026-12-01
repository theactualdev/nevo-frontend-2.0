import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BreakScreen } from "./BreakScreen";
import { BREAK_TYPES } from "@/lib/constants";

/**
 * A break's length is sent to the engine as `break_end`, so rule 4 applies: the
 * monotonic clock, never the wall clock. A tablet correcting its clock during a
 * break sent a negative duration.
 */

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("how long a break is reported to have taken", () => {
  it("is the monotonic time, whatever the wall clock did", () => {
    let mono = 1_000;
    vi.spyOn(performance, "now").mockImplementation(() => mono);
    const wall = vi.spyOn(Date, "now").mockReturnValue(9_000_000);
    const onEnd = vi.fn();

    render(
      <BreakScreen type={BREAK_TYPES.MICRO} onDone={() => {}} onEnd={onEnd} />,
    );
    // The child ends it (L116); the wall clock jumps back first.
    mono = 9_000;
    wall.mockReturnValue(1_000);
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));

    expect(onEnd).toHaveBeenCalledWith(8_000);
  });
});
