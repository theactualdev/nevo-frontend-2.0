import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LessonEndingSkeleton } from "./LessonEndingSkeleton";
import { LearnerRouteProvider } from "../learnerRoute";

/**
 * THE PAGES AFTER A LESSON LOAD AS THEMSELVES (the Hub, 9 Dec; 18a).
 *
 * The summary and the answers drew the LESSON's skeleton while they loaded:
 * "Getting your lesson ready…" over a lesson that was done, its progress bar
 * at nothing, and an "Exit lesson" on a page that is not the lesson, beside
 * the rail - and on a /me phone a full screen under the 60px bar, so the page
 * scrolled. An untrue state (Lydia, 4 Nov). This is the summary's own shape,
 * and it says nothing: no Exit, no bar, no line, so it needs no words.
 */

afterEach(() => cleanup());

const skeleton = () =>
  document.querySelector("[data-lesson-ending-skeleton]") as HTMLElement;

describe("the skeleton of a page after a lesson", () => {
  it("says nothing and offers nothing", () => {
    render(<LessonEndingSkeleton />);

    expect(skeleton()).toHaveAttribute("aria-busy", "true");
    expect(skeleton().textContent?.trim()).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("sits in the summary's column, under the school's 32", () => {
    render(<LessonEndingSkeleton />);

    const column = skeleton().querySelector("[data-ending-column]")!;
    expect(column).toHaveClass("max-w-[560px]", "md:max-w-[600px]", "xl:max-w-[640px]");
    expect(column.parentElement).toHaveClass("pt-8", "md:pt-14", "px-6", "md:px-11", "xl:px-13");
  });

  it("sits 8 under /me's bar, as the page it stands in for does", () => {
    render(
      <LearnerRouteProvider route="me">
        <LessonEndingSkeleton />
      </LearnerRouteProvider>,
    );

    const column = skeleton().querySelector("[data-ending-column]")!;
    expect(column.parentElement).toHaveClass("pt-2", "md:pt-14");
  });

  it("fills the shell's page and no more, so nothing scrolls under a bar", () => {
    render(<LessonEndingSkeleton />);

    expect(skeleton()).toHaveClass("min-h-full", "flex-1");
    for (const el of [skeleton(), ...skeleton().querySelectorAll("*")]) {
      expect(el.getAttribute("class") ?? "").not.toMatch(/dvh|h-screen|vh\b/);
    }
  });
});
