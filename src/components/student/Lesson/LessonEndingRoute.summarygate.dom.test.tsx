import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LessonEndingRoute } from "./LessonEndingRoute";
import { LearnerRouteProvider } from "../learnerRoute";

/**
 * THE SUMMARY ROUTE DREW A PAGE OF HEADINGS WITH NOTHING UNDER THEM.
 *
 * `LessonPlayer` offers "See summary" only when `lesson.summary` exists, so
 * from inside the app the screen is unreachable without one. The ROUTE carried
 * no such gate: typed, bookmarked, or opened from a shared link, it rendered
 * `LessonSummaryScreen` for any lesson at all - and every block in that screen
 * is `summary?.…`, so a lesson without one produced empty chrome.
 *
 * Review is deliberately NOT gated the same way: it reads the child's own
 * answers, which exist whether or not anybody wrote a summary.
 */

const state = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));
vi.mock("@/hooks/useStudentLesson", () => ({
  useStudentLesson: () => state.value,
}));
vi.mock("@/hooks/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

const lessonWith = (summary: unknown) => ({
  lesson: {
    id: "l-1",
    title: "Adding Fractions",
    segments: [],
    ...(summary ? { summary } : {}),
  },
  live: true,
  loading: false,
  failed: false,
  empty: false,
});

const body = () => document.body.textContent ?? "";

beforeEach(() => {
  state.value = lessonWith({ recap: "You added fractions.", covered: [] });
});

afterEach(() => {
  cleanup();
});

describe("opening a summary directly", () => {
  it("shows it when the lesson has one", () => {
    render(<LessonEndingRoute lessonId="l-1" screen="summary" />);

    expect(body()).toMatch(/You added fractions/);
  });

  it("says it is not ready when the lesson has none", () => {
    // Rather than empty chrome: every block on that screen is optional, so a
    // lesson with no summary rendered a page of nothing.
    state.value = lessonWith(null);

    render(<LessonEndingRoute lessonId="l-1" screen="summary" />);

    expect(body()).toMatch(/isn.t ready yet/i);
    expect(body()).toMatch(/Back to my lessons/i);
  });
});

describe("the not-ready lines on /me, where there is no teacher", () => {
  const onMe = (screenName: "summary" | "review") =>
    render(
      <LearnerRouteProvider route="me">
        <LessonEndingRoute lessonId="l-1" screen={screenName} />
      </LearnerRouteProvider>,
    );

  it("names the teacher on the school's route", () => {
    state.value = lessonWith(null);
    render(<LessonEndingRoute lessonId="l-1" screen="summary" />);

    expect(body()).toMatch(
      /There's no summary for it yet\. Your teacher will know when there is\./,
    );
  });

  it("keeps the summary gate's title alone on /me", () => {
    state.value = lessonWith(null);
    onMe("summary");

    expect(body()).toMatch(/isn.t ready yet/i);
    expect(body()).not.toMatch(/teacher|no summary for it/i);
    expect(body()).toMatch(/Back to my lessons/i);
  });

  it("keeps the setting-up title alone on /me", () => {
    state.value = { lesson: null, live: true, loading: false, failed: false, empty: true };
    onMe("review");

    expect(body()).toMatch(/isn.t ready yet/i);
    expect(body()).not.toMatch(/teacher|still getting it set up/i);
  });
});

describe("the summary as 18a draws it", () => {
  it("opens under its LESSON SUMMARY eyebrow, and pins its actions at the foot", () => {
    render(<LessonEndingRoute lessonId="l-1" screen="summary" />);

    const eyebrow = screen.getByText("LESSON SUMMARY");
    const title = screen.getByRole("heading", { level: 1, name: "Adding Fractions" });
    expect(
      eyebrow.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Held at the foot while a long summary scrolls under them, rather than
    // flowing below the fold under the bottom nav. jsdom lays nothing out, so
    // it is asserted where it lives.
    const actions = screen.getByRole("button", { name: "Back to lessons" })
      .parentElement!.parentElement!;
    expect(actions.className).toMatch(/\bsticky\b/);
    expect(actions.className).toMatch(/\bbottom-0\b/);
  });
});

describe("the space above the page after a lesson, on /me", () => {
  // Nevo Post-Lesson Frame draws it 8 under the phone's 56 bar, and the /me
  // shell draws that bar. jsdom lays nothing out, so it is asserted where it
  // lives: the body the eyebrow opens.
  const bodyOf = (eyebrow: string) =>
    screen.getByText(eyebrow).parentElement!.parentElement!;

  it.each([
    ["summary", "LESSON SUMMARY"],
    ["review", "REVIEW ANSWERS"],
  ] as const)("sits 8 under the bar on a phone on the %s, as the frame draws it", (name, eyebrow) => {
    render(
      <LearnerRouteProvider route="me">
        <LessonEndingRoute lessonId="l-1" screen={name} />
      </LearnerRouteProvider>,
    );

    const classes = bodyOf(eyebrow).className.split(/\s+/);
    expect(classes).toContain("pt-2");
    expect(classes).not.toContain("pt-8");
    // From the tablet, where the shell draws no bar, it takes the frame's 56.
    expect(classes).toContain("md:pt-14");
  });

  it.each([
    ["summary", "LESSON SUMMARY"],
    ["review", "REVIEW ANSWERS"],
  ] as const)("is the school route's own on its %s", (name, eyebrow) => {
    render(<LessonEndingRoute lessonId="l-1" screen={name} />);

    const classes = bodyOf(eyebrow).className.split(/\s+/);
    expect(classes).toContain("pt-8");
    expect(classes).not.toContain("pt-2");
  });
});

describe("review is not gated on the summary", () => {
  it("opens for a lesson that has no summary", () => {
    // It reads the child's own answers, which exist regardless of whether
    // anybody wrote a summary for the lesson.
    state.value = lessonWith(null);

    render(<LessonEndingRoute lessonId="l-1" screen="review" />);

    expect(body()).not.toMatch(/isn.t ready yet/i);
  });
});
