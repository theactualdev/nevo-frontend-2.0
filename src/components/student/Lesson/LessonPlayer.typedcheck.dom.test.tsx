import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { LearnerRouteProvider } from "../learnerRoute";
import { clearSession, setSession } from "@/lib/auth/session";
import type { Lesson } from "@/lib/types";

/**
 * TYPED FROM THE CHECK, IN THE PLAYER (Lydia, 1 Dec, L103): the steps go up
 * on the child's sitting, and a match passes the check only where the server
 * counts it (S38, `countsAsCheckPass`) - then the child goes on as after a
 * right answer. S38 is live (b9142de, 1 Dec).
 */

const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";
const SEG_1 = "0b9d6c1e-2f3a-4b5c-8d7e-6f5a4b3c2d1e";
const SEG_2 = "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d";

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

const { trackEvent, saveAttempt, controlBreak, submitTyped, runtimeEnabled } = vi.hoisted(() => ({
  /** What each render told the runtime engine: whether to ask it anything. */
  runtimeEnabled: [] as boolean[],
  trackEvent: vi.fn(),
  saveAttempt: vi.fn(),
  controlBreak: vi.fn(),
  submitTyped: vi.fn(),
}));
vi.mock("@/lib/api/paperWork", () => ({
  paperWorkApi: { submitTyped: (...a: unknown[]) => submitTyped(...a) },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: (_lesson: unknown, _segments: unknown, enabled: boolean) => {
    runtimeEnabled.push(enabled);
    return {
      offeredBreak: null,
      reason: null,
      plan: null,
      forSegmentId: null,
    };
  },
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
      attempts: vi.fn().mockResolvedValue([]),
      controlBreak: (...a: unknown[]) => controlBreak(...a),
    },
  };
});
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

const QUESTION = "Which number is on top?";
const LESSON = {
  id: "lesson-1",
  title: "Fractions Lesson 3",
  segments: [
    {
      id: SEG_1,
      modalities: ["text"],
      text: { heading: "Numerators", body: { default: "Body of Numerators." } },
      quickCheck: {
        id: "cp-inline",
        question: QUESTION,
        options: [
          { id: "a", label: "The numerator", value: "a" },
          { id: "b", label: "The denominator", value: "b" },
        ],
        correctId: "a",
        correctNote: "Yes.",
        recoveryNote: "Not quite.",
        conceptId: "concept-1",
        holds: true,
        paper: { steps: [{ id: "st-1", prompt: "What is on top?" }] },
      },
    },
    {
      id: SEG_2,
      modalities: ["text"],
      text: { heading: "Denominators", body: { default: "Body." } },
    },
  ],
} as unknown as Lesson;


const intoCheck = async () => {
  render(<LessonPlayer lesson={LESSON} plan={null} live />);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  return screen.findByRole("dialog");
};
const typeAndCheck = async (dialog: HTMLElement) => {
  fireEvent.click(within(dialog).getByRole("button", { name: "Type what you worked out" }));
  fireEvent.change(within(dialog).getByRole("textbox", { name: "What is on top?" }), {
    target: { value: "3" },
  });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: "Check" }));
  });
};

beforeEach(() => {
  runtimeEnabled.length = 0;
  progress.sessionId = SESSION;
  trackEvent.mockReset();
  saveAttempt.mockReset().mockResolvedValue({});
  controlBreak.mockReset();
  submitTyped.mockReset();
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
});

describe("typing what was worked out, from the check", () => {
  it("sends the steps on the sitting, and a counted match passes the check", async () => {
    submitTyped.mockResolvedValue({
      evidenceId: "ev-1",
      status: "matched",
      marks: [{ stepId: "st-1", matched: true }],
      recordedAt: "2026-12-01T10:00:00Z",
      countsAsCheckPass: true,
    });
    const dialog = await intoCheck();

    await typeAndCheck(dialog);

    expect(submitTyped).toHaveBeenCalledExactlyOnceWith("lesson-1", {
      sessionId: SESSION,
      segmentId: SEG_1,
      questionId: "cp-inline",
      clientSubmissionId: expect.any(String),
      steps: [{ stepId: "st-1", answer: "3" }],
    });
    expect(within(dialog).getByText("That's right")).toBeInTheDocument();
    // No pick went up as an attempt: the typed route is its own.
    expect(saveAttempt).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Keep going" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Body.")).toBeInTheDocument();
  });

  it("passes nothing on a match the server does not count, and the check still holds", async () => {
    submitTyped.mockResolvedValue({
      evidenceId: "ev-1",
      status: "matched",
      marks: [{ stepId: "st-1", matched: true }],
      recordedAt: "2026-12-01T10:00:00Z",
      countsAsCheckPass: false,
    });
    const dialog = await intoCheck();

    await typeAndCheck(dialog);

    expect(within(dialog).queryByText("That's right")).toBeNull();
    // Back at the check's options, still to be answered.
    expect(within(dialog).getByRole("button", { name: /The numerator/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Type what you worked out" })).toBeInTheDocument();
  });
});

/*
 * ON /ME, NEITHER. The typed route and the runtime engine both answer a /me
 * account 403 until ME-K1 opens them, so the check offers no typed way in
 * (plan row 27: absent until the route opens) and the engine is never asked.
 */
describe("the same check on /me", () => {
  const intoCheckOnMe = () => {
    render(
      <LearnerRouteProvider route="me">
        <LessonPlayer lesson={LESSON} plan={null} live />
      </LearnerRouteProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    return screen.findByRole("dialog");
  };

  it("offers no typed way in, and keeps its options", async () => {
    const dialog = await intoCheckOnMe();

    expect(
      within(dialog).queryByRole("button", { name: "Type what you worked out" }),
    ).toBeNull();
    expect(within(dialog).getByRole("button", { name: /The numerator/ })).toBeInTheDocument();
    expect(submitTyped).not.toHaveBeenCalled();
  });

  it("never asks the runtime engine anything", async () => {
    await intoCheckOnMe();

    expect(runtimeEnabled.length).toBeGreaterThan(0);
    expect(runtimeEnabled.every((on) => on === false)).toBe(true);
  });

  it("still asks it on the school route, outside a check", () => {
    // The control: the school's live lesson asks until a check opens.
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    expect(runtimeEnabled).toContain(true);
  });
});
