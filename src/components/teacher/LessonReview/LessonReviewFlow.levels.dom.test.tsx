import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type {
  CheckReviewItem,
  LessonReview,
  LessonSegment,
} from "@/lib/api/lessons";

const api = vi.hoisted(() => ({
  detail: vi.fn(),
  review: vi.fn(),
  approveAllKeyPoints: vi.fn(),
  approveAllChecks: vi.fn(),
  approveAllGuidedSteps: vi.fn(),
  approveAllCalculationParts: vi.fn(),
  approveAllRewrites: vi.fn(),
  amendKeyPoint: vi.fn(),
  resolveMissingKeyPoint: vi.fn(),
  editRewrite: vi.fn(),
  setCheckLevel: vi.fn(),
}));
vi.mock("@/lib/api/lessons", () => ({ lessonsApi: api }));
// No new captions here (Q10's are tested in the media file); never the network.
vi.mock("@/lib/api/media", async (actual) => ({
  ...(await actual<typeof import("@/lib/api/media")>()),
  mediaApi: { captions: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/hooks/useHydrated", () => ({ useHydrated: () => true }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { LessonReviewRoute } from "./LessonReviewRoute";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * C24, Checks Review - Level Tags (1397ec4; Lydia's test 6), as far as the
 * server goes on 5 Nov (backend #8).
 *
 * What is pinned: the level a check asks for shows under its answer, in the
 * frame's words; a check with no level shows nothing (rule 5); a check whose
 * level Nevo inferred is in what the one press accepts, so the list is not
 * called "Answers Nevo wrote"; and nothing offers to change a level or sign it
 * off apart from its answer, because no route does either (rule 10, held).
 */

const HASH_K = "a".repeat(64);
const HASH_C = "c".repeat(64);
const HASH_G = "d".repeat(64);

const seg = (n: number): LessonSegment =>
  ({
    id: `s-${n}`,
    segmentKey: `k-${n}`,
    contentType: "explanatory_text",
    sequenceOrder: n,
    title: `Part ${n}`,
    body: `Body of part ${n}.`,
    availableModalities: ["text"],
    comprehensionCheckpoints: [],
    needsReview: false,
    reviewReasons: [],
    approved: true,
    approvedAt: null,
    depthVariants: null,
  }) as unknown as LessonSegment;

const SEGMENTS = [seg(1), seg(2)];

const lesson = {
  id: "l-1",
  title: "Photosynthesis in Leaves",
  subject: "Biology",
  status: "completed",
  segmentCount: 2,
  segments: SEGMENTS,
  modules: [],
  confirmationSummary: null,
};

const check = (n: number, over: Partial<CheckReviewItem> = {}): CheckReviewItem => ({
  segmentId: `s-${n}`,
  segmentTitle: `Part ${n}`,
  questionId: `q-${n}`,
  questionPrompt: `What do leaves need, question ${n}?`,
  questionAnswerType: "single_choice",
  questionOptions: [
    { value: "a", label: "Light" },
    { value: "b", label: "Salt" },
  ],
  questionAnswerKey: "a",
  teacherReviewed: false,
  markable: true,
  ...over,
});

const signoff = (kind: "key_points" | "checks" | "guided_steps", hash: string) => ({
  id: `so-${kind}`,
  kind,
  approvedBy: "t-1",
  approvedByName: "Ms. Adeyemi",
  approvedAt: "2026-10-27T10:00:00Z",
  contentHash: hash,
  current: true,
});

const reviewOf = (over: Partial<LessonReview> = {}): LessonReview => ({
  lessonId: "l-1",
  title: "Photosynthesis in Leaves",
  outstandingCount: 0,
  keyPointCount: 0,
  readyToAssign: false,
  keyPoints: [],
  keyPointsContentHash: HASH_K,
  rewritesContentHash: "",
  keyPointApproval: signoff("key_points", HASH_K),
  rewriteApproval: null,
  missingKeyPointSegmentIds: [],
  rewriteCount: 0,
  pendingRewriteCount: 0,
  reviewComplete: false,
  checks: [check(1), check(2)],
  checksContentHash: HASH_C,
  checksApproval: null,
  guidedSteps: [],
  guidedStepsContentHash: HASH_G,
  guidedStepsApproval: null,
  ...over,
});

const open = async (step?: 1 | 2 | 3 | 4 | 5) => {
  render(<LessonReviewRoute lessonId="l-1" step={step} />);
  await screen.findByRole("navigation", { name: "Lesson review steps" });
};

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  clearSession();
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
  api.detail.mockResolvedValue(lesson);
  api.review.mockResolvedValue(reviewOf());
});

const openCheck = (n: number) =>
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`question ${n}\\?`) }));

describe("the level a check asks for", () => {
  it("shows under the answer in the opened check, in the frame's words", async () => {
    api.review.mockResolvedValue(
      reviewOf({
        checks: [
          check(1, { masteryLevel: "knowledge", masteryLevelAuthoredBy: "nevo" }),
          check(2, { masteryLevel: "application", masteryLevelAuthoredBy: "nevo" }),
        ],
      }),
    );
    await open(3);
    openCheck(1);
    openCheck(2);

    expect(screen.getAllByText("The level")).toHaveLength(2);
    expect(screen.getByText("Knowing and understanding")).toBeInTheDocument();
    expect(screen.getByText("Application")).toBeInTheDocument();
  });

  it("names analysis as the frame does", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "analysis", masteryLevelAuthoredBy: "person" })] }),
    );
    await open(3);
    openCheck(1);

    expect(screen.getByText("Analysis and evaluation")).toBeInTheDocument();
  });

  /* Lydia, 2 Nov: the one-line row is the question and its answer. */
  it("keeps the level off the one-line row", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "application", masteryLevelAuthoredBy: "nevo" })] }),
    );
    await open(3);

    const row = screen.getByRole("button", { name: /question 1\?/ });
    expect(within(row).queryByText("Application")).toBeNull();
  });

  /* Rule 5: a lesson uploaded before levels has none, and none is invented. */
  it("draws nothing for a check with no level, or one the frame has no word for", async () => {
    api.review.mockResolvedValue(
      reviewOf({
        checks: [
          check(1),
          check(2, { masteryLevel: null }),
        ],
      }),
    );
    await open(3);
    openCheck(1);
    openCheck(2);

    expect(screen.queryByText("The level")).toBeNull();
    expect(screen.queryByText(/level it asks for/)).toBeNull();
  });

  it("says the step shows the level only when a check has one", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "knowledge", masteryLevelAuthoredBy: "nevo" })] }),
    );
    await open(3);

    expect(
      // Lydia's words, 7 Nov (6a).
      screen.getByText(/^Each check shows the answer Nevo will mark against and the level it asks for\./),
    ).toBeInTheDocument();
  });

  /* Lydia's 6a (7 Nov), word for word, where the checks also have guiding questions. */
  it("is Lydia's 6a where the checks have guiding questions too", async () => {
    api.review.mockResolvedValue(
      reviewOf({
        checks: [check(1, { masteryLevel: "knowledge", masteryLevelAuthoredBy: "nevo" })],
        guidedSteps: [
          {
            segmentId: "s-1",
            segmentTitle: "Part 1",
            questionId: "q-1",
            questionPrompt: "What do leaves need, question 1?",
            reviewStatus: "pending_review",
            steps: [{ id: "g-1", prompt: "Where does energy come from?", answerType: "text", answerKey: "the sun" }],
            answerLeakageStepIds: [],
          },
        ],
      }),
    );
    await open(3);

    expect(
      screen.getByText(
        /^Each check shows the answer Nevo will mark against, the level it asks for, and the guiding questions it asks a child who misses it\./,
      ),
    ).toBeInTheDocument();
  });
});

describe("what the one press accepts", () => {
  /*
   * Backend _checks_material: a check whose answer came from the file but
   * whose level Nevo inferred is in the sign-off. "Answers Nevo wrote" would
   * say something untrue about its answer.
   */
  it("is not called 'Answers Nevo wrote' when a level Nevo inferred is in it", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "application", masteryLevelAuthoredBy: "nevo" })] }),
    );
    await open(3);

    expect(screen.getByText("What Nevo wrote, yours to accept")).toBeInTheDocument();
    expect(screen.queryByText("Answers Nevo wrote - yours to accept")).toBeNull();
  });

  it("keeps its old name when no level waits on it", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "application", masteryLevelAuthoredBy: "person" })] }),
    );
    await open(3);

    expect(screen.getByText("Answers Nevo wrote - yours to accept")).toBeInTheDocument();
  });

  /*
   * Lydia, 5 Nov: no separate level sign-off, ever. "Change level" is an
   * edit (below), never an approval of its own.
   */
  it("offers no way to accept a level apart from its answer", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1, { masteryLevel: "application", masteryLevelAuthoredBy: "nevo" })] }),
    );
    await open(3);
    openCheck(1);

    expect(screen.queryByRole("button", { name: /looks right/i })).toBeNull();
    expect(screen.queryByText(/separate calls/i)).toBeNull();
  });
});

/*
 * C24's "Change level" (41c2f83; Lydia, 5 Nov: "yes to a teacher being able
 * to change one ... an edit on an item, not a new approval act").
 */
describe("changing a check's level", () => {
  const withLevel = (over: Partial<CheckReviewItem> = {}) =>
    reviewOf({ checks: [check(1, { masteryLevel: "application", masteryLevelAuthoredBy: "nevo", ...over })] });

  it("opens the frame's picker, the current level marked", async () => {
    api.review.mockResolvedValue(withLevel());
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));

    const picker = screen.getByRole("group", { name: "Which level does this check ask for?" });
    expect(within(picker).getByRole("button", { name: "Application" })).toHaveAttribute("aria-pressed", "true");
    expect(within(picker).getByRole("button", { name: "Knowing and understanding" })).toHaveAttribute("aria-pressed", "false");
    expect(within(picker).getByRole("button", { name: "Analysis and evaluation" })).toBeInTheDocument();
  });

  it("saves a section's check with its section, and shows what the server now says", async () => {
    api.review.mockResolvedValue(withLevel());
    api.setCheckLevel.mockResolvedValue(withLevel({ masteryLevel: "analysis", masteryLevelAuthoredBy: "person" }));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Analysis and evaluation" }));

    await waitFor(() =>
      expect(api.setCheckLevel).toHaveBeenCalledWith("l-1", "q-1", {
        scope: "checkpoint",
        masteryLevel: "analysis",
        segmentId: "s-1",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("group", { name: /Which level/ })).toBeNull());
    expect(screen.getByText("Analysis and evaluation")).toBeInTheDocument();
  });

  /* 422 assessment_has_no_segment: an end-of-lesson question names no section. */
  it("sends no section for an end-of-lesson question", async () => {
    api.review.mockResolvedValue(withLevel({ scope: "assessment", segmentId: "l-1" }));
    api.setCheckLevel.mockResolvedValue(withLevel({ scope: "assessment", segmentId: "l-1", masteryLevel: "knowledge" }));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Knowing and understanding" }));

    await waitFor(() =>
      expect(api.setCheckLevel).toHaveBeenCalledWith("l-1", "q-1", { scope: "assessment", masteryLevel: "knowledge" }),
    );
  });

  it("says when it didn't save, and the level stays as it was", async () => {
    api.review.mockResolvedValue(withLevel());
    api.setCheckLevel.mockRejectedValue(new Error("409"));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Knowing and understanding" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn’t save, so the level is as it was. Try again.",
    );
    expect(screen.getByRole("button", { name: "Application" })).toHaveAttribute("aria-pressed", "true");
  });

  it("closes without saving when the current level is chosen", async () => {
    api.review.mockResolvedValue(withLevel());
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Application" }));

    expect(screen.queryByRole("group", { name: /Which level/ })).toBeNull();
    expect(api.setCheckLevel).not.toHaveBeenCalled();
  });

  /*
   * C24's note (7 Nov): "no option goes unpressable while one is saving - a
   * teacher who taps the wrong level can tap the right one straight away".
   */
  it("says Saving on the tapped level, fills it, and leaves every level pressable", async () => {
    api.review.mockResolvedValue(withLevel());
    api.setCheckLevel.mockImplementation(() => new Promise(() => {}));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Analysis and evaluation" }));

    const picker = screen.getByRole("group", { name: "Which level does this check ask for?" });
    const saving = within(picker).getByRole("button", { name: /Analysis and evaluation/ });
    await waitFor(() => expect(saving).toHaveTextContent("Saving"));
    expect(saving).toHaveAttribute("aria-pressed", "true");
    expect(within(picker).getByRole("button", { name: "Application" })).toHaveAttribute("aria-pressed", "false");
    for (const b of within(picker).getAllByRole("button")) expect(b).not.toBeDisabled();
    // Never the old word, and never an ellipsis standing in for the level.
    expect(picker.textContent).not.toMatch(/Saving…/);
  });

  it("sends the level tapped last once the first save lands - never two at once", async () => {
    api.review.mockResolvedValue(withLevel());
    let landFirst: (r: LessonReview) => void = () => {};
    api.setCheckLevel
      .mockImplementationOnce(() => new Promise<LessonReview>((res) => (landFirst = res)))
      .mockResolvedValueOnce(withLevel({ masteryLevel: "knowledge", masteryLevelAuthoredBy: "person" }));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Analysis and evaluation" }));
    // The wrong one: the teacher taps the right one straight away.
    fireEvent.click(screen.getByRole("button", { name: /Knowing and understanding/ }));

    await waitFor(() => expect(api.setCheckLevel).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /Knowing and understanding/ })).toHaveTextContent("Saving");

    landFirst(withLevel({ masteryLevel: "analysis", masteryLevelAuthoredBy: "person" }));
    await waitFor(() => expect(api.setCheckLevel).toHaveBeenCalledTimes(2));
    expect(api.setCheckLevel).toHaveBeenLastCalledWith("l-1", "q-1", {
      scope: "checkpoint",
      masteryLevel: "knowledge",
      segmentId: "s-1",
    });
    await waitFor(() => expect(screen.queryByRole("group", { name: /Which level/ })).toBeNull());
    expect(screen.getByText("Knowing and understanding")).toBeInTheDocument();
  });

  it("says a failure even when an earlier tap in the same run saved", async () => {
    api.review.mockResolvedValue(withLevel());
    let landFirst: (r: LessonReview) => void = () => {};
    api.setCheckLevel
      .mockImplementationOnce(() => new Promise<LessonReview>((res) => (landFirst = res)))
      .mockRejectedValueOnce(new Error("500"));
    await open(3);
    openCheck(1);
    fireEvent.click(screen.getByRole("button", { name: "Change level" }));
    fireEvent.click(screen.getByRole("button", { name: "Analysis and evaluation" }));
    fireEvent.click(screen.getByRole("button", { name: /Knowing and understanding/ }));
    landFirst(withLevel({ masteryLevel: "analysis", masteryLevelAuthoredBy: "person" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn’t save, so the level is as it was. Try again.",
    );
    // What is filled is what the server now holds: the first tap's level.
    expect(screen.getByRole("button", { name: "Analysis and evaluation" })).toHaveAttribute("aria-pressed", "true");
  });

  it("is not offered on a check with no level", async () => {
    api.review.mockResolvedValue(reviewOf({ checks: [check(1)] }));
    await open(3);
    openCheck(1);

    expect(screen.queryByRole("button", { name: "Change level" })).toBeNull();
  });
});
