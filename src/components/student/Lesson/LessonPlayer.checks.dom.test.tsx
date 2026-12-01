import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { GIVES_WAY_AFTER_MS, RECOVERY_LINE } from "./QuickCheckSheet";
import { LESSON_STATUS } from "@/lib/api/lessons";
import { ApiError } from "@/lib/api/client";
import { clearSession, setSession } from "@/lib/auth/session";
import type { AdaptationPlan, Lesson } from "@/lib/types";
import { loadCheckOutcome, loadReviewAnswers } from "./reviewStore";

/**
 * The checks and the review, as the player wires them on 1 Oct.
 *
 * D36  A child may leave the after-lesson check, or a review before it
 *      starts. Leaving records "not completed", never "failed", with the
 *      answers already given kept - which means every answer is now stored
 *      on the account as it is given.
 * D40  The review's completion says only what the scheduler confirmed.
 *      "You strengthened this concept" showed whatever happened.
 * B28  The review reports what happened (`outcome`), not a verdict.
 * D30  The reading accommodation reaches the checks, not only the segments.
 * B49  A check left part way reopens where it was left, the same day.
 * B82  ...and the lesson opens straight into it, off the dashboard's row.
 * B26  "From the check-in" is the server's, from the completion write.
 */

const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";
const SEG_1 = "0b9d6c1e-2f3a-4b5c-8d7e-6f5a4b3c2d1e";
const SEG_2 = "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d";

const progress = vi.hoisted(() => ({
  report: vi.fn(),
  sessionId: null as string | null,
  completionSaved: false,
  completionFailed: false,
  /** The newest progress write's answer - see `useLessonProgress.saved`. */
  saved: null as unknown,
  /** What `POST /session` answered - see `useLessonProgress.opened`. */
  opened: null as unknown,
  localId: "local-1",
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({ ...progress }),
}));

const { push, trackEvent, recordReview, saveAttempt, attempts, endings } =
  vi.hoisted(() => ({
    push: vi.fn(),
    trackEvent: vi.fn(),
    recordReview: vi.fn(),
    saveAttempt: vi.fn(),
    attempts: vi.fn(),
    /** How the signal session was said to end, render by render. */
    endings: [] as unknown[],
  }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: (...args: unknown[]) => {
    endings.push(args[3]);
    return { trackEvent };
  },
}));
const runtimeAsked = vi.hoisted(() => ({ enabled: [] as unknown[] }));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: (...args: unknown[]) => {
    runtimeAsked.enabled.push(args[2]);
    return { offeredBreak: null, reason: null, plan: null };
  },
}));
vi.mock("@/hooks/useScaffoldLevel", () => ({ useScaffoldLevel: () => null }));
vi.mock("@/hooks/useAssignmentNote", () => ({
  useAssignmentNote: () => null,
}));
vi.mock("@/lib/api/scheduler", () => ({
  schedulerApi: { recordReview: (...a: unknown[]) => recordReview(...a) },
}));
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return {
    ...actual,
    lessonsApi: {
      ...actual.lessonsApi,
      saveAttempt: (...a: unknown[]) => saveAttempt(...a),
      attempts: (...a: unknown[]) => attempts(...a),
    },
  };
});
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

const QUICK_CHECK = {
  id: "cp-inline",
  question: "Which number is on top?",
  options: [
    { id: "a", label: "The numerator", value: "a" },
    { id: "b", label: "The denominator", value: "b" },
  ],
  correctId: "a",
  correctNote: "Yes.",
  recoveryNote: "Not quite.",
  conceptId: "concept-1",
  // Reviewed: this file is about a check that holds (23 Oct).
  holds: true,
};

const question = (n: number) => ({
  id: `cp-${n}`,
  prompt: `Question ${n}?`,
  options: [
    { id: "2", label: "Two", value: 2 },
    { id: "3", label: "Three", value: 3 },
  ],
  correctId: "2",
});

const text = (heading: string) => ({
  modalities: ["text"],
  text: { heading, body: { default: `Body of ${heading}.` } },
});

const LESSON = {
  id: "lesson-1",
  title: "Fractions Lesson 3",
  segments: [
    { id: SEG_1, ...text("Numerators"), quickCheck: QUICK_CHECK },
    { id: SEG_2, ...text("Denominators") },
  ],
  assessment: { questions: [question(1), question(2)] },
} as unknown as Lesson;

const REVIEW = {
  ...LESSON,
  assessment: undefined,
} as unknown as Lesson;

/**
 * Asked again as a child is now (26 Oct): the miss holds a beat and the
 * sheet gives way, then Next opens the check afresh. No Try again any more.
 */
const askAgain = async () => {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
    timeout: GIVES_WAY_AFTER_MS + 2000,
  });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
};
const next = () =>
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
const statuses = () => progress.report.mock.calls.map((c) => c[0]);
const leave = () =>
  fireEvent.click(screen.getByRole("button", { name: "Leave for now" }));

/** Pass the inline check first time, then reach the after-lesson check. */
const toAssessment = async () => {
  next();
  fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  next();
  fireEvent.click(screen.getByRole("button", { name: "Start" }));
};

/**
 * Confirm an answer on the after-lesson check, and let its mark come back
 * on the reply (test 9): the question moves on that, not on the tap.
 */
const answer = async (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await act(async () => {});
};

const signIn = () =>
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "stu-1",
    role: "student",
  });

/** What this device holds of stu-1's answers - see `pendingProgress`. */
const heldAnswers = () =>
  Object.values(
    JSON.parse(
      window.localStorage.getItem("nevo.lesson.pendingAnswers.stu-1") ?? "{}",
    ),
  ) as {
    sessionId: string | null;
    body: { clientAttemptId: string };
  }[];

beforeEach(() => {
  window.localStorage.clear();
  progress.report.mockReset();
  progress.sessionId = SESSION;
  progress.completionSaved = false;
  progress.completionFailed = false;
  progress.saved = null;
  progress.opened = null;
  runtimeAsked.enabled.length = 0;
  attempts.mockReset().mockResolvedValue([]);
  window.sessionStorage.clear();
  push.mockReset();
  trackEvent.mockReset();
  recordReview.mockReset().mockResolvedValue({});
  saveAttempt.mockReset().mockResolvedValue({});
  endings.length = 0;
});

afterEach(() => {
  cleanup();
  clearSession();
});

describe("leaving the after-lesson check (D36)", () => {
  it("records the lesson as exited, never completed", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    await answer("Two");
    progress.report.mockClear();

    leave();

    expect(progress.report).toHaveBeenCalledWith(LESSON_STATUS.EXITED, {
      segment: 1,
      // B49: the place in the check - question 2, the next one to ask.
      check: 1,
    });
    expect(statuses()).not.toContain(LESSON_STATUS.COMPLETED);
    expect(push).toHaveBeenCalledWith("/student/dashboard");
  });

  it("ends the signal session as exited, not completed", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();

    leave();

    expect(endings.at(-1)).toEqual({
      completionStatus: "exited",
      exitPosition: SEG_2,
    });
  });

  it("keeps the answer already given, on the account", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    await answer("Two");

    leave();

    expect(saveAttempt).toHaveBeenCalledWith("lesson-1", {
      sessionId: SESSION,
      problemId: "cp-1",
      source: "assessment",
      // The option's own value - a number, as the checkpoint has it.
      answer: 2,
      // Its own, so it is never filed twice if it has to go again.
      clientAttemptId: expect.any(String),
      // As measured (Lydia, 17 Oct) - see "the time each answer took".
      responseTimeMs: expect.any(Number),
    });
  });

  it("can be left from its intro too", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    next();
    progress.report.mockClear();

    leave();

    expect(statuses()).toEqual([LESSON_STATUS.EXITED]);
    // Not begun, so no place in it to keep.
    expect(progress.report.mock.calls[0][1]).not.toHaveProperty("check");
    expect(push).toHaveBeenCalledWith("/student/dashboard");
  });

  it("writes nothing that demotes a finished lesson reopened (D22)", async () => {
    // A finished lesson stays finished, as the leave dialog already keeps it.
    render(<LessonPlayer lesson={LESSON} plan={null} live finished />);
    await toAssessment();
    await answer("Two");

    leave();

    expect(statuses()).toEqual([]);
    expect(push).toHaveBeenCalledWith("/student/dashboard");
  });
});

describe("leaving a review before it starts (D36)", () => {
  it("goes Home and records nothing against the concept", () => {
    signIn();
    render(
      <LessonPlayer
        lesson={REVIEW}
        plan={null}
        review
        reviewConceptId="concept-1"
        live
      />,
    );

    // The player's own exit: the entry is a state of the player, and the
    // frame draws it one control, Begin review (handoff 28 Nov; Hub, 30 Nov).
    fireEvent.click(screen.getByRole("button", { name: "Exit lesson" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(push).toHaveBeenCalledWith("/student/dashboard");
    expect(recordReview).not.toHaveBeenCalled();
    // A review never demotes the lesson it reviews.
    expect(statuses()).not.toContain(LESSON_STATUS.EXITED);
  });
});

describe("every answer to a check is stored as it is given", () => {
  it("stores each pick on an inline check, with its segment", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();

    fireEvent.click(
      await screen.findByRole("button", { name: /The denominator/ }),
    );
    await askAgain();
    fireEvent.click(screen.getByRole("button", { name: /The numerator/ }));

    expect(saveAttempt.mock.calls).toEqual([
      [
        "lesson-1",
        {
          sessionId: SESSION,
          problemId: "cp-inline",
          segmentId: SEG_1,
          source: "checkpoint",
          answer: "b",
          clientAttemptId: expect.any(String),
          responseTimeMs: expect.any(Number),
        },
      ],
      [
        "lesson-1",
        {
          sessionId: SESSION,
          problemId: "cp-inline",
          segmentId: SEG_1,
          source: "checkpoint",
          answer: "a",
          clientAttemptId: expect.any(String),
          // No hint was on screen, so no `hintCount`: the server's own 0.
          responseTimeMs: expect.any(Number),
        },
      ],
    ]);
  });

  it("stores nothing for an authored lesson, whose ids are not real", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} />);
    next();

    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));

    expect(saveAttempt).not.toHaveBeenCalled();
  });

  it("sends nothing before the session exists, and holds it on the device", async () => {
    // Offline from the start - a lesson from Downloads - no session ever
    // opens here; the answer waits for one (Lydia, 6 Oct).
    signIn();
    progress.sessionId = null;
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();

    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));

    expect(saveAttempt).not.toHaveBeenCalled();
    expect(heldAnswers()).toEqual([
      expect.objectContaining({
        sessionId: null,
        localId: "local-1",
        body: expect.objectContaining({ problemId: "cp-inline", answer: "a" }),
      }),
    ]);
  });

  it("holds an answer that could not be sent for want of a connection", async () => {
    signIn();
    saveAttempt.mockRejectedValue(new ApiError(0, "offline"));
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();

    await answer("Two");

    // Offline the inline check's answer is held too; this is the after-lesson
    // question's.
    const assessmentHeld = () =>
      heldAnswers().filter(
        (h) => (h.body as { source?: string }).source === "assessment",
      );
    await waitFor(() => expect(assessmentHeld()).toHaveLength(1));
    const [held] = assessmentHeld();
    expect(held).toMatchObject({ sessionId: SESSION });
    // The id it was first sent with, so it cannot land twice.
    const sent = saveAttempt.mock.calls.find(
      ([, body]) => body.source === "assessment",
    );
    expect(held.body.clientAttemptId).toBe(sent?.[1].clientAttemptId);
  });

  it("does not hold one the server refused", async () => {
    signIn();
    saveAttempt.mockRejectedValue(new ApiError(422, "refused"));
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();

    await answer("Two");

    await waitFor(() => expect(saveAttempt).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(heldAnswers()).toEqual([]);
  });
});

/*
 * Lydia, 17 Oct: "send the response time with each quick-check answer. Today
 * the check measures it and drops it." Two instant right answers must not
 * count as mastered (checklist 3), and the server can only refuse them that
 * if the time reaches it. The clock is the monotonic one (rule 4).
 */
describe("the time each answer took, as it was measured", () => {
  const clock = { now: 1_000 };
  let now: { mockRestore: () => void } | undefined;
  beforeEach(() => {
    clock.now = 1_000;
    now = vi.spyOn(performance, "now").mockImplementation(() => clock.now);
  });
  afterEach(() => now?.mockRestore());

  it("rides each pick on an inline check, from the sheet opening to the tap", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    const pick = await screen.findByRole("button", { name: /The numerator/ });

    clock.now = 3_400;
    fireEvent.click(pick);

    expect(saveAttempt).toHaveBeenCalledWith(
      "lesson-1",
      expect.objectContaining({ problemId: "cp-inline", responseTimeMs: 2_400 }),
    );
  });

  it("rides each answer on the after-lesson check, from the question to the confirm", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    saveAttempt.mockClear();

    clock.now = 9_000;
    await answer("Two");

    expect(saveAttempt).toHaveBeenCalledWith(
      "lesson-1",
      expect.objectContaining({ problemId: "cp-1", responseTimeMs: 8_000 }),
    );
  });

  it("is held on the device as it was measured, when it cannot go now", async () => {
    // Offline from the start: no session, so the answer waits on the device
    // - with its time, which the queue sends as held (`pendingProgress`).
    signIn();
    progress.sessionId = null;
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    const pick = await screen.findByRole("button", { name: /The numerator/ });

    clock.now = 2_200;
    fireEvent.click(pick);

    expect(saveAttempt).not.toHaveBeenCalled();
    expect(heldAnswers()).toEqual([
      expect.objectContaining({
        body: expect.objectContaining({
          problemId: "cp-inline",
          responseTimeMs: 1_200,
        }),
      }),
    ]);
  });

  it("says a hint was on screen for the check where one was (B28)", async () => {
    const hinted: AdaptationPlan = {
      lessonId: "lesson-1",
      segments: [
        {
          segmentId: SEG_1,
          startModality: "text",
          adjustment: "offer_hint",
          hint: "Look at the top.",
        },
      ],
    } as AdaptationPlan;
    render(<LessonPlayer lesson={LESSON} plan={hinted} live />);
    next();

    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));

    expect(saveAttempt).toHaveBeenCalledWith(
      "lesson-1",
      expect.objectContaining({ problemId: "cp-inline", hintCount: 1 }),
    );
  });
});

describe("what the review tells the scheduler (B28)", () => {
  // The review's own completion has landed - see "which sitting" below.
  beforeEach(() => {
    progress.completionSaved = true;
  });

  const finishReview = async (plan: AdaptationPlan | null = null) => {
    signIn();
    render(
      <LessonPlayer
        lesson={REVIEW}
        plan={plan}
        review
        reviewConceptId="concept-1"
        live
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Begin review" }));
    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    next();
  };

  it("is first_time for a right first answer", async () => {
    await finishReview();

    await waitFor(() =>
      expect(recordReview).toHaveBeenCalledWith({
        studentId: "stu-1",
        conceptId: "concept-1",
        outcome: "first_time",
        sessionId: SESSION,
      }),
    );
  });

  it("is after_hint when a hint was showing before it", async () => {
    await finishReview({
      lessonId: "lesson-1",
      segments: [
        {
          segmentId: SEG_1,
          startModality: "text",
          adjustment: "offer_hint",
          hint: "Look at the top.",
        },
      ],
    } as AdaptationPlan);

    await waitFor(() =>
      expect(recordReview).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: "after_hint" }),
      ),
    );
  });

  it("is sent once", async () => {
    await finishReview();

    await waitFor(() => expect(recordReview).toHaveBeenCalledTimes(1));
  });
});

describe("which sitting the review names (Teslim, 19 Oct)", () => {
  /*
   * `RecordReviewRequest.sessionId`: for a student the server reads the
   * answers it marked in a COMPLETED session. With no id it took the latest
   * completed sitting on the concept - an older one - or answered 409 when
   * this one's completion had not landed yet.
   */
  const reviewOn = (props: { live?: boolean; partial?: boolean } = {}) => (
    <LessonPlayer
      lesson={REVIEW}
      plan={null}
      review
      reviewConceptId="concept-1"
      live={props.live ?? true}
      partial={props.partial}
    />
  );
  const finish = async (props: { live?: boolean; partial?: boolean } = {}) => {
    signIn();
    const view = render(reviewOn(props));
    fireEvent.click(screen.getByRole("button", { name: "Begin review" }));
    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    next();
    return view;
  };

  it("waits for the review's own completion to land, then names its sitting", async () => {
    const { rerender } = await finish();
    await act(async () => {});

    // The completion is written as the review ends; until it lands there is
    // no completed sitting for the server to read.
    expect(recordReview).not.toHaveBeenCalled();
    expect(statuses()).toContain(LESSON_STATUS.COMPLETED);

    progress.completionSaved = true;
    rerender(reviewOn());

    await waitFor(() => expect(recordReview).toHaveBeenCalledTimes(1));
    expect(recordReview).toHaveBeenCalledWith(
      expect.objectContaining({ conceptId: "concept-1", sessionId: SESSION }),
    );
  });

  it("holds the heading while the completion is on its way", async () => {
    await finish();
    await act(async () => {});

    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(document.querySelector("h2")?.className).toContain("invisible");
  });

  it("sends nothing, and holds nothing, when the completion did not land", async () => {
    const { rerender } = await finish();
    progress.completionFailed = true;
    rerender(reviewOn());
    await act(async () => {});

    expect(recordReview).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "You have seen this one before." }),
    ).toBeTruthy();
    expect(screen.queryByText(/bring it back/i)).toBeNull();
  });

  it("sends nothing for a review with no session to name", async () => {
    // An authored mock opens no session, so it is never written completed.
    progress.sessionId = null;
    progress.completionSaved = true;
    await finish({ live: false });
    await act(async () => {});

    expect(recordReview).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "You have seen this one before." }),
    ).toBeTruthy();
  });

  it("sends nothing for a partial copy, which is never written completed", async () => {
    progress.completionSaved = true;
    await finish({ partial: true });
    await act(async () => {});

    expect(recordReview).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "You have seen this one before." }),
    ).toBeTruthy();
  });
});

describe("what the review's completion may claim (D40)", () => {
  // The review's own completion has landed, so the scheduler is asked.
  beforeEach(() => {
    progress.completionSaved = true;
  });

  // As a student reads it since d461b60: the spacing parameters withheld.
  const schedule = {
    studentId: "stu-1",
    conceptId: "concept-1",
    stability: null,
    difficulty: null,
    retrievability: null,
    lastReview: "2026-10-01T10:00:00Z",
    reviewCount: 2,
    nextReviewDue: "2026-10-09T10:00:00Z",
    lessonId: "lesson-1",
  };

  const finish = async (conceptId: string | null = "concept-1") => {
    signIn();
    render(
      <LessonPlayer
        lesson={REVIEW}
        plan={null}
        review
        reviewConceptId={conceptId ?? undefined}
        live
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Begin review" }));
    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    next();
  };

  it("says the one line, and the return, when the scheduler confirms both (Lydia, 26 Oct #8)", async () => {
    recordReview.mockResolvedValue({ recallSuccessful: true, schedule });
    await finish();

    expect(
      await screen.findByRole("heading", {
        name: "You have seen this one before.",
      }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/firmly/i);
    expect(screen.getByText("We'll bring it back later.")).toBeTruthy();
  });

  it("says the one line, and the return, when the verdict is withheld", async () => {
    // What a student's write answers since d461b60: no verdict, never a "no".
    recordReview.mockResolvedValue({ recallSuccessful: null, outcome: null, schedule });
    await finish();

    expect(
      await screen.findByRole("heading", {
        name: "You have seen this one before.",
      }),
    ).toBeTruthy();
    expect(screen.getByText("We'll bring it back later.")).toBeTruthy();
  });

  it("says the one line when the scheduler did not count it", async () => {
    recordReview.mockResolvedValue({ recallSuccessful: false, schedule });
    await finish();

    expect(
      await screen.findByRole("heading", {
        name: "You have seen this one before.",
      }),
    ).toBeTruthy();
  });

  it("says the one line, and no return, when nothing was recorded", async () => {
    // No concept on the URL: nothing to tell the scheduler, so nothing is.
    await finish(null);

    expect(recordReview).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", {
        name: "You have seen this one before.",
      }),
    ).toBeTruthy();
    expect(screen.queryByText(/bring it back/i)).toBeNull();
  });

  it("says the one line, and no return, when the write failed", async () => {
    recordReview.mockRejectedValue(new Error("offline"));
    await finish();

    expect(
      await screen.findByRole("heading", {
        name: "You have seen this one before.",
      }),
    ).toBeTruthy();
    expect(screen.queryByText(/bring it back/i)).toBeNull();
  });

  it("holds the heading while the write is in flight", async () => {
    recordReview.mockReturnValue(new Promise(() => {}));
    await finish();

    // Kept in place but hidden, so the screen lands once, with whatever the
    // scheduler said back.
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(document.querySelector("h2")?.className).toContain("invisible");
  });

  it("never says the old lines", async () => {
    recordReview.mockResolvedValue({ recallSuccessful: true, schedule });
    await finish();
    await screen.findByRole("heading", {
      name: "You have seen this one before.",
    });

    expect(document.body.textContent).not.toMatch(
      /strengthened|settling in|fully sticks|nicely paced|firmly|been through/i,
    );
  });
});

describe("an ordinary lesson's completion (D40)", () => {
  it("drops 'Nicely paced'", async () => {
    render(<LessonPlayer lesson={REVIEW} plan={null} />);
    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    next();

    expect(
      screen.getByRole("heading", { name: "That's the lesson done." }),
    ).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/nicely paced/i);
  });
});

describe("the reading accommodation reaches the checks (D30)", () => {
  const READING: AdaptationPlan = {
    lessonId: "lesson-1",
    segments: [],
    accommodations: { reading: true },
  };

  it("sets an inline check's answers in the reading type", async () => {
    render(<LessonPlayer lesson={LESSON} plan={READING} />);
    next();

    const label = await screen.findByText("The numerator");
    expect(label.className).toContain("text-[18px]");
  });

  it("sets the after-lesson check's answers in it too", async () => {
    render(<LessonPlayer lesson={LESSON} plan={READING} />);
    await toAssessment();

    expect(screen.getByText("Two").className).toContain("text-[18px]");
  });

  it("leaves the checks alone without it", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} />);
    next();

    const label = await screen.findByText("The numerator");
    expect(label.className).not.toContain("text-[18px]");
  });
});

/** The last segment's way into the check, without pressing Start. */
const intoCheck = async () => {
  next();
  fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  next();
};

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

describe("picking a check back up (B49)", () => {
  it("reopens on the question it was left at, the same day", async () => {
    progress.saved = {
      status: "in_progress",
      checkPosition: 1,
      checkResumableUntil: inAnHour(),
    };
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    await intoCheck();

    expect(screen.getByRole("heading", { name: "Question 2?" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("starts fresh once the server's day for it is over", async () => {
    progress.saved = {
      status: "in_progress",
      checkPosition: 1,
      checkResumableUntil: new Date(Date.now() - 1000).toISOString(),
    };
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    await intoCheck();

    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(attempts).not.toHaveBeenCalled();
  });

  it("reads back the answers given before, for Review Answers", async () => {
    progress.saved = {
      status: "in_progress",
      checkPosition: 1,
      checkResumableUntil: inAnHour(),
    };
    attempts.mockResolvedValue([
      {
        questionId: "cp-1",
        source: "assessment",
        attemptNumber: 1,
        answer: 3,
        correct: false,
      },
    ]);
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    await intoCheck();

    expect(attempts).toHaveBeenCalledWith("lesson-1", SESSION);
    await waitFor(() =>
      expect(loadReviewAnswers("lesson-1")).toEqual([
        { questionIndex: 0, selectedId: "3" },
      ]),
    );
  });

  it("never reopens a lesson nothing writes", async () => {
    // The authored walkthrough has no progress row to resume from.
    progress.saved = {
      status: "in_progress",
      checkPosition: 1,
      checkResumableUntil: inAnHour(),
    };
    render(<LessonPlayer lesson={LESSON} plan={null} />);

    await intoCheck();

    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("reads where it was left off the session too, before any write answers (B82)", async () => {
    progress.opened = {
      sessionId: SESSION,
      resumed: true,
      checkPosition: 1,
      checkResumableUntil: inAnHour(),
    };
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    await intoCheck();

    expect(screen.getByRole("heading", { name: "Question 2?" })).toBeTruthy();
  });
});

describe("opening a lesson straight into a check left part way (B82)", () => {
  /** The dashboard's row: left at the last segment, in the check. */
  const left = (over: Record<string, unknown> = {}) => ({
    status: "exited",
    checkPosition: 1,
    checkResumableUntil: inAnHour(),
    ...over,
  });
  const open = (props: Record<string, unknown> = {}) =>
    render(
      <LessonPlayer
        lesson={LESSON}
        plan={null}
        live
        startAt={1}
        progressRow={left()}
        {...props}
      />,
    );

  it("opens on the question it was left at, with no segment and no intro first", () => {
    open();

    expect(screen.getByRole("heading", { name: "Question 2?" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByText("Body of Denominators.")).toBeNull();
  });

  it("asks the engine nothing about a segment the child never sees", () => {
    open();

    expect(runtimeAsked.enabled.every((e) => e === false)).toBe(true);
  });

  it("reads back the answers from before once the session exists", async () => {
    progress.sessionId = null;
    attempts.mockResolvedValue([
      {
        questionId: "cp-1",
        source: "assessment",
        attemptNumber: 1,
        answer: 2,
        correct: true,
      },
    ]);
    const { rerender } = open();
    expect(attempts).not.toHaveBeenCalled();

    progress.sessionId = SESSION;
    rerender(
      <LessonPlayer
        lesson={LESSON}
        plan={null}
        live
        startAt={1}
        progressRow={left()}
      />,
    );

    expect(attempts).toHaveBeenCalledWith("lesson-1", SESSION);
    await waitFor(() =>
      expect(loadReviewAnswers("lesson-1")).toEqual([
        { questionIndex: 0, selectedId: "2" },
      ]),
    );
  });

  it("opens on the result, and completes, when every question was answered", async () => {
    open({ progressRow: left({ checkPosition: 2 }) });

    // On the result - held, whole, until the completion write answers (rule
    // 8), so its Continue is there but not yet shown.
    expect(
      screen.getByRole("button", { name: "Continue", hidden: true }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(statuses()).toContain(LESSON_STATUS.COMPLETED),
    );
  });

  it("holds the result's heading only while the server's verdict can still come (B98)", () => {
    // The session is still opening: the completion, and its verdict, wait.
    progress.sessionId = null;
    const { unmount } = open({ progressRow: left({ checkPosition: 2 }) });
    expect(document.querySelector(".invisible")).not.toBeNull();
    unmount();

    // It could not open: no completion, so no verdict, and nothing is held.
    progress.completionFailed = true;
    open({ progressRow: left({ checkPosition: 2 }) });
    expect(document.querySelector(".invisible")).toBeNull();
  });

  it("starts on the lesson once the server's day for the check is over", () => {
    open({
      progressRow: left({
        checkResumableUntil: new Date(Date.now() - 1000).toISOString(),
      }),
    });

    expect(screen.getByText("Body of Denominators.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Question 2?" })).toBeNull();
  });

  it.each([
    ["a finished lesson", { finished: true }],
    ["the walkthrough", { live: false }],
  ])("never opens %s into it", (_, props) => {
    open(props);

    expect(screen.queryByRole("heading", { name: "Question 2?" })).toBeNull();
  });
});

describe("the check ending completes the lesson", () => {
  it("writes the completion as the result appears, not on the next tap", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    await answer("Two");
    await answer("Two");

    await waitFor(() =>
      expect(statuses()).toContain(LESSON_STATUS.COMPLETED),
    );
    // The child is still on the result - held, whole, until the write
    // answers (rule 8), which this test's progress never reports.
    expect(
      screen.getByRole("button", { name: "Continue", hidden: true }),
    ).toBeTruthy();
  });

  it("waits for the last answer to be stored first", async () => {
    // The server reads the check-in's outcome from the answers it holds.
    let store: () => void = () => {};
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    await answer("Two");
    saveAttempt.mockImplementation(
      () => new Promise<void>((resolve) => (store = resolve)),
    );
    await answer("Two");

    await new Promise((r) => setTimeout(r, 0));
    expect(statuses()).not.toContain(LESSON_STATUS.COMPLETED);

    store();
    await waitFor(() =>
      expect(statuses()).toContain(LESSON_STATUS.COMPLETED),
    );
  });
});

describe("from the check-in (B26)", () => {
  const completed = {
    lessonId: "lesson-1",
    status: "completed",
    modulePosition: 0,
    segmentPosition: 1,
    intelligence: {},
    masteredConcepts: [
      { conceptId: null, conceptName: "Numerators", asked: 2, correct: 2 },
    ],
    revisitConcepts: [
      { conceptId: null, conceptName: "Denominators", asked: 2, correct: 0 },
    ],
    resultNote: "You can say which number is on top.",
  };

  it("draws what the completion write brought back, and keeps it for the summary", async () => {
    const { rerender } = render(
      <LessonPlayer lesson={LESSON} plan={null} live />,
    );
    await toAssessment();
    await answer("Two");
    await answer("Two");
    expect(screen.queryByText("Numerators")).toBeNull();

    // The completion lands.
    progress.saved = completed;
    rerender(<LessonPlayer lesson={LESSON} plan={null} live />);

    expect(screen.getByText("You can say which number is on top.")).toBeTruthy();
    // The server's sentence names the concepts, so no rows name them again
    // under it (Lydia, 11 Nov addendum). The summary keeps the lists.
    expect(screen.queryByText("Numerators")).toBeNull();
    expect(screen.queryByText(/Denominators/)).toBeNull();
    // Concepts, never the counts behind them (rule 9).
    expect(document.body.textContent).not.toMatch(/\d/);
    expect(loadCheckOutcome("lesson-1")).toEqual({
      mastered: ["Numerators"],
      revisit: ["Denominators"],
      note: "You can say which number is on top.",
    });
  });

  it("draws nothing before it lands", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await toAssessment();
    await answer("Two");
    await answer("Two");

    expect(screen.queryByText(/revisit soon/)).toBeNull();
    expect(document.querySelectorAll(".shadow-elevation-1")).toHaveLength(0);
  });
});

/**
 * NO WAY ON PAST A CHECK THAT HAS NOT BEEN PASSED (Olayinka, 23 Oct, under
 * Lydia's gate ruling the same day). The sheet's Keep going before a right
 * answer (SCRUM-275, 22 Oct) took the child on to the next section; it is
 * gone. Tapping out returns them to this section, and Next asks the check
 * again - so what comes after it, a planned break included, waits for the
 * right answer and its Keep going.
 */
describe("no way on past an unpassed check (Olayinka, 23 Oct)", () => {
  const sheet = () => screen.queryByRole("dialog");
  const tapOut = () =>
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });

  it("has no way on until the check is answered right", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    const dialog = await screen.findByRole("dialog");
    const wayOn = () =>
      within(dialog).queryByRole("button", { name: /^(Continue|Keep going)$/ });
    expect(wayOn()).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: /The denominator/ }),
    );

    // Its mark comes back on the reply (test 9).
    expect((await within(dialog).findByRole("status")).textContent).toBe(
      RECOVERY_LINE,
    );
    expect(wayOn()).toBeNull();
  });

  it("after a miss and a tap out, records the miss and keeps the child on the section", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    fireEvent.click(
      await screen.findByRole("button", { name: /The denominator/ }),
    );
    tapOut();

    expect(sheet()).toBeNull();
    expect(saveAttempt).toHaveBeenCalledOnce();
    expect(saveAttempt.mock.calls[0][1]).toMatchObject({
      problemId: QUICK_CHECK.id,
      answer: "b",
    });
    expect(screen.getByRole("heading", { name: "Numerators" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Denominators" })).toBeNull();
  });

  it("asks it again on Next, every time, until it is passed", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    for (let visit = 0; visit < 2; visit++) {
      next();
      expect(
        await screen.findByRole("heading", { name: QUICK_CHECK.question }),
      ).toBeInTheDocument();
      tapOut();
      expect(screen.getByRole("heading", { name: "Numerators" })).toBeInTheDocument();
    }

    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(
      await within(screen.getByRole("dialog")).findByRole("button", {
        name: "Continue",
      }),
    );

    expect(screen.getByRole("heading", { name: "Denominators" })).toBeInTheDocument();
  });

  it("holds a planned break until the check is passed, then gives it", async () => {
    const plan: AdaptationPlan = {
      lessonId: "lesson-1",
      segments: [
        { segmentId: SEG_1, startModality: "text", breakAfter: "movement" },
      ],
    };
    render(<LessonPlayer lesson={LESSON} plan={plan} live />);
    next();
    await screen.findByRole("dialog");
    tapOut();
    expect(screen.queryByRole("button", { name: "I'm done" })).toBeNull();

    next();
    fireEvent.click(await screen.findByRole("button", { name: /The numerator/ }));
    fireEvent.click(
      await within(screen.getByRole("dialog")).findByRole("button", {
        name: "Continue",
      }),
    );

    expect(screen.getByRole("button", { name: "I'm done" })).toBeInTheDocument();
  });
});
