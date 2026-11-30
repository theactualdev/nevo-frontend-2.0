import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReviewEntryScreen } from "./ReviewEntryScreen";

afterEach(() => cleanup());

describe("the review session's title (design, 13 Oct)", () => {
  it("is weight 600, not 700, which is kept for display numerals", () => {
    render(<ReviewEntryScreen lessonTitle="Photosynthesis" onBegin={vi.fn()} />);

    // Under the player's own title now (a state of the player, 28 Nov).
    const title = screen.getByRole("heading", { level: 2, name: "Photosynthesis" });
    expect(title.className.split(" ")).toContain("font-semibold");
    expect(title.className).not.toMatch(/\bfont-bold\b/);
  });
});

/**
 * SL-022 (audit 30 Nov; Hub, 30 Nov): the frame's own words and no others -
 * "You worked on this {when}. Let's see what's stuck." with a last-worked
 * date, and its second sentence alone without one.
 */
describe("the review entry's line", () => {
  it("says when, from the real date, then the frame's second sentence", () => {
    const threeDays = new Date(Date.now() - 3 * 86_400_000 - 3_600_000).toISOString();
    render(<ReviewEntryScreen lessonTitle="Photosynthesis" lastWorkedAt={threeDays} onBegin={vi.fn()} />);

    expect(screen.getByText("You worked on this 3 days ago. Let's see what's stuck.")).toBeInTheDocument();
  });

  it("says only the frame's second sentence with no date, and nothing invented", () => {
    render(<ReviewEntryScreen lessonTitle="Photosynthesis" onBegin={vi.fn()} />);

    expect(screen.getByText("Let's see what's stuck.")).toBeInTheDocument();
    expect(screen.queryByText(/come back around/i)).toBeNull();
  });
});
