import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReviewCard, ReviewsReadyCard } from "./ReviewCard";

/**
 * A DELAYED ENTRANCE HOLDS ITS FIRST FRAME (the Hub, 9 Dec, as check 67 does
 * for 07, 16 and Welcome). An entrance with an animation-delay and no fill
 * mode shows at full strength until its delay ends, then jumps to its first
 * frame and fades up: the card flashes. `fill-mode-both` holds the first
 * frame through the delay.
 */

afterEach(() => cleanup());

describe("Home's review cards come in after their 130ms without a flash", () => {
  it("the one-review card", () => {
    render(<ReviewCard review={{ conceptName: "Fractions", lessonId: "l-1", conceptId: "c-1" }} />);

    const card = screen.getByRole("region", { name: /Review/ });
    expect(card).toHaveClass("motion-safe:[animation-delay:130ms]", "motion-safe:fill-mode-both");
  });

  it("the several-reviews card", () => {
    render(<ReviewsReadyCard subject={null} />);

    const card = screen.getByRole("region", { name: /Review/ });
    expect(card).toHaveClass("motion-safe:[animation-delay:130ms]", "motion-safe:fill-mode-both");
  });
});
