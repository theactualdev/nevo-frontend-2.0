import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * THE EVENT STREAM, ON /ME.
 *
 * No signal route is open to a /me account (`account_scope.py`, e074d67: the
 * ingest is not among its shared routes), so every batch would be refused 403
 * - and a 4xx batch is dropped, which is the same loss with a request for
 * each. Which engine routes open to /me, and when, is ME-K1 (asked of
 * Teslim). Until then nothing is collected on /me, so nothing is sent, held in
 * the outbox or re-tried: the plan's "signals and adapt are called only if
 * ME-K1 opens them".
 */

const submitBatch = vi.fn(async (_envelope: unknown, events: unknown[]) => ({
  sessionId: "s",
  acceptedEvents: events.length,
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, signalsApi: { submitBatch } };
});

const myConsentGate = vi.fn();
vi.mock("@/lib/api/consents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/consents")>();
  return { ...actual, consentsApi: { ...actual.consentsApi, myConsentGate } };
});

const { useSignals } = await import("./useSignals");
const { clearSession, setSession } = await import("@/lib/auth/session");
const { LearnerRouteProvider } = await import("@/components/student/learnerRoute");

const UUID = "fd0cba6c-0828-48e3-8510-c78146a5d449";
const OUTBOX = "nevo.signals.outbox";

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

/** Let the consent gate's read answer, and what it sets off, settle. */
const answered = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

beforeEach(() => {
  submitBatch.mockClear();
  clearSession();
  window.localStorage.clear();
  myConsentGate.mockReset();
  myConsentGate.mockResolvedValue({
    studentId: "learner-1",
    granted: true,
    blocked: false,
    requiredType: "data_processing",
    status: "confirmed",
  });
});

describe("useSignals on /me", () => {
  it("collects nothing, so nothing is sent or held while the signal routes are closed to /me", async () => {
    signIn();
    const { result, unmount } = renderHook(
      () => useSignals(UUID, undefined, "profiling"),
      { wrapper: onMe },
    );
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", {});
      result.current.flush();
    });
    // The page going away is the outbox's last chance to keep anything.
    window.dispatchEvent(new Event("pagehide"));
    unmount();

    expect(submitBatch).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(OUTBOX)).toBeNull();
  });

  it("still sends on the school's route", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, undefined, "profiling"));
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", {});
      result.current.flush();
    });

    expect(submitBatch).toHaveBeenCalledTimes(1);
  });
});
