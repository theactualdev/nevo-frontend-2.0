import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { useLessonProgress } from "./useLessonProgress";
import { LESSON_STATUS } from "@/lib/api/lessons";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * THE SITTING, ON /ME. Opening it (`POST /api/v1/lessons/{id}/session`) and
 * writing to it (`PUT .../progress`) are routes /me shares with the school
 * (`account_scope` SHARED_ROUTES), and the focus events and the learner's
 * place both hang off this session. Item 5 turned off what /me is refused;
 * this pins that the sitting was not caught with it (Hub, 5 Dec).
 */

const saveProgress = vi.hoisted(() => vi.fn());
const startSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/lessons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/lessons")>();
  return {
    ...actual,
    lessonsApi: {
      startSession: (...a: unknown[]) => startSession(...a),
      saveProgress: (...a: unknown[]) => saveProgress(...a),
    },
  };
});

vi.mock("@/lib/lessons/pendingProgress", () => ({
  holdProgress: vi.fn(),
  clearProgress: vi.fn(),
  flushPendingProgress: vi.fn(),
  claimSlot: vi.fn(() => () => {}),
  holdsAnswers: vi.fn(() => false),
  sendHeldAnswers: vi.fn(() => Promise.resolve("sent")),
  adoptAnswers: vi.fn(),
  settleAnswers: vi.fn(),
}));

const onMe = ({ children }: { children: ReactNode }) => (
  <LearnerRouteProvider route="me">{children}</LearnerRouteProvider>
);

beforeEach(() => {
  clearSession();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
  saveProgress.mockReset().mockResolvedValue({});
  startSession.mockReset().mockResolvedValue({ sessionId: "sess-1" });
});

afterEach(() => {
  clearSession();
});

describe("useLessonProgress on /me", () => {
  it("opens the sitting, and writes the learner's place to it", async () => {
    const { result } = renderHook(() => useLessonProgress("les-1", true), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.sessionId).toBe("sess-1"));
    expect(startSession).toHaveBeenCalledWith("les-1");

    result.current.report(LESSON_STATUS.IN_PROGRESS, { segment: 1 });

    await waitFor(() => expect(saveProgress).toHaveBeenCalled());
    const body = saveProgress.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(body.sessionId).toBe("sess-1");
    // Nobody sets a /me learner work, so no assignment rides the write.
    expect(body).not.toHaveProperty("assignmentId");
  });
});
