import { describe, expect, it, vi } from "vitest";
import { rememberedChildren } from "./deviceRoster";
import {
  clearSession,
  getRememberedProfile,
  getSession,
  getStoredDisplayName,
  getToken,
  rememberProfile,
  retireLegacyDisplayName,
  setSession,
  setStoredDisplayName,
} from "./session";
import { onSessionEnd, type EndedSession } from "./sessionEnd";

/**
 * The session store decides who the app thinks you are, so its edges are
 * security-adjacent rather than merely functional. Two behaviours here fixed
 * real defects and are the reason this file is tested first:
 *
 *   - an EXPIRED session must read as no session. It is held in localStorage,
 *     which the server never sees and which survives indefinitely, so the
 *     expiry check is the only thing standing between a stale token and a
 *     console rendering someone's roster.
 *   - the remembered profile must survive `clearSession`. Signing out is not
 *     forgetting the device: the child's next sign-in shows their name and
 *     avatar, and clearing it would strand them at a login screen that no
 *     longer knows who they are.
 */

const future = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();
const past = () => new Date(Date.now() - 60 * 1000).toISOString();

const session = (expiresAt: string) => ({
  token: "tok-abc",
  expiresAt,
  userId: "user-1",
  role: "teacher",
});

describe("session store", () => {
  it("returns a stored session that has not expired", () => {
    setSession(session(future()));
    expect(getSession()?.token).toBe("tok-abc");
    expect(getToken()).toBe("tok-abc");
  });

  it("treats an expired session as no session at all", () => {
    setSession(session(past()));
    expect(getSession()).toBeNull();
    expect(getToken()).toBeUndefined();
  });

  it("clears an expired session from storage rather than leaving it to be re-read", () => {
    setSession(session(past()));
    getSession();
    // Reading it again must not resurrect it, and nothing should remain for a
    // later reader to find.
    expect(getSession()).toBeNull();
    const raw = Object.keys(window.localStorage).some((k) =>
      (window.localStorage.getItem(k) ?? "").includes("tok-abc"),
    );
    expect(raw).toBe(false);
  });

  it("forgets the session on sign-out", () => {
    setSession(session(future()));
    clearSession();
    expect(getSession()).toBeNull();
    expect(getToken()).toBeUndefined();
  });

  it("keeps the device's memory of the child across sign-out", () => {
    rememberProfile({
      schoolCode: "NEVO-BGA4827",
      loginIdentifier: "amara.k7",
      displayName: "Amara",
    });
    setSession(session(future()));
    clearSession();

    // Signing out is not forgetting the device. The roster is that memory:
    // the old single-profile copy goes at sign-out (19 Oct) - see
    // `sessionLeftovers.dom.test.ts`.
    expect(rememberedChildren()).toEqual([
      expect.objectContaining({
        schoolCode: "NEVO-BGA4827",
        loginIdentifier: "amara.k7",
        displayName: "Amara",
      }),
    ]);
  });

  it("reports no remembered profile on a device that has none", () => {
    expect(getRememberedProfile()).toBeNull();
  });

  it("survives unreadable storage rather than throwing into a render", () => {
    // A corrupted value is not hypothetical: this is localStorage, and a half
    // written entry or a value from an older shape both land here. Returning
    // null lets the app route to sign-in; throwing would take a screen down.
    window.localStorage.setItem("nevo.auth.session", "{not json");
    expect(() => getSession()).not.toThrow();
    expect(getSession()).toBeNull();
  });
});

describe("how a session signed in", () => {
  /*
   * Onboarding branches on it - an SSO child skips three steps and the PIN -
   * and it lived only in React state, so a reload put an SSO child on the
   * manual path. It is kept with the session now.
   */
  it("is kept with the session, so a reload still knows it", () => {
    setSession({ ...session(future()), method: "sso" });

    expect(
      JSON.parse(window.localStorage.getItem("nevo.auth.session") ?? "{}"),
    ).toMatchObject({ method: "sso" });
  });

  it("survives a token refresh, which does not say how anyone signed in", () => {
    setSession({ ...session(future()), method: "sso" });
    // `authApi.refresh` stores the login shape, which has no method.
    setSession({ ...session(future()), token: "tok-refreshed" });

    expect(getSession()).toMatchObject({ token: "tok-refreshed", method: "sso" });
  });

  it("is never handed to a different account", () => {
    setSession({ ...session(future()), method: "sso" });
    setSession({ ...session(future()), userId: "user-2" });

    expect(getSession()?.method).toBeUndefined();
  });
});

/*
 * WHICH KIND OF ACCOUNT, for /me (3 Dec). A /me learner's session says
 * `role: "student"`, exactly as a school child's does, so the role cannot tell
 * the route guard which product is theirs. `GET /auth/me` says
 * (`accountType`), and it is kept with the session and mirrored to a cookie of
 * its own, as the role is.
 */
describe("which kind of account signed in", () => {
  const ACCOUNT = "nevo.account";
  const accountCookie = () =>
    document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${ACCOUNT}=`) && c.length > ACCOUNT.length + 1);

  it("is kept with the session and mirrored for the route guard", () => {
    clearSession();
    setSession({ ...session(future()), role: "student", accountType: "individual" });

    expect(
      JSON.parse(window.localStorage.getItem("nevo.auth.session") ?? "{}"),
    ).toMatchObject({ accountType: "individual" });
    expect(accountCookie()).toBe(`${ACCOUNT}=individual`);
  });

  it("survives a token refresh, which does not say what kind of account it is", () => {
    clearSession();
    setSession({ ...session(future()), accountType: "individual" });
    setSession({ ...session(future()), token: "tok-refreshed" });

    expect(getSession()).toMatchObject({
      token: "tok-refreshed",
      accountType: "individual",
    });
    expect(accountCookie()).toBe(`${ACCOUNT}=individual`);
  });

  it("is never handed to a different account", () => {
    clearSession();
    setSession({ ...session(future()), accountType: "individual" });
    setSession({ ...session(future()), userId: "user-2" });

    expect(getSession()?.accountType).toBeUndefined();
    expect(accountCookie()).toBeUndefined();
  });

  it("goes when the session does", () => {
    clearSession();
    setSession({ ...session(future()), accountType: "individual" });
    clearSession();

    expect(accountCookie()).toBeUndefined();
  });

  it("is not mirrored for a session that never said", () => {
    // Every school door stores a session without asking, and the guard reads
    // no cookie as a school account, exactly as it did before /me.
    clearSession();
    setSession(session(future()));

    expect(accountCookie()).toBeUndefined();
  });
});

describe("the name a child is called on a shared tablet", () => {
  /*
   * The name used to come from the ONE legacy remembered profile - whichever
   * child the device remembered last. A child unlocking through the picker was
   * called by another child's name everywhere, and renaming themselves
   * overwrote that other child.
   */
  const as = (userId: string) =>
    setSession({ ...session(future()), userId, role: "student" });

  const remember = (loginIdentifier: string, displayName: string, userId?: string) =>
    rememberProfile({
      schoolCode: "NEVO-1",
      loginIdentifier,
      displayName,
      ...(userId ? { userId } : {}),
    });

  it("is never the last child the device remembered", () => {
    window.localStorage.clear();
    remember("ada.o", "Ada", "ada");
    remember("bayo.k", "Bayo", "bayo");
    as("ada");

    expect(getStoredDisplayName()).toBe("Ada");
  });

  it("says nothing rather than guessing, for an entry that predates account ids", () => {
    window.localStorage.clear();
    remember("bayo.k", "Bayo");
    as("ada");

    expect(getStoredDisplayName()).toBeNull();
  });

  it("renames only the child who is signed in", () => {
    window.localStorage.clear();
    remember("ada.o", "Ada", "ada");
    remember("bayo.k", "Bayo", "bayo");
    as("ada");

    setStoredDisplayName("Adaeze");

    expect(getStoredDisplayName()).toBe("Adaeze");
    as("bayo");
    expect(getStoredDisplayName()).toBe("Bayo");
    // Bayo's own entry is untouched, and no old single-profile copy of
    // anyone is written (19 Oct).
    expect(
      rememberedChildren().find((c) => c.loginIdentifier === "bayo.k")
        ?.displayName,
    ).toBe("Bayo");
    expect(window.localStorage.getItem("nevo.auth.profile")).toBeNull();
  });

  it("is nobody's when nobody is signed in", () => {
    window.localStorage.clear();
    clearSession();
    remember("ada.o", "Ada", "ada");

    expect(getStoredDisplayName()).toBeNull();
  });
});

/**
 * A role cookie with no session behind it.
 *
 * `setSession` writes the cookie and then the token, and swallows a token
 * write that fails. After a reload the route guard let the child through on
 * the cookie, every screen found no token and drew the signed-out walkthrough,
 * and the PIN door bounced them back to it - signed in for the server, signed
 * out for the app, locked out of the screen that would fix it.
 *
 * `hydrate` runs once per page load, so each case loads the module fresh.
 */
describe("a page load that finds the role cookie but no session", () => {
  const ROLE = "nevo.role";
  const cookieSays = () =>
    document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${ROLE}=`) && c.length > ROLE.length + 1);

  const freshLoad = async () => {
    vi.resetModules();
    return import("./session");
  };

  it("drops the cookie, so the door lets the child back in", async () => {
    window.localStorage.clear();
    document.cookie = `${ROLE}=student; Path=/`;

    const fresh = await freshLoad();

    expect(fresh.getSession()).toBeNull();
    expect(cookieSays()).toBeUndefined();
    expect(fresh.arrivedWithoutSession()).toBe(true);
  });

  it("leaves the cookie alone when the session is there", async () => {
    window.localStorage.clear();
    window.localStorage.setItem(
      "nevo.auth.session",
      JSON.stringify(session(future())),
    );
    document.cookie = `${ROLE}=teacher; Path=/`;

    const fresh = await freshLoad();

    expect(fresh.getSession()?.token).toBe("tok-abc");
    expect(cookieSays()).toBe(`${ROLE}=teacher`);
    expect(fresh.arrivedWithoutSession()).toBe(false);
    fresh.clearSession();
  });

  it("drops the account cookie with it", async () => {
    const ACCOUNT = "nevo.account";
    window.localStorage.clear();
    document.cookie = `${ROLE}=student; Path=/`;
    document.cookie = `${ACCOUNT}=individual; Path=/`;

    const fresh = await freshLoad();

    expect(fresh.getSession()).toBeNull();
    expect(
      document.cookie
        .split(";")
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${ACCOUNT}=`) && c.length > ACCOUNT.length + 1),
    ).toBeUndefined();
  });

  it("says nothing happened on a device with neither", async () => {
    window.localStorage.clear();
    document.cookie = `${ROLE}=; Path=/; Max-Age=0`;

    const fresh = await freshLoad();

    expect(fresh.arrivedWithoutSession()).toBe(false);
  });
});

/*
 * A SESSION ENDING IS ANNOUNCED (19 Oct browser-storage audit). What a child
 * leaves on a shared tablet is let go of when their session ends, and every
 * way it ends comes through the session store: Sign out, a door's Back, a
 * lapse, a 401, a closed account - `clearSession` - and the next child signed
 * in over a session nobody ended - `setSession`.
 */
describe("a session ending", () => {
  const settle = () => new Promise<void>((r) => queueMicrotask(r));
  /** Listen from here on: an earlier test's ending, still in flight, is not this one's. */
  const listen = async () => {
    await settle();
    const heard: EndedSession[] = [];
    const off = onSessionEnd((ended) => heard.push(ended));
    return { heard, off };
  };

  it("is announced on sign-out, with whose it was and the token it held", async () => {
    setSession(session(future()));
    const { heard, off } = await listen();

    clearSession();
    await settle();
    off();

    expect(heard).toEqual([
      { userId: "user-1", role: "teacher", token: "tok-abc" },
    ]);
  });

  it("is announced when a session lapses as it is read", async () => {
    setSession(session(past()));
    const { heard, off } = await listen();

    getSession();
    await settle();
    off();

    expect(heard.map((e) => e.userId)).toEqual(["user-1"]);
  });

  it("is announced for a session read from storage before anything else read it", async () => {
    // A fresh page: the sign-out is the first thing to touch the session.
    window.localStorage.setItem(
      "nevo.auth.session",
      JSON.stringify(session(future())),
    );
    await settle();
    await settle();
    vi.resetModules();
    const fresh = await import("./session");
    const { onSessionEnd: listenFresh } = await import("./sessionEnd");
    const heard: string[] = [];
    const off = listenFresh((e) => heard.push(e.userId));

    fresh.clearSession();
    await settle();
    off();

    expect(heard).toEqual(["user-1"]);
  });

  it("is announced for the last child when the next one signs in over them", async () => {
    setSession(session(future()));
    const { heard, off } = await listen();

    setSession({ ...session(future()), userId: "user-2", token: "tok-2" });
    await settle();
    off();

    expect(heard).toEqual([
      { userId: "user-1", role: "teacher", token: "tok-abc" },
    ]);
  });

  it("is not announced for a token refresh, which is the same account", async () => {
    setSession(session(future()));
    const { heard, off } = await listen();

    setSession({ ...session(future()), token: "tok-refreshed" });
    await settle();
    off();

    expect(heard).toEqual([]);
  });

  it("is not announced when nobody was signed in", async () => {
    clearSession();
    const { heard, off } = await listen();

    clearSession();
    await settle();
    off();

    expect(heard).toEqual([]);
  });
});

describe("the bare chosen-name key an older build left (19 Oct)", () => {
  it("is retired, and every account's own name is left alone", () => {
    window.localStorage.setItem("nevo.auth.displayName", "Ada");
    window.localStorage.setItem("nevo.auth.displayName.user-1", "Bayo");

    retireLegacyDisplayName();

    expect(window.localStorage.getItem("nevo.auth.displayName")).toBeNull();
    expect(window.localStorage.getItem("nevo.auth.displayName.user-1")).toBe(
      "Bayo",
    );
  });

  it("was read by nothing: a signed-in child's name never came from it", () => {
    window.localStorage.setItem("nevo.auth.displayName", "Ada");
    setSession(session(future()));

    expect(getStoredDisplayName()).toBeNull();
  });
});
