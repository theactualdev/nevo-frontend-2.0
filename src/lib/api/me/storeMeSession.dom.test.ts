import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_COOKIE,
  clearSession,
  getSession,
  onSessionChange,
} from "@/lib/auth/session";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ api }));

import { storeMeSession } from "./account";

/**
 * The /me doors' one way to keep a session (plan, shared piece 2): a /me
 * learner's role is "student", as a school child's is, so the account type
 * has to come from `GET /auth/me` and go into the session before the guard
 * can tell them apart.
 *
 * Asked before the session is stored, as the new token, so the session is
 * stored once and says it is /me's from the start: stored first, it was a
 * school student's until the answer came, and the root providers read that
 * one's settings and notifications, which refuse a /me account (Hub, 5 Dec;
 * `storeMeSession.quiet.dom.test.tsx`).
 */

const LOGIN = {
  accessToken: "tok",
  tokenType: "bearer",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  userId: "u1",
  role: "student",
  replacedSession: false,
};

const accountCookie = () =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${ACCOUNT_COOKIE}=`))
    ?.split("=")[1];

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  clearSession();
});
afterEach(() => clearSession());

describe("storeMeSession", () => {
  it("asks as the new token before storing anything, then stores the session once, with its account type", async () => {
    let atAsk: unknown = "not asked";
    let carried: unknown;
    api.get.mockImplementation(
      async (path: string, options?: { headers?: Record<string, string> }) => {
        atAsk = getSession();
        carried = options?.headers?.Authorization;
        expect(path).toBe("/api/v1/auth/me");
        return { userId: "u1", accountType: "individual", role: "student", emailVerified: true };
      },
    );
    let stores = 0;
    const off = onSessionChange(() => {
      stores += 1;
    });
    const who = await storeMeSession(LOGIN);
    // The store announces a microtask later.
    await Promise.resolve();
    off();
    expect(atAsk).toBeNull();
    expect(carried).toBe("Bearer tok");
    expect(stores).toBe(1);
    expect(who.accountType).toBe("individual");
    expect(getSession()).toMatchObject({
      token: "tok",
      expiresAt: LOGIN.expiresAt,
      userId: "u1",
      role: "student",
      accountType: "individual",
    });
    expect(accountCookie()).toBe("individual");
  });

  it("stores a school account as one too - the door decides what to do with it", async () => {
    api.get.mockResolvedValue({ userId: "u1", accountType: "school", role: "student", emailVerified: true });
    await storeMeSession(LOGIN);
    expect(getSession()?.accountType).toBe("school");
  });

  it("when the question fails, keeps the token with no account type, and says so by failing", async () => {
    api.get.mockRejectedValue(new Error("offline"));
    await expect(storeMeSession(LOGIN)).rejects.toThrow("offline");
    expect(getSession()).toMatchObject({ token: "tok" });
    expect(getSession()?.accountType).toBeUndefined();
    expect(accountCookie()).toBeUndefined();
  });
});
