import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, within } from "@testing-library/react";
import { LearnerRouteProvider, type LearnerRoute } from "@/components/student/learnerRoute";
/*
 * Imported here, once, not inside each case: a page's import can outlast a
 * case's timeout on a loaded machine (check 68's merged tree, 10 Dec), and an
 * import that lands after its case has ended renders into the next one.
 */
import SchoolPlayerLoading from "@/app/student/lessons/[lessonId]/(player)/loading";
import SchoolSummaryLoading from "@/app/student/lessons/[lessonId]/summary/loading";
import SchoolReviewLoading from "@/app/student/lessons/[lessonId]/review/loading";
import MePlayerLoading from "@/app/me/(app)/lessons/[lessonId]/(player)/loading";
import MeSummaryLoading from "@/app/me/(app)/lessons/[lessonId]/summary/loading";
import MeReviewLoading from "@/app/me/(app)/lessons/[lessonId]/review/loading";

/**
 * WHICH SKELETON EACH LESSON PAGE LOADS UNDER (the Hub, 9 Dec; 18a).
 *
 * Next prefetches a route down to its first loading boundary and shows that
 * boundary's fallback while the page loads ("Layout to first loading
 * boundary"). The lesson's loading.tsx sat at `[lessonId]`, so it was the
 * first boundary for the summary, the answers and 58 too: each loaded under
 * the lesson's skeleton, with its Exit and "Getting your lesson ready…".
 *
 * In a `(player)` route group it is the player's alone (Next's "Opting for
 * loading skeletons on a specific route"), with the review session, which is
 * the player. The summary and the answers load under their own skeleton,
 * wordless. The addresses do not change.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

afterEach(() => cleanup());

const here = (rel: string) => existsSync(join(process.cwd(), "src/app", rel));

/** This case's own render, and only it: every query below is scoped to it. */
const draw = (Loading: ComponentType, route: LearnerRoute) => {
  const { container } = render(
    <LearnerRouteProvider route={route}>
      <Loading />
    </LearnerRouteProvider>,
  );
  return container;
};

const isTheLessons = (drawn: HTMLElement) => {
  expect(within(drawn).getByRole("button", { name: "Exit lesson" })).toBeInTheDocument();
  expect(within(drawn).getByText("Getting your lesson ready…")).toBeInTheDocument();
};
const isTheEndings = (drawn: HTMLElement) => {
  expect(drawn.querySelector("[data-lesson-ending-skeleton]")).not.toBeNull();
  expect(within(drawn).queryByRole("button", { name: "Exit lesson" })).toBeNull();
  expect(within(drawn).queryByText(/Getting your lesson ready/)).toBeNull();
};

describe("the school's lesson pages", () => {
  const at = "student/lessons/[lessonId]";

  it("keep no loading boundary over every page under the lesson", () => {
    expect(here(`${at}/loading.tsx`)).toBe(false);
  });

  it("give the player, and the review session that is the player, the lesson's skeleton", () => {
    expect(here(`${at}/(player)/page.tsx`)).toBe(true);
    expect(here(`${at}/(player)/review-session/page.tsx`)).toBe(true);
    expect(here(`${at}/page.tsx`)).toBe(false);
    expect(here(`${at}/review-session/page.tsx`)).toBe(false);

    isTheLessons(draw(SchoolPlayerLoading, "school"));
  });

  it("give the summary its own wordless skeleton", () => {
    isTheEndings(draw(SchoolSummaryLoading, "school"));
  });

  it("give the answers their own wordless skeleton", () => {
    isTheEndings(draw(SchoolReviewLoading, "school"));
  });
});

describe("/me's lesson pages", () => {
  const at = "me/(app)/lessons/[lessonId]";

  it("keep no loading boundary over every page under the lesson", () => {
    expect(here(`${at}/loading.tsx`)).toBe(false);
  });

  it("give the player the lesson's skeleton", () => {
    expect(here(`${at}/(player)/page.tsx`)).toBe(true);
    expect(here(`${at}/page.tsx`)).toBe(false);

    isTheLessons(draw(MePlayerLoading, "me"));
  });

  it("give the summary its own wordless skeleton", () => {
    isTheEndings(draw(MeSummaryLoading, "me"));
  });

  it("give the answers their own wordless skeleton", () => {
    isTheEndings(draw(MeReviewLoading, "me"));
  });
});
