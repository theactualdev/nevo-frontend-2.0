import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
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
  concept: vi.fn(),
  approveTransferSet: vi.fn(),
  replaceTransferPart: vi.fn(),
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
 * C25, Transfer Question Review (1397ec4; Lydia's test 5), as far as the
 * server goes on 5 Nov (backend #8).
 *
 * What is pinned: a concept's transfer items are drawn as the set - situation
 * one, situation two, the question, and the judgement question (SCRUM-295,
 * 7 Nov) - under the concept's name; none is drawn twice, and the one press
 * counts all four; each part's answer is a tap away; the heading never shows
 * an id; and nothing approves a set apart (a set signs off with the checks)
 * or replaces a part (ruled in, no route yet).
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

const transfer = (
  kind: "application_a" | "application_b" | "comparison" | "judgement",
  prompt: string,
  over: Partial<CheckReviewItem> = {},
): CheckReviewItem =>
  check(0, {
    segmentId: "l-1",
    segmentTitle: "End-of-lesson check",
    scope: "assessment",
    questionId: `transfer-${kind}`,
    questionPrompt: prompt,
    questionOptions: [
      { value: "a", label: `Right for ${kind}` },
      { value: "b", label: `Wrong for ${kind}` },
      { value: "c", label: `Also wrong for ${kind}` },
    ],
    questionAnswerKey: "a",
    masteryLevel: kind.startsWith("application") ? "application" : "analysis",
    masteryLevelAuthoredBy: "nevo",
    transferKind: kind,
    transferContext: `A context for ${kind}`,
    sourceSegmentId: "s-1",
    ...over,
  });

const SET = [
  transfer("application_a", "A recipe for 4 uses 200 g of rice. How much for 6?"),
  transfer("application_b", "On a map 2 cm is 5 km. How far is 7 cm?"),
  transfer("comparison", "What is the same about how you'd work out both?"),
  transfer("judgement", "Which step went wrong in this working?"),
];

const withConcepts = () => {
  const segs = [
    { ...SEGMENTS[0], conceptId: "c-prop" },
    { ...SEGMENTS[1], conceptId: "c-other" },
  ];
  api.detail.mockResolvedValue({ ...lesson, segments: segs });
};

/** C24's link from the checks step to the set's own screen (C25). */
const TO_THE_SET = "A transfer question is reviewed on its own screen";

const openTheSet = async () => {
  await open(3);
  fireEvent.click(await screen.findByRole("button", { name: TO_THE_SET }));
  return screen.findByRole("region", { name: /· transfer question$/ });
};

/*
 * C25, Transfer Question Review, as drawn on 7 Nov (8d421d3): the four parts
 * on a screen of their own, reached from the checks step by C24's line and
 * left by "Back to the checks". The REDUCED build (Hub, 28 Nov): no set
 * approval and no "Change one" until a route does either (S40).
 */
describe("a transfer set", () => {
  beforeEach(() => {
    withConcepts();
    api.concept.mockResolvedValue({ id: "c-prop", name: "Proportion" });
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), check(2), ...SET] }));
  });

  it("is reached from the checks step by C24's line, and left by Back to the checks", async () => {
    const set = await openTheSet();

    expect(within(set).getByRole("heading", { name: "One idea, four parts" })).toHaveFocus();
    // A screen of its own: the steps and their press are not on it.
    expect(screen.queryByRole("navigation", { name: "Lesson review steps" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Accept all/ })).toBeNull();

    fireEvent.click(within(set).getByRole("button", { name: "Back to the checks" }));
    expect(await screen.findByRole("navigation", { name: "Lesson review steps" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept all 6 checks" })).toBeInTheDocument();
  });

  it("is headed by its concept and draws its four parts in C25's words", async () => {
    const set = await openTheSet();

    expect(set).toHaveAccessibleName("Proportion · transfer question");
    expect(within(set).getByText("Proportion · transfer question")).toBeInTheDocument();
    expect(
      within(set).getByText(
        "Read all four together. The two situations should feel different on the surface but need the same idea; the comparison should point at that idea; the judgement should give the child something to find and a reason to give.",
      ),
    ).toBeInTheDocument();
    expect(within(set).getByText("Application one").closest("div")).toHaveTextContent(
      "A recipe for 4 uses 200 g of rice. How much for 6?",
    );
    expect(within(set).getByText("Application two").closest("div")).toHaveTextContent(
      "On a map 2 cm is 5 km. How far is 7 cm?",
    );
    expect(within(set).getByText("The comparison").closest("div")).toHaveTextContent(
      "What is the same about how you'd work out both?",
    );
    expect(within(set).getByText("The judgement").closest("div")).toHaveTextContent(
      "Which step went wrong in this working?",
    );
    // The 5 Nov frame's words are gone.
    expect(within(set).queryByText(/Situation one|two unlike situations|The question$|The judgement question/)).toBeNull();
    expect(screen.queryByText(/diagnos/i)).toBeNull();
    expect(api.concept).toHaveBeenCalledWith("c-prop");
  });

  it("takes the concept's name from the review when it sends one", async () => {
    api.review.mockResolvedValue(
      reviewOf({
        checks: [check(1), ...SET.map((c) => ({ ...c, conceptId: "c-prop", conceptName: "Ratio and proportion" }))],
      }),
    );
    const set = await openTheSet();

    expect(set).toHaveAccessibleName("Ratio and proportion · transfer question");
  });

  it("is in neither the checks lists nor drawn twice", async () => {
    await open(3);
    await screen.findByRole("button", { name: TO_THE_SET });
    expect(screen.queryByText("A recipe for 4 uses 200 g of rice. How much for 6?")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: TO_THE_SET }));
    await screen.findByRole("heading", { name: "One idea, four parts" });
    expect(screen.getAllByText("A recipe for 4 uses 200 g of rice. How much for 6?")).toHaveLength(1);
  });

  /* The server's count: the press signs all six - two checks and the set. */
  it("is counted in what the one press accepts", async () => {
    await open(3);

    expect(await screen.findByRole("button", { name: "Accept all 6 checks" })).toBeInTheDocument();
  });

  it("keeps each part's answer one tap away", async () => {
    const set = await openTheSet();

    expect(within(set).queryByText("Right for application_a")).toBeNull();
    fireEvent.click(within(set).getAllByRole("button", { name: "Show the answer" })[0]);
    expect(within(set).getByText("Right for application_a")).toBeInTheDocument();
  });

});

/*
 * S40 (backend f8c9e0a; Hub, 1 Dec): C25's two set controls, and the two lines
 * that describe them, as drawn. "These work as a set" approves the four parts
 * as one; "Change one" makes a new version of the part chosen - by the names
 * the screen gives the parts, since C25 draws no choice and the route needs
 * one - and a new part that does not pair changes nothing, and says so.
 */
describe("a transfer set's own controls", () => {
  const SET_LINE =
    "Reviewed as a set - the two applications, the comparison and the judgement stand or change together.";
  const PAIRING =
    "If you change a situation, the pairing is checked again - two situations that are too alike don\u2019t test transfer.";
  const NOTHING_CHANGED = "That didn\u2019t go through, and nothing has changed. Try again in a moment.";
  const approvedSet = (): CheckReviewItem[] => SET.map((c) => ({ ...c, authoredBy: "person" }));
  const result = (checks: CheckReviewItem[]) => ({
    lessonId: "l-1",
    conceptId: "c-prop",
    approved: true,
    items: [],
    review: reviewOf({ checks: [check(1), check(2), ...checks] }),
  });
  const region = () => screen.getByRole("region", { name: /· transfer question$/ });

  beforeEach(() => {
    withConcepts();
    api.concept.mockResolvedValue({ id: "c-prop", name: "Proportion" });
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), check(2), ...SET] }));
  });

  it("are drawn as C25 draws them, with the two lines that describe them", async () => {
    const set = await openTheSet();

    expect(within(set).getByText(SET_LINE)).toBeInTheDocument();
    expect(within(set).getByText(PAIRING)).toBeInTheDocument();
    expect(within(set).getByRole("button", { name: "These work as a set" })).toHaveAttribute("aria-pressed", "false");
    expect(within(set).getByRole("button", { name: "Change one" })).toHaveAttribute("aria-expanded", "false");
  });

  it("approve the four parts as one, and the set then reads approved", async () => {
    api.approveTransferSet.mockResolvedValue(result(approvedSet()));
    const set = await openTheSet();

    fireEvent.click(within(set).getByRole("button", { name: "These work as a set" }));

    expect(api.approveTransferSet).toHaveBeenCalledWith("l-1", "c-prop");
    await waitFor(() =>
      expect(within(region()).getByRole("button", { name: "These work as a set" })).toHaveAttribute("aria-pressed", "true"),
    );
    expect(within(region()).getByRole("button", { name: "These work as a set" })).toBeDisabled();
  });

  it("read a set approved on an earlier visit as approved", async () => {
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), check(2), ...approvedSet()] }));
    const set = await openTheSet();

    expect(within(set).getByRole("button", { name: "These work as a set" })).toHaveAttribute("aria-pressed", "true");
  });

  it("read the set open again once one part has changed since", async () => {
    const parts = approvedSet();
    parts[1] = { ...parts[1], authoredBy: "nevo" };
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), check(2), ...parts] }));
    const set = await openTheSet();

    expect(within(set).getByRole("button", { name: "These work as a set" })).toHaveAttribute("aria-pressed", "false");
  });

  it("change the part chosen, by the names the screen gives the parts", async () => {
    const changed = SET.map((c) =>
      c.transferKind === "application_b" ? { ...c, questionPrompt: "A bus covers 60 km in 2 hours. How far in 5?" } : c,
    );
    api.replaceTransferPart.mockResolvedValue(result(changed));
    const set = await openTheSet();

    fireEvent.click(within(set).getByRole("button", { name: "Change one" }));
    const parts = within(set).getByRole("group", { name: "Change one" });
    expect(within(parts).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Application one",
      "Application two",
      "The comparison",
      "The judgement",
    ]);
    fireEvent.click(within(parts).getByRole("button", { name: "Application two" }));

    expect(api.replaceTransferPart).toHaveBeenCalledWith("l-1", "c-prop", "application_b");
    expect(await within(region()).findByText("A bus covers 60 km in 2 hours. How far in 5?")).toBeInTheDocument();
    expect(within(region()).queryByText("On a map 2 cm is 5 km. How far is 7 cm?")).toBeNull();
  });

  it("say nothing has changed when the new part does not pair", async () => {
    api.replaceTransferPart.mockRejectedValue(
      new ApiError(502, "pairing", { detail: { code: "transfer_pairing_invalid" } }),
    );
    const set = await openTheSet();

    fireEvent.click(within(set).getByRole("button", { name: "Change one" }));
    fireEvent.click(within(set).getByRole("button", { name: "The judgement" }));

    expect(await within(region()).findByRole("alert")).toHaveTextContent(NOTHING_CHANGED);
    expect(within(region()).getByText("Which step went wrong in this working?")).toBeInTheDocument();
  });

  // A replace reopens the checks step's sign-off (f8c9e0a), and the review it
  // returns says so: back on the checks, the one press asks to be made again.
  it("leave the checks step asking to be signed again after a part changes", async () => {
    api.review.mockResolvedValue(
      reviewOf({
        checks: [check(1), check(2), ...SET].map((c) => ({ ...c, teacherReviewed: true })),
        checksApproval: signoff("checks", HASH_C),
      }),
    );
    api.replaceTransferPart.mockResolvedValue(result(SET));
    await open(3);
    expect(await screen.findByText("Approved by Ms. Adeyemi · 27 October")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: TO_THE_SET }));
    const set = await screen.findByRole("region", { name: /· transfer question$/ });
    fireEvent.click(within(set).getByRole("button", { name: "Change one" }));
    fireEvent.click(within(set).getByRole("button", { name: "The judgement" }));
    await waitFor(() => expect(api.replaceTransferPart).toHaveBeenCalledWith("l-1", "c-prop", "judgement"));
    await waitFor(() => expect(within(region()).getByRole("button", { name: "Change one" })).toBeEnabled());

    fireEvent.click(within(region()).getByRole("button", { name: "Back to the checks" }));
    expect(await screen.findByRole("button", { name: "Accept all 6 checks" })).toBeInTheDocument();
    expect(screen.queryByText("Approved by Ms. Adeyemi · 27 October")).toBeNull();
  });

  it("offer no set approval where the set lacks a part, and change only the parts it has", async () => {
    api.review.mockResolvedValue(
      reviewOf({ checks: [check(1), check(2), ...SET.filter((c) => c.transferKind !== "comparison")] }),
    );
    const set = await openTheSet();

    expect(within(set).queryByRole("button", { name: "These work as a set" })).toBeNull();
    fireEvent.click(within(set).getByRole("button", { name: "Change one" }));
    expect(
      within(within(set).getByRole("group", { name: "Change one" })).queryByRole("button", { name: "The comparison" }),
    ).toBeNull();
  });
});

describe("more than one transfer set", () => {
  it("leads with C24's line and names each set as C25 heads it", async () => {
    withConcepts();
    api.concept.mockImplementation(async (id: string) => ({ id, name: id === "c-prop" ? "Proportion" : "Area" }));
    const second = SET.map((c) => ({
      ...c,
      questionId: `${c.questionId}-2`,
      questionPrompt: `${c.questionPrompt} (again)`,
      sourceSegmentId: "s-2",
    }));
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), ...SET, ...second] }));
    await open(3);

    expect(await screen.findByText(TO_THE_SET)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TO_THE_SET })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Area · transfer question" }));
    const set = await screen.findByRole("region", { name: "Area · transfer question" });
    expect(within(set).getByText("A recipe for 4 uses 200 g of rice. How much for 6? (again)")).toBeInTheDocument();
  });
});

describe("a transfer set's heading", () => {
  it("falls back to the section it came from when the concept can't be read - never an id", async () => {
    withConcepts();
    api.concept.mockRejectedValue(new Error("down"));
    api.review.mockResolvedValue(reviewOf({ checks: [check(1), ...SET] }));
    const set = await openTheSet();

    expect(set).toHaveAccessibleName("Part 1 · transfer question");
    expect(screen.queryByText(/c-prop/)).toBeNull();
  });
});

describe("a lesson with no transfer set", () => {
  // The concepts are read now, to name the press that asks for a set
  // (LessonReviewFlow.transferwrite) - but no way to a set is offered.
  it("offers no way to a set", async () => {
    withConcepts();
    await open(3);

    await screen.findAllByRole("button", { name: /question \d\?/ });
    expect(screen.queryByText(TO_THE_SET)).toBeNull();
  });
});
