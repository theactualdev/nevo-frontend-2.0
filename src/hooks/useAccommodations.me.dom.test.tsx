import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { useAccommodationsState } from "./useAccommodations";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * THE ACCOMMODATIONS READ, ON /ME.
 *
 * Both routes it reads - `GET /api/session/state/{id}` and its fallback,
 * `GET /api/intelligence/accommodations/{id}` - answer a /me account 403
 * until ME-K1 opens them. The lesson waits on this read before its first
 * frame, so asking meant two refusals in front of every lesson. On /me it
 * asks neither and settles at once with none, which is what a refused read
 * already meant.
 */

const { accommodations, sessionState } = vi.hoisted(() => ({
  accommodations: vi.fn(),
  sessionState: vi.fn(),
}));
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return { ...actual, studentsApi: { ...actual.studentsApi, accommodations } };
});
vi.mock("@/lib/api/intelligence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/intelligence")>();
  return {
    ...actual,
    intelligenceApi: { ...actual.intelligenceApi, sessionState },
  };
});

const onMe = ({ children }: { children: ReactNode }) => (
  <LearnerRouteProvider route="me">{children}</LearnerRouteProvider>
);

const signIn = () =>
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });

beforeEach(() => {
  accommodations.mockReset();
  sessionState.mockReset();
  sessionState.mockResolvedValue({
    studentId: "learner-1",
    configured: true,
    engineConfig: { support: { shorterTextBlocks: true } },
    baselineVersion: 1,
    accommodations: ["reading"],
    consentState: "given",
  });
  clearSession();
});

afterEach(() => {
  clearSession();
});

describe("useAccommodationsState on /me", () => {
  it("reads neither route, and is settled from its first render with none", async () => {
    signIn();

    const { result } = renderHook(() => useAccommodationsState(), {
      wrapper: onMe,
    });

    // Settled before any read could have answered: the lesson does not wait.
    expect(result.current).toEqual({ active: null, settled: true, support: null });
    await act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(sessionState).not.toHaveBeenCalled();
    expect(accommodations).not.toHaveBeenCalled();
    expect(result.current.active).toBeNull();
  });

  it("still reads on the school route", async () => {
    // The same read, unwrapped: the school's child keeps their accommodations.
    signIn();

    const { result } = renderHook(() => useAccommodationsState());

    expect(result.current.settled).toBe(false);
    await act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(sessionState).toHaveBeenCalledWith("learner-1");
    expect(result.current.active?.reading).toBe(true);
  });
});
