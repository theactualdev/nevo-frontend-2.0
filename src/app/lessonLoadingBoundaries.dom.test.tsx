import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LearnerRouteProvider, type LearnerRoute } from "@/components/student/learnerRoute";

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

const draw = (Loading: ComponentType, route: LearnerRoute) =>
  render(
    <LearnerRouteProvider route={route}>
      <Loading />
    </LearnerRouteProvider>,
  );

const isTheLessons = () => {
  expect(screen.getByRole("button", { name: "Exit lesson" })).toBeInTheDocument();
  expect(screen.getByText("Getting your lesson ready…")).toBeInTheDocument();
};
const isTheEndings = () => {
  expect(document.querySelector("[data-lesson-ending-skeleton]")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Exit lesson" })).toBeNull();
  expect(screen.queryByText(/Getting your lesson ready/)).toBeNull();
};

describe("the school's lesson pages", () => {
  const at = "student/lessons/[lessonId]";

  it("keep no loading boundary over every page under the lesson", () => {
    expect(here(`${at}/loading.tsx`)).toBe(false);
  });

  it("give the player, and the review session that is the player, the lesson's skeleton", async () => {
    expect(here(`${at}/(player)/page.tsx`)).toBe(true);
    expect(here(`${at}/(player)/review-session/page.tsx`)).toBe(true);
    expect(here(`${at}/page.tsx`)).toBe(false);
    expect(here(`${at}/review-session/page.tsx`)).toBe(false);

    const { default: Loading } = await import(
      "@/app/student/lessons/[lessonId]/(player)/loading"
    );
    draw(Loading, "school");
    isTheLessons();
  });

  it("give the summary its own wordless skeleton", async () => {
    const { default: Loading } = await import("@/app/student/lessons/[lessonId]/summary/loading");
    draw(Loading, "school");
    isTheEndings();
  });

  it("give the answers their own wordless skeleton", async () => {
    const { default: Loading } = await import("@/app/student/lessons/[lessonId]/review/loading");
    draw(Loading, "school");
    isTheEndings();
  });
});

describe("/me's lesson pages", () => {
  const at = "me/(app)/lessons/[lessonId]";

  it("keep no loading boundary over every page under the lesson", () => {
    expect(here(`${at}/loading.tsx`)).toBe(false);
  });

  it("give the player the lesson's skeleton", async () => {
    expect(here(`${at}/(player)/page.tsx`)).toBe(true);
    expect(here(`${at}/page.tsx`)).toBe(false);

    const { default: Loading } = await import("@/app/me/(app)/lessons/[lessonId]/(player)/loading");
    draw(Loading, "me");
    isTheLessons();
  });

  it("give the summary its own wordless skeleton", async () => {
    const { default: Loading } = await import("@/app/me/(app)/lessons/[lessonId]/summary/loading");
    draw(Loading, "me");
    isTheEndings();
  });

  it("give the answers their own wordless skeleton", async () => {
    const { default: Loading } = await import("@/app/me/(app)/lessons/[lessonId]/review/loading");
    draw(Loading, "me");
    isTheEndings();
  });
});
