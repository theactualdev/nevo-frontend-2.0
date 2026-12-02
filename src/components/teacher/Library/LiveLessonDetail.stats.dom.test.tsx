import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { LessonDetailResponse } from "@/lib/api/lessons";

const { useLessonReview, useSegmentReview } = vi.hoisted(() => ({
  useLessonReview: vi.fn(),
  useSegmentReview: vi.fn(),
}));
vi.mock("@/hooks/useLessonReview", () => ({ useLessonReview }));
vi.mock("@/hooks/useSegmentReview", () => ({ useSegmentReview }));
vi.mock("@/components/shared/IllustrationWrapper", () => ({
  IllustrationWrapper: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} />,
}));

import { LiveLessonDetail } from "./LiveLessonDetail";

/**
 * C06b'S THREE CARDS (tl-c06b-02): Assigned to, Finished so far, Opened.
 *
 * Lydia, 19 Nov (L18): ship Assigned to alone and add the other two when the
 * server sends them. S1 (backend b9142de) sends both on the class progress
 * read - `finishedStudentCount` and `openedAt` - so each is drawn from its
 * own field, and only where that field says something.
 */

const LESSON = {
  id: "l-9",
  title: "Forces and Motion",
  status: "completed",
  segmentCount: 1,
  segments: [],
  confirmationSummary: null,
} as unknown as LessonDetailResponse;

const CLASSES = [
  { id: "c-1", name: "JSS 2A", studentCount: 28 },
  { id: "c-2", name: "JSS 2B", studentCount: 30 },
];

const yesterdayAtEight = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(8, 0, 0, 0);
  return d.toISOString();
};

const progress = (over: Record<string, unknown> = {}) => ({
  lessonId: "l-9",
  classId: "c-1",
  assignedStudentCount: 28,
  finishedStudentCount: 18,
  openedAt: yesterdayAtEight(),
  segments: [],
  slowestSegmentId: null,
  slowdownNote: null,
  ...over,
});

const show = (p: unknown, classes = CLASSES) =>
  render(
    <LiveLessonDetail
      lesson={LESSON}
      modules={[]}
      assignments={[]}
      classes={classes}
      progress={p as never}
    />,
  );

const card = (attr: string) => document.querySelector(`[${attr}]`) as HTMLElement | null;

beforeEach(() => {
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

describe("Finished so far", () => {
  it("is the server's count out of the children it counted, and the class it is for", () => {
    show(progress());

    const finished = card("data-finished");
    expect(finished).not.toBeNull();
    expect(finished!).toHaveTextContent("Finished so far");
    expect(finished!).toHaveTextContent("18 of 28 · JSS 2A");
  });

  it("says Finished and the count alone at tablet width for one class, as the tablet frame draws it", () => {
    show(progress(), [CLASSES[0]]);

    const finished = card("data-finished")!;
    expect(screen.getByText("Finished").className).toMatch(/(^|\s)xl:hidden(\s|$)/);
    expect(screen.getByText("Finished so far").className).toMatch(/(^|\s)hidden(\s|$)/);
    const named = Array.from(finished.querySelectorAll("span")).find((s) => s.textContent === " · JSS 2A");
    expect(named?.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(named?.className).toMatch(/(^|\s)xl:inline(\s|$)/);
  });

  // Hub, 2 Dec: under "JSS 2A · JSS 2B" a bare "18 of 28" reads as both
  // classes, so with more than one the class shows at every width.
  it("names the class at tablet width too when the lesson went to more than one", () => {
    show(progress());

    expect(card("data-assigned-to")!).toHaveTextContent("JSS 2A · JSS 2B");
    const named = Array.from(card("data-finished")!.querySelectorAll("span")).find(
      (s) => s.textContent === " · JSS 2A",
    );
    expect(named).toBeDefined();
    expect(named!.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it("is not drawn without a progress read", () => {
    show(null);

    expect(card("data-assigned-to")).not.toBeNull();
    expect(card("data-finished")).toBeNull();
    expect(card("data-opened")).toBeNull();
  });

  it("is not drawn over a class with nobody counted", () => {
    show(progress({ assignedStudentCount: 0, finishedStudentCount: 0 }));

    expect(card("data-finished")).toBeNull();
  });

  it("names no class it cannot find among the lesson's", () => {
    show(progress({ classId: "c-9" }));

    expect(card("data-finished")!).toHaveTextContent(/^FinishedFinished so far18 of 28$/);
  });
});

describe("Opened", () => {
  it("says when the lesson opened to the class, in the frame's shape", () => {
    show(progress());

    const opened = card("data-opened");
    expect(opened).not.toBeNull();
    expect(opened!).toHaveTextContent("Opened");
    expect(opened!).toHaveTextContent(/Yesterday, 8:00\sAM/);
  });

  it("is desktop only - the tablet frame draws two cards", () => {
    show(progress());

    expect(card("data-opened")!.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(card("data-opened")!.className).toMatch(/(^|\s)xl:block(\s|$)/);
  });

  it("is not drawn when nobody in the class has the lesson", () => {
    show(progress({ openedAt: null }));

    expect(card("data-opened")).toBeNull();
    expect(card("data-finished")).not.toBeNull();
  });

  it("is not drawn for a scheduled lesson that has not opened yet", () => {
    show(progress({ openedAt: new Date(Date.now() + 2 * 86_400_000).toISOString() }));

    expect(card("data-opened")).toBeNull();
    expect(screen.queryByText("Opened")).not.toBeInTheDocument();
  });
});
