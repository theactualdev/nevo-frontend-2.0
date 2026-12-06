import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { useStudentLesson } from "./useStudentLesson";
import { clearSession, setSession } from "@/lib/auth/session";
import { FIRST_LESSON_ID } from "@/lib/mocks";
import { ApiError } from "@/lib/api/client";
import { forgetChecks, saveLesson, savedLesson } from "@/lib/offline/savedLessons";
import { resetShelfCheck } from "@/lib/offline/shelfCheck";
import { FRESH_DOWNLOAD } from "@/lib/offline/testDownload";

/**
 * THE SCHOOL'S LESSON READ, ON /ME (wave 1, item 5).
 *
 * The school's read, `GET /api/content/lessons/{id}`, is not a /me route; the
 * shared `GET /api/v1/lessons/{id}` answers the same schema to both. And three
 * things the school's lesson does around that read answer a /me account 403
 * until ME-K1 opens them: the engine's opening plan, the accommodations, and
 * the offline shelf's check. So on /me the lesson is read from the shared
 * route, the engine is not asked, and the shelf is neither read nor written.
 */

const {
  detail,
  modules,
  dashboard,
  adaptation,
  accommodations,
  offlineDownloadStatus,
  downloadLesson,
} = vi.hoisted(() => ({
  detail: vi.fn(),
  modules: vi.fn(),
  dashboard: vi.fn(),
  adaptation: vi.fn(),
  accommodations: vi.fn(),
  offlineDownloadStatus: vi.fn(),
  downloadLesson: vi.fn(),
}));

vi.mock("@/lib/api/lessons", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  lessonsApi: { detail, modules, offlineDownloadStatus },
}));
vi.mock("@/lib/offline/lessonPackage", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  downloadLesson,
}));
vi.mock("./useStudentDashboard", () => ({ useStudentDashboard: dashboard }));
vi.mock("./useAdaptation", () => ({ useAdaptation: adaptation }));
vi.mock("./useAccommodations", () => ({
  useAccommodationsState: accommodations,
}));

const LIVE_LESSON = {
  id: FIRST_LESSON_ID,
  title: "Fractions Lesson 3",
  confirmationSummary: null,
  segments: [
    {
      id: "seg-1",
      segmentKey: "s1",
      contentType: "explanatory_text",
      sequenceOrder: 1,
      title: "Numerators",
      body: "The number on top.",
      availableModalities: ["text"],
      comprehensionCheckpoints: [],
      textVariant: null,
      visualVariant: null,
      audioVariant: null,
      interactiveVariant: null,
      calculationVariant: null,
      needsReview: false,
      reviewReasons: [],
    },
  ],
};

const onMe = ({ children }: { children: ReactNode }) => (
  <LearnerRouteProvider route="me">{children}</LearnerRouteProvider>
);

const signIn = () =>
  setSession({
    token: "tok-test",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });

beforeEach(() => {
  clearSession();
  window.localStorage.clear();
  forgetChecks();
  resetShelfCheck();
  offlineDownloadStatus.mockReset();
  downloadLesson.mockReset();
  modules.mockResolvedValue([]);
  dashboard.mockReturnValue({ data: null, loading: false, failed: false });
  // The engine never answers: on /me it is never asked, so nothing may wait.
  adaptation.mockReturnValue({ plan: null, error: null });
  accommodations.mockReturnValue({ active: null, settled: true, support: null });
});

afterEach(() => {
  cleanup();
  clearSession();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("useStudentLesson on /me", () => {
  it("reads the lesson from the shared route", async () => {
    signIn();
    detail.mockResolvedValue(LIVE_LESSON);

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.lesson).not.toBeNull());
    expect(detail).toHaveBeenCalledWith(FIRST_LESSON_ID, "me");
  });

  it("never asks the engine for an opening plan, and opens without one", async () => {
    signIn();
    detail.mockResolvedValue(LIVE_LESSON);

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    // Loading ends with no plan ever arriving: nothing is waited on.
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.lesson?.title).toBe("Fractions Lesson 3");
    expect(adaptation).toHaveBeenCalled();
    for (const call of adaptation.mock.calls) expect(call[0]).toBeUndefined();
  });

  it("is a failed read when the read fails, never a saved copy", async () => {
    signIn();
    saveLesson("learner-1", LIVE_LESSON as never, FRESH_DOWNLOAD);
    detail.mockRejectedValue(new ApiError(0, "Network"));

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.lesson).toBeNull();
    expect(offlineDownloadStatus).not.toHaveBeenCalled();
  });

  it("does not check or refresh a saved copy after a read that works", async () => {
    signIn();
    saveLesson(
      "learner-1",
      { ...LIVE_LESSON, title: "Old title" } as never,
      FRESH_DOWNLOAD,
    );
    detail.mockResolvedValue(LIVE_LESSON);

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.lesson).not.toBeNull());
    await act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    // On the school route this copy is brought up to date (see
    // "keeps a saved copy as fresh as the last online open").
    expect(savedLesson("learner-1", FIRST_LESSON_ID)?.title).toBe("Old title");
    expect(offlineDownloadStatus).not.toHaveBeenCalled();
    expect(downloadLesson).not.toHaveBeenCalled();
  });

  it("is a lesson that did not open, not a failed load, when Nevo could not prepare it", async () => {
    // The shared read's refusal for a lesson whose preparation failed. The
    // server's message invites the learner to send it in; nothing of it is
    // kept, and no retry is offered for a lesson a retry cannot prepare.
    signIn();
    detail.mockRejectedValue(
      new ApiError(409, "Conflict", {
        detail: {
          code: "lesson_preparation_failed",
          message: "Nevo could not prepare this one. Send it to us.",
        },
      }),
    );

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.missing).toBe(true);
    expect(result.current.failed).toBe(false);
    expect(result.current.lesson).toBeNull();
  });

  it("is still a failed load for any other 409", async () => {
    signIn();
    detail.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "something_else" } }),
    );

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID), {
      wrapper: onMe,
    });

    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.missing).toBe(false);
  });

  it("still reads the school's route off /me", async () => {
    signIn();
    detail.mockResolvedValue(LIVE_LESSON);

    const { result } = renderHook(() => useStudentLesson(FIRST_LESSON_ID));

    await waitFor(() => expect(result.current.lesson).not.toBeNull());
    expect(detail).toHaveBeenCalledWith(FIRST_LESSON_ID, "school");
  });
});
