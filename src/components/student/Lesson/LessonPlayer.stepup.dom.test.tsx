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
import { RECOVERY_LINE } from "./QuickCheckSheet";
import { LearnerRouteProvider } from "../learnerRoute";
import { clearSession, setSession } from "@/lib/auth/session";
import type { Lesson } from "@/lib/types";

/**
 * S75, L112 (f): BOREDOM'S STEP-UP. Where the engine's adapt reply says
 * `stepUp` for the part the child is on, the player asks the sitting's
 * step-up route for the harder item, and the item joins that part's checks
 * at their end: a plain check card, marked by the server like any check,
 * under the item's own part. Nothing is decided here (the Hub, 10 Dec):
 *  - `available: false`, or an item this app cannot draw, adds nothing;
 *  - it behaves exactly like any check (ruling (A); L168 is Lydia's):
 *    a miss holds and opens the help a miss opens;
 *  - `level` never reaches the screen;
 *  - asked once a part (a de-duplication: the server does not refuse a
 *    repeat, S129);
 *  - `step_up_offered` once, when the item is shown, and never accepted or
 *    declined;
 *  - taken only before the part's check sheet has opened, so nothing the
 *    child has read about how many checks are left becomes untrue;
 *  - school only.
 */

const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";
const SEG_1 = "0b9d6c1e-2f3a-4b5c-8d7e-6f5a4b3c2d1e";
const SEG_2 = "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d";
const SEG_3 = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

const progress = vi.hoisted(() => ({
  report: vi.fn(),
  sessionId: null as string | null,
  completionSaved: false,
  completionFailed: false,
  saved: null as unknown,
  opened: null as unknown,
  localId: "local-1",
}));
vi.mock("@/hooks/useLessonProgress", () => ({
  useLessonProgress: () => ({ ...progress }),
}));

const { trackEvent, saveAttempt, attempts, stepUp, adapt } = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  saveAttempt: vi.fn(),
  attempts: vi.fn(),
  stepUp: vi.fn(),
  adapt: { stepUpFor: null as string | null },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => ({
    offeredBreak: null,
    reason: null,
    plan: null,
    forSegmentId: null,
    stepUpFor: adapt.stepUpFor,
  }),
}));
vi.mock("@/hooks/useScaffoldLevel", () => ({ useScaffoldLevel: () => null }));
vi.mock("@/hooks/useAssignmentNote", () => ({ useAssignmentNote: () => null }));
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return {
    ...actual,
    lessonsApi: {
      ...actual.lessonsApi,
      saveAttempt: (...a: unknown[]) => saveAttempt(...a),
      attempts: (...a: unknown[]) => attempts(...a),
      stepUp: (...a: unknown[]) => stepUp(...a),
    },
  };
});
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

const check = (n: number) => ({
  id: `cp-${n}`,
  question: `Question ${n}?`,
  options: [
    { id: "r", label: `Right ${n}`, value: "r" },
    { id: "w", label: `Wrong ${n}`, value: "w" },
  ],
  correctId: "r",
  correctNote: `Yes, ${n}.`,
  recoveryNote: "Not quite.",
  holds: true,
});

const text = (heading: string) => ({
  modalities: ["text"],
  text: { heading, body: { default: `Body of ${heading}.` } },
});

const CHECKS = [check(1), check(2)];
const LESSON = {
  id: "lesson-1",
  title: "Photosynthesis",
  segments: [
    { id: SEG_1, ...text("Light") },
    { id: SEG_2, ...text("Leaves"), quickCheck: CHECKS[0], quickChecks: CHECKS },
    { id: SEG_3, ...text("Roots") },
  ],
} as unknown as Lesson;

/** The harder item, in the lesson's own checkpoint shape, key stripped as online. */
const HARDER = {
  id: "cp-up",
  conceptId: "c-1",
  conceptName: null,
  prompt: "Harder question?",
  answerType: "single_choice",
  options: [
    { value: "r", label: "Right up" },
    { value: "w", label: "Wrong up" },
  ],
  answerKey: null,
  explanation: null,
  position: "after_segment",
  teacherReviewed: true,
};
/** It comes from an earlier part: its answer is marked there. */
const ITEM = {
  sessionId: SESSION,
  available: true,
  segmentId: SEG_1,
  level: "analysis_and_evaluation",
  question: HARDER,
};

const reply = (questionId: string, correct: boolean) => ({
  id: `att-${questionId}`,
  lessonId: "lesson-1",
  sessionId: SESSION,
  questionId,
  segmentId: SEG_2,
  source: "checkpoint",
  attemptNumber: 1,
  question: {},
  answer: correct ? "r" : "w",
  correct,
  submittedAt: "2026-12-10T10:00:00Z",
  resultState: "nothing_landed",
});

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const sheet = () => screen.getByRole("dialog");
const pick = async (label: string) => {
  fireEvent.click(within(sheet()).getByRole("button", { name: new RegExp(label) }));
  await act(async () => {});
};
const press = (name: string) =>
  fireEvent.click(within(sheet()).getByRole("button", { name }));
const sent = (type: string) =>
  trackEvent.mock.calls.filter(([t]) => t === type).map(([, p]) => p);

/** On to the second part, where the engine says step up, and its item in. */
const toLeaves = async () => {
  const view = render(<LessonPlayer lesson={LESSON} plan={null} live />);
  next();
  await screen.findByRole("heading", { name: "Leaves" });
  await act(async () => {});
  return view;
};
/** Through the part's own two checks, right. */
const throughItsOwn = async () => {
  next();
  await screen.findByRole("dialog");
  await pick("Right 1");
  press("Next check");
  await pick("Right 2");
};

beforeEach(() => {
  progress.sessionId = SESSION;
  progress.opened = null;
  adapt.stepUpFor = SEG_2;
  trackEvent.mockReset();
  attempts.mockReset().mockResolvedValue([]);
  stepUp.mockReset().mockResolvedValue(ITEM);
  saveAttempt.mockReset().mockImplementation(
    async (_lesson: string, body: { problemId: string; answer: string }) =>
      reply(body.problemId, body.answer === "r"),
  );
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "stu-1",
    role: "student",
  });
});

afterEach(() => {
  cleanup();
  clearSession();
  vi.useRealTimers();
});

describe("the step-up, where the engine says so", () => {
  it("asks for the item on the part the engine named, and on no other", async () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await act(async () => {});
    // On the first part: the engine named the second.
    expect(stepUp).not.toHaveBeenCalled();

    next();
    await waitFor(() => expect(stepUp).toHaveBeenCalledTimes(1));
    expect(stepUp).toHaveBeenCalledWith("lesson-1", SESSION, SEG_2);
  });

  it("adds it after the part's own checks, as one more, and the words count it", async () => {
    await toLeaves();
    await throughItsOwn();

    // Not the last any more: the item is still to come, and "Finish" with it.
    expect(within(sheet()).getByText("Still going.")).toBeTruthy();
    expect(within(sheet()).queryByRole("button", { name: "Finish" })).toBeNull();
    press("Next check");

    expect(within(sheet()).getByText("Harder question?")).toBeTruthy();
    expect(within(sheet()).getByText("Last quick check for this part.")).toBeTruthy();
    await pick("Right up");
    press("Finish");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Roots" })).toBeTruthy();
  });

  it("draws nothing when the server has none", async () => {
    stepUp.mockResolvedValue({ sessionId: SESSION, available: false });
    await toLeaves();
    await throughItsOwn();

    expect(within(sheet()).getByText("Last quick check for this part.")).toBeTruthy();
    press("Finish");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Roots" })).toBeTruthy();
    expect(screen.queryByText("Harder question?")).toBeNull();
  });

  it("draws nothing when its item is one this app cannot ask", async () => {
    stepUp.mockResolvedValue({
      ...ITEM,
      question: { ...HARDER, answerType: "multiple_choice" },
    });
    await toLeaves();
    await throughItsOwn();

    expect(within(sheet()).getByText("Last quick check for this part.")).toBeTruthy();
  });

  it("marks its answer under the item's own part", async () => {
    await toLeaves();
    await throughItsOwn();
    press("Next check");
    await pick("Right up");

    const body = saveAttempt.mock.calls.at(-1)![1];
    expect(body).toEqual(
      expect.objectContaining({ problemId: "cp-up", segmentId: SEG_1, source: "checkpoint" }),
    );
  });

  it("holds a miss like any check, and the miss opens its help", async () => {
    await toLeaves();
    await throughItsOwn();
    press("Next check");
    await pick("Wrong up");

    expect(within(sheet()).getByRole("status").textContent).toBe(RECOVERY_LINE);
    expect(
      within(sheet()).queryByRole("button", { name: /Next check|Finish|Continue/ }),
    ).toBeNull();
  });

  it("never says the level it was chosen at", async () => {
    await toLeaves();
    await throughItsOwn();
    press("Next check");
    await screen.findByText("Harder question?");

    const page = document.body.innerHTML.toLowerCase().replace(/_/g, " ");
    for (const level of [
      "knowing and understanding",
      "application",
      "analysis and evaluation",
    ]) {
      expect(page).not.toContain(level);
    }
  });

  it("asks once a part, however often the engine says so", async () => {
    const view = await toLeaves();
    view.rerender(<LessonPlayer lesson={LESSON} plan={null} live />);
    view.rerender(<LessonPlayer lesson={LESSON} plan={null} live />);
    await act(async () => {});

    expect(stepUp).toHaveBeenCalledTimes(1);
  });

  it("says it was offered once, when it is shown, and never accepted or declined", async () => {
    await toLeaves();
    await throughItsOwn();
    expect(sent("step_up_offered")).toHaveLength(0);

    press("Next check");
    await screen.findByText("Harder question?");
    await pick("Wrong up");

    // The one key its catalogue entry declares.
    expect(sent("step_up_offered")).toEqual([{ segmentId: SEG_2 }]);
    expect(sent("step_up_accepted")).toHaveLength(0);
    expect(sent("step_up_declined")).toHaveLength(0);
  });
});

describe("the step-up, where it would change what the child has read", () => {
  it("takes none once the part's checks have opened: it asks nothing and no word moves", async () => {
    adapt.stepUpFor = null;
    const view = render(<LessonPlayer lesson={LESSON} plan={null} live />);
    next();
    await screen.findByRole("heading", { name: "Leaves" });
    next();
    await screen.findByRole("dialog");
    await pick("Right 1");
    const before = sheet().textContent;

    // The engine says step up after the first answer: too late for this part.
    adapt.stepUpFor = SEG_2;
    view.rerender(<LessonPlayer lesson={LESSON} plan={null} live />);
    await act(async () => {});

    expect(stepUp).not.toHaveBeenCalled();
    expect(sheet().textContent).toBe(before);
    press("Next check");
    await pick("Right 2");
    expect(within(sheet()).getByText("Last quick check for this part.")).toBeTruthy();
    expect(within(sheet()).getByRole("button", { name: "Finish" })).toBeTruthy();
  });

  it("takes the next part's, said as the child arrives there", async () => {
    const lesson = {
      ...LESSON,
      segments: [
        LESSON.segments[0],
        LESSON.segments[1],
        { id: SEG_3, ...text("Roots"), quickCheck: check(3) },
      ],
    } as unknown as Lesson;
    adapt.stepUpFor = null;
    const view = render(<LessonPlayer lesson={lesson} plan={null} live />);
    next();
    await screen.findByRole("heading", { name: "Leaves" });
    next();
    await screen.findByRole("dialog");
    await pick("Right 1");
    // Too late for this part: not carried over to the next.
    adapt.stepUpFor = SEG_2;
    view.rerender(<LessonPlayer lesson={lesson} plan={null} live />);
    press("Next check");
    await pick("Right 2");
    press("Finish");
    await screen.findByRole("heading", { name: "Roots" });
    await act(async () => {});
    expect(stepUp).not.toHaveBeenCalled();

    // The engine's reply on arriving at the next part says step up there.
    adapt.stepUpFor = SEG_3;
    view.rerender(<LessonPlayer lesson={lesson} plan={null} live />);
    await waitFor(() => expect(stepUp).toHaveBeenCalledTimes(1));
    expect(stepUp).toHaveBeenCalledWith("lesson-1", SESSION, SEG_3);

    next();
    await screen.findByRole("dialog");
    expect(within(sheet()).getByText("A few quick checks on this part.")).toBeTruthy();
    await pick("Right 3");
    press("Next check");
    expect(within(sheet()).getByText("Harder question?")).toBeTruthy();
  });

  it("takes none on a part with no checks of its own to join", async () => {
    adapt.stepUpFor = SEG_1;
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    await act(async () => {});

    expect(stepUp).not.toHaveBeenCalled();
  });

  it("drops an item that lands after the part's checks have opened", async () => {
    let land: (v: unknown) => void = () => {};
    stepUp.mockReturnValue(new Promise((resolve) => (land = resolve)));
    await toLeaves();
    next();
    await screen.findByRole("dialog");
    await pick("Right 1");

    await act(async () => land(ITEM));
    press("Next check");
    await pick("Right 2");

    expect(within(sheet()).getByText("Last quick check for this part.")).toBeTruthy();
  });
});

describe("the step-up on /me", () => {
  it("is never asked for", async () => {
    render(
      <LearnerRouteProvider route="me">
        <LessonPlayer lesson={LESSON} plan={null} live />
      </LearnerRouteProvider>,
    );
    next();
    await screen.findByRole("heading", { name: "Leaves" });
    await act(async () => {});

    expect(stepUp).not.toHaveBeenCalled();
  });
});
