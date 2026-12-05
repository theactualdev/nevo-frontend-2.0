import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { consentAnswer, useConsentGate } from "./useConsentGate";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * THE SCHOOL'S CONSENT GATE, ON /ME.
 *
 * `GET /api/v1/students/me/consent-gate` is closed to a /me account: it
 * answers 403 `school_account_required` (`account_scope.py`, e074d67). Read
 * there, it failed every time - so the baseline sent a /me learner to the
 * school's unchecked hold, and the event stream re-read it every minute for
 * as long as the page stayed open.
 *
 * And it asks nothing /me has. A /me consent is `not_required`,
 * `outstanding`, `granted` or `dormant`, never withdrawn, and the server gates
 * one thing on it: "Upload is the one gated action" (ruling A, 24 Nov,
 * `consent/guardian.py`). So on /me the gate is not read, and answers that
 * nothing has been withdrawn.
 */

const { myConsentGate } = vi.hoisted(() => ({ myConsentGate: vi.fn() }));
vi.mock("@/lib/api/consents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/consents")>();
  return { ...actual, consentsApi: { ...actual.consentsApi, myConsentGate } };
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

/** Let any read the hook started, and what it sets off, settle. */
const settled = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

beforeEach(() => {
  myConsentGate.mockReset();
  myConsentGate.mockResolvedValue({
    studentId: "learner-1",
    granted: true,
    requiredType: "learning_data",
    status: "granted",
  });
  clearSession();
});

afterEach(() => {
  clearSession();
});

describe("useConsentGate on /me", () => {
  it("never reads the school's gate, which refuses a /me account", async () => {
    signIn();
    renderHook(() => useConsentGate({ retry: true }), { wrapper: onMe });
    await settled();

    expect(myConsentGate).not.toHaveBeenCalled();
  });

  it("answers that nothing is withdrawn, so a capture may go ahead", async () => {
    signIn();
    const { result } = renderHook(() => useConsentGate(), { wrapper: onMe });
    await settled();

    expect(consentAnswer(result.current)).toBe("allowed");
  });

  it("answers for nobody when nobody is signed in, as on the school's route", async () => {
    const { result } = renderHook(() => useConsentGate(), { wrapper: onMe });
    await settled();

    expect(consentAnswer(result.current)).toBe("unknown");
    expect(myConsentGate).not.toHaveBeenCalled();
  });

  it("still reads the gate on the school's route", async () => {
    signIn();
    const { result } = renderHook(() => useConsentGate());

    await waitFor(() => expect(consentAnswer(result.current)).toBe("allowed"));
    expect(myConsentGate).toHaveBeenCalledTimes(1);
  });
});
