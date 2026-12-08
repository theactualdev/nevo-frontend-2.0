import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { LessonDetailResponse, LessonSegment } from "@/lib/api/lessons";
import type { InteractiveActivityVariant } from "@/lib/api/variants";

const { useLessonReview, useSegmentReview, setClassPractical } = vi.hoisted(() => ({
  useLessonReview: vi.fn(),
  useSegmentReview: vi.fn(),
  setClassPractical: vi.fn(),
}));
vi.mock("@/hooks/useLessonReview", () => ({ useLessonReview }));
vi.mock("@/hooks/useSegmentReview", () => ({ useSegmentReview }));
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return { ...actual, lessonsApi: { ...actual.lessonsApi, setClassPractical } };
});
vi.mock("@/components/shared/IllustrationWrapper", () => ({
  IllustrationWrapper: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} />,
}));

import { LiveLessonDetail } from "./LiveLessonDetail";
import { savedLine } from "./ClassPractical";

/**
 * C26 / L121: MARKING A SECTION AS A CLASS PRACTICAL, on C06b's section list.
 *
 * Lydia, 1 Dec: a bare mark saves and the details stay optional - "No new
 * screen." The control sits on the activity itself, in both of C06b's
 * states, and only where there is an activity: the server refuses a mark on
 * a section with no steps. "Saved to {class}'s class practicals" names every
 * class the lesson is open to (Lydia, L153, 8 Dec), and there is no "See
 * class practicals", because there is no list to open.
 */

const MARK = "Mark as a class practical";
const REMOVE = "Remove from class practicals";
const LINE = "Run it with the whole class, or let students do it on their own as usual.";
const FAILED = "That didn’t save, and nothing has changed. Try again in a moment.";

const ACTIVITY: InteractiveActivityVariant = {
  type: "activity",
  title: "Ramps",
  materials: [],
  steps: [{ id: "st-1", instruction: "Roll the car down the ramp." }],
};

const seg = (over: Partial<LessonSegment> = {}): LessonSegment =>
  ({
    id: "s-1",
    segmentKey: "k-1",
    contentType: "explanatory_text",
    sequenceOrder: 1,
    title: "Roll a toy car down ramps",
    body: "",
    availableModalities: [],
    comprehensionCheckpoints: [],
    needsReview: false,
    reviewReasons: [],
    textVariant: null,
    visualVariant: null,
    audioVariant: null,
    interactiveVariant: ACTIVITY,
    calculationVariant: null,
    ...over,
  }) as unknown as LessonSegment;

const lessonOf = (segments: LessonSegment[]) =>
  ({
    id: "l-9",
    title: "Forces and Motion",
    status: "completed",
    segmentCount: segments.length,
    segments,
    confirmationSummary: null,
  }) as unknown as LessonDetailResponse;

const PROGRESS = {
  lessonId: "l-9",
  classId: "c-1",
  assignedStudentCount: 7,
  slowestSegmentId: null,
  slowdownNote: null,
  segments: [
    {
      segmentId: "s-1",
      segmentKey: "k-1",
      title: "Roll a toy car down ramps",
      sequenceOrder: 1,
      assignedStudentCount: 7,
      completionCount: 3,
      completionRate: 3 / 7,
      averageTimeSeconds: null,
      slowdownCount: 0,
      note: null,
    },
  ],
};

const show = (
  segments: LessonSegment[],
  progress?: typeof PROGRESS,
  classes?: { id: string; name: string }[],
) =>
  render(
    <LiveLessonDetail
      lesson={lessonOf(segments)}
      modules={[]}
      assignments={[]}
      progress={progress as never}
      classes={classes}
    />,
  );

const saved = (suitable: boolean) => ({
  lessonId: "l-9",
  segmentId: "s-1",
  suitable,
  materials: [],
  requirements: [],
  safety: null,
  approvedBy: "t-1",
  approvedAt: "2026-12-02T10:00:00Z",
});

/** The section's own row, found from its title. */
const row = (title: string) => {
  let el: HTMLElement | null = screen.getByText(title);
  while (el && !el.className.includes("px-[18px]")) el = el.parentElement;
  if (!el) throw new Error(`no row for ${title}`);
  return el;
};

beforeEach(() => {
  setClassPractical.mockReset();
  useLessonReview.mockReturnValue({
    keyPoints: [],
    outstanding: 0,
    ready: true,
    hadReview: false,
    loading: false,
    failed: false,
    working: null,
    actionFailed: null,
    accept: vi.fn(),
    amend: vi.fn(),
    remove: vi.fn(),
    refresh: vi.fn(),
    signedOff: null,
    missingKeyPoints: 0,
  });
  useSegmentReview.mockReturnValue({
    outstanding: [],
    remaining: 0,
    ready: true,
    approving: null,
    failed: null,
    approve: vi.fn(),
    isApproved: () => true,
  });
});

describe("where the control is drawn", () => {
  it.each([
    ["What’s inside", undefined],
    ["How the class moved through it", PROGRESS],
  ])("is on a section with an activity under %s", (heading, progress) => {
    show([seg()], progress);

    expect(screen.getByRole("heading", { name: new RegExp(heading) })).toBeInTheDocument();
    expect(
      within(row("Roll a toy car down ramps")).getByRole("button", { name: MARK }),
    ).toBeInTheDocument();
  });

  it("is not on a section with no activity - the server would refuse the mark", () => {
    show([
      seg(),
      seg({ id: "s-2", sequenceOrder: 2, title: "No interactive part", interactiveVariant: null }),
      seg({
        id: "s-3",
        sequenceOrder: 3,
        title: "A question, not an activity",
        interactiveVariant: {
          type: "practice_problem",
          prompt: "What is a force?",
          expectedInteraction: "teacher_review",
          options: [],
          answerKey: null,
          instructions: null,
        },
      }),
      seg({
        id: "s-4",
        sequenceOrder: 4,
        title: "An activity with no steps",
        interactiveVariant: { ...ACTIVITY, steps: [] },
      }),
    ]);

    expect(screen.getAllByRole("button", { name: MARK })).toHaveLength(1);
    for (const title of ["No interactive part", "A question, not an activity", "An activity with no steps"]) {
      expect(within(row(title)).queryByRole("button", { name: MARK })).not.toBeInTheDocument();
    }
  });
});

describe("marking a section", () => {
  it("sends a bare mark - no materials, no requirements - for this section", async () => {
    setClassPractical.mockResolvedValue(saved(true));
    show([seg()]);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    expect(await screen.findByText(LINE)).toBeInTheDocument();
    expect(setClassPractical).toHaveBeenCalledTimes(1);
    expect(setClassPractical).toHaveBeenCalledWith("l-9", "s-1", { suitable: true });
  });

  it("tags the section and says what a mark allows, with the way to take it off", async () => {
    setClassPractical.mockResolvedValue(saved(true));
    show([seg()], PROGRESS);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    const r = row("Roll a toy car down ramps");
    expect(await within(r).findByText("Class practical")).toBeInTheDocument();
    expect(within(r).getByText(LINE)).toBeInTheDocument();
    expect(within(r).getByRole("button", { name: REMOVE })).toBeInTheDocument();
    expect(within(r).queryByRole("button", { name: MARK })).not.toBeInTheDocument();
    // The tag arrives, because it was just marked.
    expect(within(r).getByText("Class practical").className).toMatch(/(^|\s)animate-nevo-pop(\s|$)/);
  });

  it("says it is saved to the class the lesson is open to, as C26 draws it", async () => {
    setClassPractical.mockResolvedValue(saved(true));
    show([seg()], PROGRESS, [{ id: "c-1", name: "JSS 2A" }]);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    const r = row("Roll a toy car down ramps");
    expect(await within(r).findByText("Saved to JSS 2A's class practicals")).toBeInTheDocument();
    expect(within(r).getByText(LINE)).toBeInTheDocument();
  });

  it("names every class when the lesson is open to several (L153)", async () => {
    setClassPractical.mockResolvedValue(saved(true));
    show([seg()], PROGRESS, [
      { id: "c-1", name: "JSS 2A" },
      { id: "c-2", name: "JSS 2B" },
      { id: "c-3", name: "JSS 3A" },
    ]);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    expect(
      await screen.findByText("Saved to JSS 2A's, JSS 2B's and JSS 3A's class practicals"),
    ).toBeInTheDocument();
  });

  it("names no class for a lesson open to none, and offers no list", async () => {
    setClassPractical.mockResolvedValue(saved(true));
    show([seg()]);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    await screen.findByText(LINE);
    expect(screen.queryByText(/Saved to/)).not.toBeInTheDocument();
    expect(screen.queryByText(/See class practicals/)).not.toBeInTheDocument();
  });

  it("says nothing about where it is saved before it is marked", () => {
    show([seg()], PROGRESS, [{ id: "c-1", name: "JSS 2A" }]);

    expect(screen.queryByText(/Saved to/)).not.toBeInTheDocument();
  });

  it("leaves the section unmarked when the mark did not save, and says so", async () => {
    setClassPractical.mockRejectedValue(new Error("422"));
    show([seg()]);

    fireEvent.click(screen.getByRole("button", { name: MARK }));

    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: MARK })).toBeEnabled();
    expect(screen.queryByText("Class practical")).not.toBeInTheDocument();
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });
});

describe("a section already marked", () => {
  const marked = (suitable: boolean) =>
    seg({
      classPractical: {
        suitable,
        materials: [],
        requirements: [],
        safety: null,
        approvedBy: "t-2",
        approvedAt: "2026-12-01T09:00:00Z",
      },
    });

  it("opens marked, as the server says, with the tag still", () => {
    show([marked(true)]);

    const r = row("Roll a toy car down ramps");
    expect(within(r).getByText("Class practical").className).not.toMatch(/animate-nevo-pop/);
    expect(within(r).getByText(LINE)).toBeInTheDocument();
    expect(within(r).queryByRole("button", { name: MARK })).not.toBeInTheDocument();
  });

  it("opens saying where it is saved, every class named", () => {
    show([marked(true)], undefined, [
      { id: "c-1", name: "JSS 2A" },
      { id: "c-2", name: "JSS 2B" },
    ]);

    const r = row("Roll a toy car down ramps");
    expect(within(r).getByText("Saved to JSS 2A's and JSS 2B's class practicals")).toBeInTheDocument();
  });

  it("opens unmarked when the decision on record is not suitable", () => {
    show([marked(false)]);

    expect(screen.getByRole("button", { name: MARK })).toBeInTheDocument();
    expect(screen.queryByText("Class practical")).not.toBeInTheDocument();
  });

  it("takes the mark off with suitable false, and the mark comes back as a choice", async () => {
    setClassPractical.mockResolvedValue(saved(false));
    show([marked(true)]);

    fireEvent.click(screen.getByRole("button", { name: REMOVE }));

    expect(await screen.findByRole("button", { name: MARK })).toBeInTheDocument();
    expect(setClassPractical).toHaveBeenCalledWith("l-9", "s-1", { suitable: false });
    expect(screen.queryByText("Class practical")).not.toBeInTheDocument();
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });

  it("keeps the mark when taking it off did not save", async () => {
    setClassPractical.mockRejectedValue(new Error("500"));
    show([marked(true)]);

    fireEvent.click(screen.getByRole("button", { name: REMOVE }));

    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByText("Class practical")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: REMOVE })).toBeEnabled();
  });
});

describe("savedLine", () => {
  it("is the frame's line for one class", () => {
    expect(savedLine(["JSS 2A"])).toBe("Saved to JSS 2A's class practicals");
  });

  it("names two with an and, and more with commas before it", () => {
    expect(savedLine(["JSS 2A", "JSS 2B"])).toBe("Saved to JSS 2A's and JSS 2B's class practicals");
    expect(savedLine(["A", "B", "C", "D"])).toBe("Saved to A's, B's, C's and D's class practicals");
  });

  it("is nothing for no class, and leaves out a blank name", () => {
    expect(savedLine([])).toBeNull();
    expect(savedLine(["  "])).toBeNull();
    expect(savedLine([" JSS 2A ", ""])).toBe("Saved to JSS 2A's class practicals");
  });
});
