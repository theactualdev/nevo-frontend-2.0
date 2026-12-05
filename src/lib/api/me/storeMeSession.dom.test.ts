import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_COOKIE, clearSession, getSession } from "@/lib/auth/session";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ api }));

import { storeMeSession } from "./account";

/**
 * The /me doors' one way to keep a session (plan, shared piece 2): a /me
 * learner's role is "student", as a school child's is, so the account type
 * has to come from `GET /auth/me` and go into the session before the guard
 * can tell them apart.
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
  it("stores the token before asking, so the question carries it, then stores the account type with it", async () => {
    let atAsk: unknown = null;
    api.get.mockImplementation(async (path: string) => {
      atAsk = getSession();
      expect(path).toBe("/api/v1/auth/me");
      return { userId: "u1", accountType: "individual", role: "student", emailVerified: true };
    });
    const who = await storeMeSession(LOGIN);
    expect(atAsk).toMatchObject({ token: "tok", userId: "u1" });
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
