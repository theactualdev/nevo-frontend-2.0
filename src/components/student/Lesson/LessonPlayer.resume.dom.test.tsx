import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LessonPlayer } from "./LessonPlayer";
import { clearSession, setSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/api/client";
import type { Lesson } from "@/lib/types";

/**
 * 17h, "WELCOME BACK" (Lydia, 1 Dec, L112 c: "'Welcome back' with 'Carry on
 * from here' until S48"). A lesson reopened at the child's own saved place,
 * part way in, opens on it inside the player's chrome - no part line and no
 * "Start this lesson again" until S48 - and nothing is counted until "Carry
 * on from here".
 */

const SESSION = "4f1c2a9e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";

const progress = vi.hoisted(() => ({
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

const { trackEvent, saveAttempt, controlBreak, push, startSession } = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  saveAttempt: vi.fn(),
  controlBreak: vi.fn(),
  push: vi.fn(),
  startSession: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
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
      startSession: (...a: unknown[]) => startSession(...a),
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


const button = (name: string | RegExp) => screen.getByRole("button", { name });
const sent = (type: string) =>
  trackEvent.mock.calls.filter(([t]) => t === type).map(([, p]) => p);

beforeEach(() => {
  progress.sessionId = SESSION;
  progress.report.mockReset();
  progress.opened = null;
  startSession.mockReset();
  trackEvent.mockReset();
  push.mockReset();
  saveAttempt.mockReset().mockResolvedValue({});
  controlBreak.mockReset();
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
  vi.restoreAllMocks();
});

describe("Welcome back, on a lesson stopped part way", () => {
  it("opens on it at the child's own place, with its one control, before any section", () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(button("Carry on from here")).toBeInTheDocument();
    // Lydia's reduced form until S48: no part line, no start again.
    expect(screen.queryByRole("button", { name: /Start this lesson again/ })).toBeNull();
    expect(screen.queryByText(/You stopped at/)).toBeNull();
    // The player's chrome around it, and no section and no arrows.
    expect(button("Exit lesson")).toBeInTheDocument();
    expect(screen.queryByText("Body of Denominators.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();

    fireEvent.click(button("Carry on from here"));

    expect(screen.getByText("Body of Denominators.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
  });

  it("counts nothing while it shows: the section's time starts on the tap", () => {
    let mono = 1_000;
    vi.spyOn(performance, "now").mockImplementation(() => mono);
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);

    // Ten seconds on the card.
    mono += 10_000;
    fireEvent.click(button("Carry on from here"));
    // Two on the section, then on to the check.
    mono += 2_000;
    fireEvent.click(button("Next"));

    expect(sent("time_on_segment")).toEqual([
      expect.objectContaining({ segmentId: "seg-2", durationMs: 2_000 }),
    ]);
  });

  it("leaves straight out from the exit, recorded as leaving at the place the child stopped", () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);

    fireEvent.click(button("Exit lesson"));

    // No leave dialog: nothing has started on this visit.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(progress.report).toHaveBeenCalledWith("exited", { segment: 1 });
    expect(push).toHaveBeenCalledWith("/student/dashboard");
    expect(sent("time_on_segment")).toEqual([]);
  });

  it("is not drawn at the top of a lesson, for a start again, or where the place was not read", () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={0} />);
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
    expect(screen.getByText("Body of Numerators.")).toBeInTheDocument();
    cleanup();

    // A start again after a reroute is not the child's own place.
    render(<LessonPlayer lesson={LESSON} plan={null} live startAt={1} />);
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
    expect(screen.getByText("Body of Denominators.")).toBeInTheDocument();
    cleanup();

    render(<LessonPlayer lesson={LESSON} plan={null} live resumed placeUnknown startAt={1} />);
    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
  });

  it("is not drawn on a finished lesson reopened, which opens at the top", () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live finished resumed startAt={1} />);

    expect(screen.queryByRole("heading", { name: "Welcome back" })).toBeNull();
  });
});

/**
 * S48 (Teslim, b9142de, 1 Dec): the full 17h - the session's label for the
 * part in the frame's line, "Start this lesson again" on the server, and
 * SL-141's check reopened where the child stopped at one not passed.
 */
describe("Welcome back, in full (S48)", () => {
  const stoppedAt = (over: Record<string, unknown> = {}) => {
    progress.opened = {
      sessionId: SESSION,
      resumed: true,
      resumePoint: {
        segmentId: "seg-2",
        partNumber: 2,
        partCount: 2,
        partTitle: "Denominators",
        label: "Part 2 of 2: Denominators",
        stoppedAtUnpassedCheck: false,
        unpassedCheckQuestionId: null,
        ...over,
      },
    };
  };

  it("says where the child stopped, in the session's own words, in the frame's line", () => {
    stoppedAt();
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);

    const part = screen.getByText("Part 2 of 2: Denominators");
    expect(part.tagName).toBe("STRONG");
    expect(part.closest("p")).toHaveTextContent(
      "You stopped at Part 2 of 2: Denominators last time. Stopping partway is fine - it’s right where you left it.",
    );
  });

  it("names no part before the session says, or for a part the lesson is not opening on", () => {
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);
    expect(screen.queryByText(/You stopped at/)).toBeNull();
    cleanup();

    stoppedAt({ segmentId: "seg-1", label: "Part 1 of 2: Numerators" });
    render(<LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} />);
    expect(screen.queryByText(/You stopped at/)).toBeNull();
  });

  it("starts the lesson again on the server, then afresh at the top", async () => {
    stoppedAt();
    startSession.mockResolvedValue({ sessionId: "s-new", resumed: false, depth: "standard" });
    const onStartAgain = vi.fn();
    render(
      <LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} onStartAgain={onStartAgain} />,
    );

    fireEvent.click(button("Start this lesson again"));
    await screen.findByRole("heading", { name: "Welcome back" });
    await vi.waitFor(() => expect(onStartAgain).toHaveBeenCalledWith(0, "standard"));

    expect(startSession).toHaveBeenCalledExactlyOnceWith("lesson-1", { startAgain: true });
  });

  it("offers no start again where nothing can start one", () => {
    stoppedAt();
    render(<LessonPlayer lesson={LESSON} plan={null} resumed startAt={1} />);

    expect(screen.queryByRole("button", { name: "Start this lesson again" })).toBeNull();
  });

  /*
   * THE START AGAIN'S OPEN, REFUSED FOR GOOD (the Hub, 10 Dec). The same two
   * refusals the first open takes as the lesson's nothing-state are that here
   * too: an earlier idea still to work through, and a completed lesson with
   * no sitting. Frame 28's D90, its one way back, no retry. Anything else
   * gives the button back, as it did.
   */
  it.each(["prerequisite_work_required", "completed_session_unavailable"])(
    "is the lesson's nothing-state when the server refuses it (%s)",
    async (code) => {
      stoppedAt();
      startSession.mockRejectedValue(
        new ApiError(409, "Conflict", { detail: { code, message: "Refused." } }),
      );
      const onStartAgain = vi.fn();
      render(
        <LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} onStartAgain={onStartAgain} />,
      );

      fireEvent.click(button("Start this lesson again"));

      expect(
        await screen.findByRole("heading", { name: "We couldn't open that lesson." }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(screen.queryByText(/try again/i)).toBeNull();
      expect(onStartAgain).not.toHaveBeenCalled();

      fireEvent.click(button("Back to lessons"));
      expect(push).toHaveBeenCalledWith("/student/lessons");
      expect(startSession).toHaveBeenCalledTimes(1);
    },
  );

  it("gives the button back on any other failure", async () => {
    stoppedAt();
    startSession.mockRejectedValue(new ApiError(503, "Service Unavailable", {}));
    const onStartAgain = vi.fn();
    render(
      <LessonPlayer lesson={LESSON} plan={null} live resumed startAt={1} onStartAgain={onStartAgain} />,
    );

    fireEvent.click(button("Start this lesson again"));
    await vi.waitFor(() => expect(button("Start this lesson again")).toBeEnabled());

    expect(screen.queryByText("We couldn't open that lesson.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(onStartAgain).not.toHaveBeenCalled();
  });

  it("reopens the check the child stopped at, not passed yet, on Carry on (SL-141)", async () => {
    const CHECKED = {
      ...LESSON,
      segments: [
        LESSON.segments[0],
        {
          ...LESSON.segments[1],
          quickCheck: {
            id: "cp-a",
            question: "Which number is on the bottom?",
            options: [
              { id: "a", label: "The denominator", value: "a" },
              { id: "b", label: "The numerator", value: "b" },
            ],
            correctNote: "That's it",
            recoveryNote: "Not quite.",
            holds: true,
          },
        },
      ],
    } as unknown as Lesson;
    stoppedAt({ stoppedAtUnpassedCheck: true, unpassedCheckQuestionId: "cp-a" });
    render(<LessonPlayer lesson={CHECKED} plan={null} live resumed startAt={1} />);

    fireEvent.click(button("Carry on from here"));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Which number is on the bottom?");
  });
});
