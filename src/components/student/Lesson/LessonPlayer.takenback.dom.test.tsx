import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { ApiError } from "@/lib/api/client";
import { clearSession, setSession } from "@/lib/auth/session";
import type { Lesson } from "@/lib/types";

/**
 * S52 (Teslim, b9142de): a lesson taken off the child's list ONLINE ends on
 * 17i's ended state, with the server's line for the child (`message`) and
 * never the teacher's `reason`.
 * - A refusal (410 to the open, a save or an answer) ends it now.
 * - The signal batch's `lessonWithdrawn` lets the part on screen finish.
 */

const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";

const progress = vi.hoisted(() => ({
  withdrawn: null as { message: string | null } | null,
  report: vi.fn(),
  resend: vi.fn(),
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

const { trackEvent, saveAttempt, controlBreak, signals } = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  saveAttempt: vi.fn(),
  controlBreak: vi.fn(),
  signals: { lessonWithdrawn: false },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks", () => ({
  useLesson: () => ({ setActiveLesson: vi.fn() }),
  useSignals: () => ({ trackEvent, lessonWithdrawn: signals.lessonWithdrawn }),
}));
vi.mock("@/hooks/useRuntimeAdaptation", () => ({
  useRuntimeAdaptation: () => ({
    offeredBreak: null,
    reason: null,
    plan: null,
    forSegmentId: null,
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
      attempts: vi.fn().mockResolvedValue([]),
      controlBreak: (...a: unknown[]) => controlBreak(...a),
    },
  };
});
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ textSize: "regular", reducedMotion: false }),
  TEXT_ZOOM: { regular: 1 },
}));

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
    { id: "seg-1", ...text("Numerators") },
    { id: "seg-2", ...text("Denominators") },
  ],
  assessment: { questions: [question(1), question(2)] },
} as unknown as Lesson;


const MESSAGE = "Your teacher has taken this lesson off your list.";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const ended = () => screen.queryByRole("heading", { name: "That's the end of this one for now." });

beforeEach(() => {
  progress.sessionId = SESSION;
  progress.withdrawn = null;
  progress.report.mockReset();
  signals.lessonWithdrawn = false;
  trackEvent.mockReset();
  saveAttempt.mockReset().mockResolvedValue({});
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

describe("a lesson taken off the child's list (S52)", () => {
  it("ends now on a refusal, in the server's own line for the child", () => {
    progress.withdrawn = { message: MESSAGE };
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    expect(ended()).toBeInTheDocument();
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(button("Back to my lessons")).toBeInTheDocument();
    // Nothing more written: every write would be refused.
    expect(progress.report).not.toHaveBeenCalledWith("exited", expect.anything());
    expect(screen.queryByText(/Moved to next term/)).toBeNull();
  });

  it("ends when an answer is refused", async () => {
    saveAttempt.mockReset().mockRejectedValue(
      new ApiError(410, "Gone", {
        detail: { code: "lesson_withdrawn", reason: "Moved to next term", message: MESSAGE },
      }),
    );
    render(<LessonPlayer lesson={LESSON} plan={null} live />);
    fireEvent.click(button("Next"));
    fireEvent.click(button("Next"));
    fireEvent.click(button("Start"));

    fireEvent.click(button("Two"));
    await act(async () => {
      fireEvent.click(button("Next"));
    });
    await act(async () => {});

    expect(ended()).toBeInTheDocument();
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(/Moved to next term/)).toBeNull();
  });

  it("lets the part on screen finish when the batch says so, then ends with the heading alone", () => {
    signals.lessonWithdrawn = true;
    render(<LessonPlayer lesson={LESSON} plan={null} live />);

    // The part the child is in is not cut off.
    expect(ended()).toBeNull();
    expect(screen.getByText("Body of Numerators.")).toBeInTheDocument();

    fireEvent.click(button("Next"));

    expect(ended()).toBeInTheDocument();
    // The batch carries no line for the child: none is made up.
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(screen.queryByText("Your teacher is having another look at it.")).toBeNull();
  });
});
