import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { LearnerRouteProvider } from "../learnerRoute";
import type { AdaptationPlan, Lesson } from "@/lib/types";

/**
 * The player on /me against the Individual Learner frames (the Hub's /me
 * design check, 8 Dec), measured in a static render of each state beside the
 * frame at 375, 820 and 1280. Only what differed from BOTH the Individual
 * Learner and the school frames, with no ruling behind it, is pinned here:
 *
 *  - the position line is near-black at 0.72 in both player frames, and was
 *    0.68;
 *  - /me's "See how this one went" is drawn only in frame 18: sized to its
 *    words (26 each side), 16px, 26 below the heading;
 *  - /me's completion heading follows frame 18, the screen's own frame and
 *    the newer of the two (the Hub, 9 Dec): 22 / 28 / 30 at 500, 28 then 36
 *    above it, at most 290 / 400 / 440 wide, on the font's own spacing. The
 *    school keeps the check frame's 23 / 26 at 600.
 *
 * The frames' line boxes on a part's heading, the quick check's question and
 * its options are not here: those components are shared with the school, and
 * their leading waits for Olayinka's call (the Hub's rule, 8 Dec 23:27Z).
 */

vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({ sessionId: null, report: vi.fn(), resend: vi.fn() }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => ({ offeredBreak: null, reason: null, plan: null, forSegmentId: null }),
}));
vi.mock("@/hooks/useScaffoldLevel", () => ({ useScaffoldLevel: () => null }));
vi.mock("@/hooks/useAssignmentNote", () => ({ useAssignmentNote: () => null }));
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

afterEach(() => cleanup());

const me = (ui: ReactNode) => render(<LearnerRouteProvider route="me">{ui}</LearnerRouteProvider>);


const part = (id: string, heading: string, over: Record<string, unknown> = {}) => ({
  id,
  modalities: ["text"],
  text: { heading, body: { default: "Green plants make their own food using sunlight." } },
  ...over,
});
const lesson = (segments: unknown[], extra: Record<string, unknown> = {}) =>
  ({ id: "photo-1", title: "Photosynthesis", segments, ...extra }) as unknown as Lesson;
const FIVE = [
  part("s1", "What a leaf does"),
  part("s2", "What is photosynthesis?"),
  part("s3", "How light becomes food"),
  part("s4", "Water and the roots"),
  part("s5", "Gases in and out"),
];
const PLAN: AdaptationPlan = { lessonId: "photo-1", segments: [] };

describe("the player on /me, against the Individual Learner frames", () => {
  it("draws the position line at 0.72, as both player frames do", () => {
    me(<LessonPlayer lesson={lesson(FIVE)} plan={PLAN} startAt={1} />);

    const line = screen.getByText("Part 2 of 5");
    expect(line).toHaveClass("text-nevo-near-black/72");
    expect(line).not.toHaveClass("text-nevo-near-black/68");
  });


  it("draws 'See how this one went' as frame 18 does: sized to its words, 16px, 26 below", () => {
    me(
      <LessonPlayer
        lesson={lesson([FIVE[4]], { summary: { recap: "You learned how a leaf feeds." } })}
        plan={PLAN}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const see = screen.getByRole("button", { name: "See how this one went" });
    expect(see).toHaveClass("mt-[26px]", "px-[26px]", "text-base");
    expect(see).not.toHaveClass("w-full");
    expect(see).not.toHaveClass("mt-8");
  });

  it("draws the completion heading as frame 18 does on /me", () => {
    me(
      <LessonPlayer
        lesson={lesson([FIVE[4]], { summary: { recap: "You learned how a leaf feeds." } })}
        plan={PLAN}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const heading = screen.getByRole("heading", { name: "That's the lesson done." });
    expect(heading).toHaveClass(
      "mt-7",
      "sm:mt-9",
      "text-[22px]",
      "sm:text-[28px]",
      "xl:text-[30px]",
      "font-medium",
      "leading-[1.35]",
      "max-w-[290px]",
      "sm:max-w-[400px]",
      "xl:max-w-[440px]",
    );
    expect(heading).not.toHaveClass("font-semibold");
    expect(heading).not.toHaveClass("tracking-[-0.01em]");
    expect(heading).not.toHaveClass("text-[23px]");
  });

  it("leaves the school's completion as the check frame draws it", () => {
    render(<LessonPlayer lesson={lesson([FIVE[4]])} plan={PLAN} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("button", { name: "Back to lessons" })).toHaveClass(
      "mt-8",
      "w-full",
      "max-w-[300px]",
    );
    expect(screen.getByRole("heading", { name: "That's the lesson done." })).toHaveClass(
      "mt-7",
      "text-[23px]",
      "sm:text-[26px]",
      "font-semibold",
      "tracking-[-0.01em]",
    );
  });
});
