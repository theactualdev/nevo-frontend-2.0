import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LessonSummaryScreen } from "./LessonSummaryScreen";
import { ReviewAnswersScreen } from "./ReviewAnswersScreen";
import { saveReviewAnswers } from "./reviewStore";
import { LearnerRouteProvider, type LearnerRoute } from "../learnerRoute";
import { clearSession, setSession } from "@/lib/auth/session";
import type { Lesson } from "@/lib/types";

/**
 * The summary and its answers against Nevo Post-Lesson Frame (student/ and
 * Individual Learner/, identical), on the school route and /me alike.
 *
 * From the tablet the frame puts the page 56 from the top, with sides of 44
 * on a tablet and 52 on a desktop, in a 600 / 640 column; the pinned actions
 * share the sides and the column. Its small labels are near-black at 0.72 and
 * "you chose" at 0.68, the 6 Dec contrast floor.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

const lesson = {
  id: "frac-3",
  title: "Fractions Lesson 3",
  segments: [],
  summary: { recap: "You explored fractions.", covered: "What a fraction is" },
  assessment: {
    questions: [
      {
        prompt: "Which number is on top?",
        options: [
          { id: "a", label: "The numerator" },
          { id: "b", label: "The denominator" },
        ],
        correctId: "a",
      },
    ],
    masteredConcepts: ["Numerators"],
  },
} as unknown as Lesson;

const on = (route: LearnerRoute, ui: ReactNode) =>
  render(<LearnerRouteProvider route={route}>{ui}</LearnerRouteProvider>);

/** The page block: the element carrying the top, and the column inside it. */
const page = (heading: string) => {
  const column = screen.getByRole("heading", { name: heading }).parentElement!;
  return { block: column.parentElement!, column };
};
/** The pinned actions: the row, and the bar that holds it. */
const actions = (button: string) => {
  const row = screen.getByRole("button", { name: button }).parentElement!;
  return { bar: row.parentElement!, row };
};

const SIDES = ["px-6", "sm:px-8", "md:px-11", "xl:px-13"];
const COLUMN = ["max-w-[560px]", "md:max-w-[600px]", "xl:max-w-[640px]"];

beforeEach(() => {
  window.sessionStorage.clear();
  setSession({
    token: "tok-a",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "child-a",
    role: "student",
  });
});

afterEach(() => {
  cleanup();
  clearSession();
});

describe.each(["school", "me"] as const)("on the %s route", (route) => {
  const phoneTop = route === "me" ? "pt-2" : "pt-8";

  it("draws the summary where the frame does from the tablet", () => {
    on(route, <LessonSummaryScreen lesson={lesson} />);

    const { block, column } = page("Fractions Lesson 3");
    expect(block).toHaveClass(phoneTop, "md:pt-14", ...SIDES);
    expect(column).toHaveClass(...COLUMN);

    const { bar, row } = actions("Back to lessons");
    expect(bar).toHaveClass(...SIDES, "pb-8", "xl:pb-9");
    expect(row).toHaveClass(...COLUMN);
  });

  it("draws the answers where the frame does from the tablet", () => {
    on(route, <ReviewAnswersScreen lesson={lesson} />);

    const { block, column } = page("A look back at the check-in");
    expect(block).toHaveClass(phoneTop, "md:pt-14", ...SIDES);
    expect(column).toHaveClass(...COLUMN);

    const { bar, row } = actions("Done");
    expect(bar).toHaveClass(...SIDES, "pb-8", "xl:pb-9");
    expect(row).toHaveClass(...COLUMN);
  });

  it("pins the answers' heading while the questions scroll under it, as the frame draws it", () => {
    saveReviewAnswers("frac-3", [{ questionIndex: 0, selectedId: "a" }]);
    on(route, <ReviewAnswersScreen lesson={lesson} />);

    // The frame's eyebrow, title and line sit above the scroll; only the
    // questions move. The shell's <main> is what scrolls, so the heading
    // stays at its top on cream, over the questions passing beneath.
    const { block } = page("A look back at the check-in");
    expect(block).toHaveClass("sticky", "top-0", "z-10", "bg-nevo-cream");
    const question = screen.getByText("QUESTION 1");
    expect(block).not.toContainElement(question);

    // The questions keep the page's sides and column below it.
    const list = question.parentElement!.parentElement!;
    const column = list.parentElement!;
    expect(column).toHaveClass(...COLUMN);
    expect(column.parentElement!).toHaveClass(...SIDES);
  });

  it("leaves the summary's heading to scroll with it, as the frame does", () => {
    on(route, <LessonSummaryScreen lesson={lesson} />);

    expect(page("Fractions Lesson 3").block).not.toHaveClass("sticky");
  });
});

describe("the small labels, at the frame's ink", () => {
  it("holds the summary's two labels at 0.72", () => {
    render(<LessonSummaryScreen lesson={lesson} />);

    expect(screen.getByText("WHAT YOU COVERED")).toHaveClass("text-nevo-near-black/72");
    expect(screen.getByText("FROM THE CHECK-IN")).toHaveClass("text-nevo-near-black/72");
  });

  it("holds the answers' labels at 0.72 and the child's other pick at 0.68", () => {
    saveReviewAnswers("frac-3", [{ questionIndex: 0, selectedId: "b" }]);
    render(<ReviewAnswersScreen lesson={lesson} />);

    expect(screen.getByText("QUESTION 1")).toHaveClass("text-nevo-near-black/72");
    expect(screen.getByText("YOU CHOSE")).toHaveClass("text-nevo-near-black/72");
    expect(screen.getByText("THE IDEA")).toHaveClass("text-nevo-near-black/72");
    expect(screen.getByText("The denominator")).toHaveClass("text-nevo-near-black/68");
  });
});
