import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CrossBorderRequest } from "./CrossBorderRequest";

/**
 * L108 (Lydia, 1 Dec): cross-border transfer as its own request, her words.
 * These pin the words and that each button only tells the caller; the
 * portal sends the answer (ParentPortal.test.tsx, S62 and S65).
 */
describe("the cross-border request (L108)", () => {
  it("asks in Lydia's words, with I agree and Not now", () => {
    render(<CrossBorderRequest onAgree={vi.fn()} onNotNow={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "Can Nevo keep your child’s work outside Nigeria?" }),
    ).toBeInTheDocument();
    expect(document.body.textContent).toMatch(
      /Nevo runs on computers in Ireland, Germany and the United Kingdom, so your child’s lessons, answers and progress are stored and processed there\./,
    );
    expect(screen.getByRole("button", { name: "I agree" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not now" })).toBeInTheDocument();
  });

  // L156 (Lydia, 8 Dec, §25): withdrawing it doesn't stop access, so the page
  // no longer says Nevo can't work without it.
  it("never says Nevo cannot work without it", () => {
    render(<CrossBorderRequest onAgree={vi.fn()} onNotNow={vi.fn()} />);
    expect(document.body.textContent).not.toMatch(/cannot work without/i);
  });

  it("tells the caller which was pressed, and nothing else", () => {
    const onAgree = vi.fn();
    const onNotNow = vi.fn();
    render(<CrossBorderRequest onAgree={onAgree} onNotNow={onNotNow} />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onNotNow).toHaveBeenCalledTimes(1);
    expect(onAgree).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(onAgree).toHaveBeenCalledTimes(1);
  });

  it("holds both buttons while the answer is on the way", () => {
    render(<CrossBorderRequest sending onAgree={vi.fn()} onNotNow={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Recording…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Not now" })).toBeDisabled();
  });

  it("says a lost answer changed nothing", () => {
    render(<CrossBorderRequest failed onAgree={vi.fn()} onNotNow={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t record that just now. Nothing has changed.");
  });
});
