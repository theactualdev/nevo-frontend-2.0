import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { regenerate, awaitParseRun, detail, review } = vi.hoisted(() => ({
  regenerate: vi.fn(),
  awaitParseRun: vi.fn(),
  detail: vi.fn(),
  review: vi.fn(),
}));
vi.mock("@/lib/api/content", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/content")>();
  return {
    ...actual,
    contentApi: { ...actual.contentApi, regenerate },
    awaitParseRun,
  };
});
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return { ...actual, lessonsApi: { ...actual.lessonsApi, detail, review } };
});

import { UploadResult } from "./UploadResult";
import type { LessonDetailResponse } from "@/lib/api/lessons";

/**
 * C07j LU-04 / 04b / 04c on the upload finish screen, against design ac1e61c
 * (8d421d3's corrected C07j) and SCRUM-318: by the SERVER's review alone; one
 * opening line, "Nothing reaches your class until you have been through it.";
 * one step line where it is exactly so, else the fallback; no step ladder and
 * no number; the list of sections gone; and nothing new over a failed read.
 */

const LESSON = {
  id: "l-1",
  title: "Fractions 3",
  segmentCount: 2,
  reviewSegmentCount: 1,
  confirmationSummary: null,
  segments: [
    {
      id: "s-1",
      sequenceOrder: 1,
      title: "What a fraction is",
      contentType: "explanatory_text",
      body: "A fraction names a part of a whole.",
      needsReview: false,
      availableModalities: ["text"],
    },
    {
      id: "s-2",
      sequenceOrder: 2,
      title: "Try these",
      contentType: "practice_question",
      body: "Work through each one.",
      needsReview: true,
      availableModalities: ["text"],
    },
  ],
} as unknown as LessonDetailResponse;

const RECEIPT = {
  lessonId: "l-1",
  parseRunId: "run-1",
  status: "processing",
  pollUrl: "/api/content/parse-runs/run-1",
};

beforeEach(() => {
  regenerate.mockReset().mockResolvedValue(RECEIPT);
  awaitParseRun
    .mockReset()
    .mockResolvedValue({ status: "completed", finished: true, failureReason: null });
  detail.mockReset().mockResolvedValue({ ...LESSON, title: "Fractions 3, read again" });
  review
    .mockReset()
    .mockResolvedValue({ lessonId: "l-1", keyPoints: [], outstandingCount: 0, readyToAssign: false });
});

const signoff = (kind: string, name = "Ms. Adeyemi", at = "2026-11-04T10:00:00Z") => ({
  id: `so-${kind}`,
  kind,
  approvedBy: "t-1",
  approvedByName: name,
  approvedAt: at,
  contentHash: "h".repeat(64),
  current: true,
});

const approvedPicture = {
  id: "m-1",
  segmentId: "s-1",
  kind: "image",
  status: "approved",
  approvedByName: "Ms. Adeyemi",
  approvedAt: "2026-11-04T09:00:00Z",
  asset: { image: { imageUrl: "https://example.test/p.png" } },
};

const reviewOf = (over: Record<string, unknown> = {}) => ({
  lessonId: "l-1",
  keyPoints: [],
  outstandingCount: 0,
  readyToAssign: false,
  reviewComplete: false,
  ...over,
});

const settled = {
  ...LESSON,
  segments: LESSON.segments.map((s) => ({ ...s, needsReview: false })),
} as LessonDetailResponse;

const show = () =>
  render(<UploadResult lesson={settled} fileName="fractions.pdf" onUploadAnother={vi.fn()} />);

describe("LU-04, nothing reviewed yet", () => {
  it("says it's ready for review, in the frame's words, with Review lesson and Upload another", async () => {
    review.mockResolvedValue(reviewOf());
    show();

    expect(await screen.findByRole("heading", { name: "“Fractions 3” is ready for your review" })).toBeInTheDocument();
    expect(screen.getByText("Ready to review")).toBeInTheDocument();
    // The corrected frame's opening line (ac1e61c); "Give them a quick review"
    // went with the formats sentence it leaned on (SCRUM-318).
    expect(screen.getByText("Nothing reaches your class until you have been through it.")).toBeInTheDocument();
    expect(screen.queryByText(/Give them a quick review/)).toBeNull();
    expect(screen.getByRole("link", { name: "Review lesson" })).toHaveAttribute("href", "/teacher/lessons/l-1/review");
    expect(screen.getAllByRole("button", { name: "Upload another" })).toHaveLength(1);
  });

  /* Hub decision 1: formats are per section, and media is often still being made. */
  it("never says the read, listen and watch versions are built", async () => {
    review.mockResolvedValue(reviewOf());
    show();

    await screen.findByRole("heading", { name: /is ready for your review/ });
    expect(screen.queryByText(/read, listen and watch/i)).toBeNull();
  });

  /* SCRUM-318: the list of sections comes out; the split notice stays. */
  it("draws no list of sections", async () => {
    review.mockResolvedValue(reviewOf());
    show();

    await screen.findByRole("heading", { name: /is ready for your review/ });
    expect(screen.queryByText("What Nevo found")).toBeNull();
    expect(screen.queryByText("What a fraction is")).toBeNull();
  });
});

describe("LU-04b, part-way", () => {
  it("names where it stands, with no step ladder and no number, and continues there", async () => {
    review.mockResolvedValue(reviewOf({ media: { items: [approvedPicture] } }));
    show();

    expect(await screen.findByRole("heading", { name: "Your lesson is ready for review" })).toBeInTheDocument();
    expect(screen.getByText("Nothing reaches your class until you have been through it.")).toBeInTheDocument();
    expect(screen.getByText("You’ve been through the overview and are on the key points.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Review steps" })).toBeNull();
    expect(screen.queryByText(/five steps|\d steps/)).toBeNull();
    expect(screen.getByRole("link", { name: "Continue review" })).toHaveAttribute(
      "href",
      "/teacher/lessons/l-1/review?step=2",
    );
    expect(screen.getByRole("link", { name: "Back to my library" })).toHaveAttribute("href", "/teacher/lessons");
  });

  it("is on the rewrites once the checks are approved", async () => {
    review.mockResolvedValue(
      reviewOf({
        keyPointApproval: signoff("key_points"),
        checksApproval: signoff("checks"),
        rewriteCount: 2,
      }),
    );
    show();

    expect(
      await screen.findByText("You’ve approved the checks and are on the rewrites."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue review" })).toHaveAttribute(
      "href",
      "/teacher/lessons/l-1/review?step=4",
    );
  });

  // Naming the wrong step is worse than naming none: a lesson with no checks
  // has approved nothing at step 3.
  it("says only part-way when there were no checks to approve", async () => {
    review.mockResolvedValue(reviewOf({ keyPointApproval: signoff("key_points"), rewriteCount: 2 }));
    show();

    expect(await screen.findByText("You’re part-way through reviewing this.")).toBeInTheDocument();
    expect(screen.queryByText(/approved the checks/)).toBeNull();
    expect(screen.getByRole("link", { name: "Continue review" })).toHaveAttribute(
      "href",
      "/teacher/lessons/l-1/review?step=4",
    );
  });

  it("is on the checks once the key points are approved", async () => {
    review.mockResolvedValue(
      reviewOf({
        readyToAssign: true,
        keyPointApproval: signoff("key_points"),
        checks: [
          {
            segmentId: "s-1",
            segmentTitle: "What a fraction is",
            questionId: "q-1",
            questionPrompt: "What is a half?",
            questionAnswerType: "text",
            questionOptions: [],
            questionAnswerKey: "one of two parts",
            teacherReviewed: false,
            markable: true,
          },
        ],
      }),
    );
    show();

    await screen.findByRole("heading", { name: "Your lesson is ready for review" });
    expect(screen.getByText("You’ve approved the key points and are on the checks.")).toBeInTheDocument();
    expect(screen.queryByText(/won’t see it until/)).toBeNull();
    expect(screen.getByRole("link", { name: "Continue review" })).toHaveAttribute(
      "href",
      "/teacher/lessons/l-1/review?step=3",
    );
  });
});

describe("LU-04c, reviewed", () => {
  it("says it's reviewed and ready, with the approval on record, Assign and View in library", async () => {
    review.mockResolvedValue(
      reviewOf({ readyToAssign: true, reviewComplete: true, keyPointApproval: signoff("key_points") }),
    );
    show();

    expect(await screen.findByRole("heading", { name: "“Fractions 3” is reviewed and ready" })).toBeInTheDocument();
    expect(screen.getByText("Reviewed by Ms. Adeyemi · 4 November")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Assign to a class" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Assign to a class" })).toHaveAttribute(
      "href",
      "/teacher/lessons/assign?lesson=l-1",
    );
    expect(screen.getByRole("link", { name: "View in library" })).toHaveAttribute("href", "/teacher/lessons/l-1");
  });

  it("names both people when two signed parts of it", async () => {
    review.mockResolvedValue(
      reviewOf({
        readyToAssign: true,
        reviewComplete: true,
        keyPointApproval: signoff("key_points", "Ms. Adeyemi", "2026-11-03T10:00:00Z"),
        rewriteApproval: signoff("rewrites", "Mr. Bello", "2026-11-04T10:00:00Z"),
      }),
    );
    show();

    expect(await screen.findByText("Reviewed by Ms. Adeyemi and Mr. Bello · 4 November")).toBeInTheDocument();
  });

  /* LU-04c offers Assign, so it is drawn only where Assign is open. */
  it("is not drawn when the review is complete but the server won't let it be assigned", async () => {
    review.mockResolvedValue(reviewOf({ readyToAssign: false, reviewComplete: true }));
    show();

    expect(await screen.findByRole("heading", { name: "Fractions 3" })).toBeInTheDocument();
    expect(screen.queryByText(/is reviewed and ready/)).toBeNull();
  });
});

describe("over a read that hasn't answered", () => {
  it("draws the screen as it was when the review can't be read", async () => {
    review.mockRejectedValue(new Error("down"));
    show();

    expect(await screen.findByRole("heading", { name: "Fractions 3" })).toBeInTheDocument();
    expect(screen.queryByText(/is ready for your review|part-way|reviewed and ready/)).toBeNull();
  });
});

/*
 * The audit, 30 Nov: under C07j's block the page added a second navy "Assign
 * to a class", "Open the lesson", another "Upload another" and the "Saved to
 * your library" card. LU-04 and LU-04b draw two actions each and nothing
 * else; the frames' note keeps the split notice and "Try that again". LU-04c
 * keeps "Upload another" (SCRUM-172); no spec placed the card anywhere.
 */
describe("the finish block's actions are the screen's", () => {
  const assignOffered = () =>
    screen.queryByRole("button", { name: "Assign to a class" }) ??
    screen.queryByRole("link", { name: "Assign to a class" });

  it("LU-04: Review lesson and Upload another, and nothing added under them", async () => {
    review.mockResolvedValue(reviewOf());
    show();

    await screen.findByRole("heading", { name: /is ready for your review/ });
    expect(assignOffered()).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the lesson" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Upload another" })).toHaveLength(1);
    expect(screen.queryByText("Saved to your library")).toBeNull();
  });

  it("LU-04b: Continue review and Back to my library, and nothing added under them", async () => {
    review.mockResolvedValue(reviewOf({ media: { items: [approvedPicture] } }));
    show();

    await screen.findByRole("heading", { name: "Your lesson is ready for review" });
    expect(assignOffered()).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the lesson" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Upload another" })).toBeNull();
    expect(screen.queryByText("Saved to your library")).toBeNull();
    expect(screen.getByRole("link", { name: "Back to my library" })).toBeInTheDocument();
  });

  it("keeps Try that again, which the frames' note keeps", async () => {
    review.mockResolvedValue(reviewOf());
    render(
      <UploadResult lesson={settled} fileName="fractions.pdf" onUploadAnother={vi.fn()} onRegenerated={vi.fn()} />,
    );

    await screen.findByRole("heading", { name: /is ready for your review/ });
    expect(screen.getByRole("button", { name: "Try that again" })).toBeInTheDocument();
  });

  it("LU-04c: Assign once, Upload another kept as SCRUM-172 placed it, and no Saved card", async () => {
    review.mockResolvedValue(
      reviewOf({
        readyToAssign: true,
        reviewComplete: true,
        keyPointApproval: signoff("key_points"),
        checksApproval: signoff("checks"),
        rewriteApproval: signoff("rewrites"),
      }),
    );
    show();

    await screen.findByRole("heading", { name: /is reviewed and ready/ });
    expect(screen.getAllByRole("link", { name: "Assign to a class" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Upload another" })).toHaveLength(1);
    expect(screen.queryByText("Saved to your library")).toBeNull();
  });
});
