import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * /me ON THE CLIENT'S GLOBAL DOORS (3 Dec). A /me learner's session says
 * `role: "student"`, as a school child's does, and every global door was
 * chosen by role - so a /me learner whose session ended, or who had not
 * finished onboarding, was sent to a school page. The route guard turns a /me
 * session away from those, so they landed on /me's Home having lost the place
 * they were in, with nothing said. The page they were on is a /me page exactly
 * when the session was a /me one (the guard keeps it so), and it is still
 * there to read after the session has been cleared.
 *
 * jsdom will not let a test observe `location.assign` (see
 * `client.dom.test.ts`), so what is checked is which door the client asks,
 * and with what. Each request gets a fresh client: the first door taken
 * latches the rest shut, which would let a later case pass for the wrong
 * reason.
 */

const doors = vi.hoisted(() => ({
  withdrawnDoor: vi.fn<(...args: unknown[]) => string | null>(() => null),
  onboardingDoor: vi.fn<(...args: unknown[]) => string | null>(() => null),
  meOnboardingDoor: vi.fn<(...args: unknown[]) => string | null>(() => null),
}));

vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  clearSession: vi.fn(),
  getSession: () => ({
    token: "tok-live",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    userId: "learner-1",
    role: "student",
  }),
  getToken: () => "tok-live",
}));
vi.mock("@/lib/auth/consentHold", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/consentHold")>()),
  withdrawnDoor: (...args: unknown[]) => doors.withdrawnDoor(...args),
}));
vi.mock("@/lib/auth/onboardingGate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/onboardingGate")>()),
  onboardingDoor: (...args: unknown[]) => doors.onboardingDoor(...args),
}));
vi.mock("./me/doors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./me/doors")>()),
  meOnboardingDoor: (...args: unknown[]) => doors.meOnboardingDoor(...args),
}));

/** A fresh client, refused with this status and body on every request. */
async function refusedClient(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
  vi.resetModules();
  return (await import("./client")).api;
}

afterEach(() => {
  vi.unstubAllGlobals();
  doors.withdrawnDoor.mockClear();
  doors.onboardingDoor.mockClear();
  doors.meOnboardingDoor.mockClear();
  window.history.replaceState(null, "", "/");
});

describe("sessionExpiredDoor from a /me page", () => {
  it("is /me's sign-in, with the reason and the way back", async () => {
    const { sessionExpiredDoor } = await import("./client");
    expect(sessionExpiredDoor("student", "session_replaced", "/me/lessons/l-1")).toBe(
      "/me/sign-in?reason=session_replaced&next=%2Fme%2Flessons%2Fl-1",
    );
  });

  it("leaves a school child's door as it was", async () => {
    const { sessionExpiredDoor } = await import("./client");
    expect(sessionExpiredDoor("student", null, "/student/progress")).toBe(
      "/auth/session-expired?next=%2Fstudent%2Fprogress",
    );
  });
});

describe("a refusal until onboarding is finished", () => {
  const refused = { detail: { code: "onboarding_required", navigatesTo: "/student/onboarding" } };

  it("on a /me page asks /me's door, with the refused page and its query", async () => {
    window.history.replaceState(null, "", "/me/lessons/l-1?segment=2");
    const api = await refusedClient(409, refused);

    await expect(api.get("/api/v1/lessons/l-1")).rejects.toThrow();

    expect(doors.meOnboardingDoor).toHaveBeenCalledWith(409, refused, "/me/lessons/l-1", "?segment=2");
    expect(doors.onboardingDoor).not.toHaveBeenCalled();
  });

  it("on a school page still asks the school's door", async () => {
    window.history.replaceState(null, "", "/student/lessons/les-1");
    const api = await refusedClient(409, refused);

    await expect(api.get("/api/v1/lessons/les-1")).rejects.toThrow();

    expect(doors.onboardingDoor).toHaveBeenCalled();
    expect(doors.meOnboardingDoor).not.toHaveBeenCalled();
  });
});

describe("a consent-withdrawn refusal", () => {
  const withdrawn = { detail: { code: "consent_withdrawn" } };

  it("on a /me page is not the school's held screen's to answer", async () => {
    window.history.replaceState(null, "", "/me/home");
    const api = await refusedClient(403, withdrawn);

    await expect(api.get("/api/v1/lessons")).rejects.toThrow();

    expect(doors.withdrawnDoor).not.toHaveBeenCalled();
  });

  it("on a school page still is", async () => {
    window.history.replaceState(null, "", "/student/dashboard");
    const api = await refusedClient(403, withdrawn);

    await expect(api.get("/api/v1/lessons")).rejects.toThrow();

    expect(doors.withdrawnDoor).toHaveBeenCalled();
  });
});

describe("/me's doors", () => {
  it("are sent as nobody, whoever is signed in", async () => {
    const { isAnonymousPath } = await import("./client");
    for (const door of [
      "/api/v1/auth/register",
      "/api/v1/auth/verify-email",
      "/api/v1/auth/verify-email/resend",
      "/api/v1/auth/password-reset/request",
      "/api/v1/guardian/tok-abc",
      "/api/v1/guardian/tok-abc/consent",
      "/api/v1/me/waitlist",
    ]) {
      expect(isAnonymousPath(door), door).toBe(true);
    }
  });

  it("do not take /me's signed-in calls with them", async () => {
    const { isAnonymousPath } = await import("./client");
    for (const signedIn of [
      "/api/v1/auth/me",
      "/api/v1/me/consent",
      "/api/v1/me/guardian-invite",
      "/api/v1/me/usage",
    ]) {
      expect(isAnonymousPath(signedIn), signedIn).toBe(false);
    }
  });

  it("go out with no token while a session is held", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 202 }));
    vi.stubGlobal("fetch", fetch);
    vi.resetModules();
    const { api } = await import("./client");

    await api.post("/api/v1/auth/verify-email/resend", { email: "ada@example.com" });

    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).has("Authorization")).toBe(false);
  });
});
