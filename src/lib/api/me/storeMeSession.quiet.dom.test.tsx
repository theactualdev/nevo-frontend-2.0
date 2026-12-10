import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { AppProviders } from "@/context/providers";
import { clearSession, getSession } from "@/lib/auth/session";
import { storeMeSession, type MeWhoAmI } from "./account";

/**
 * NO REFUSED CALL ON A /ME SIGN-IN (Hub, 5 Dec).
 *
 * The root providers read a signed-in student's settings and notifications.
 * The notifications route answers a /me account 403 `school_account_required`
 * (`account_scope.py`), and that provider leaves a session alone once it says
 * it is /me's, so the door must never store one that does not say so yet. It
 * stored the token first and asked `GET /auth/me` after, and in between the
 * session was a school student's: a refused call on every /me sign-in.
 *
 * The settings route answers a /me account since e820f78 (ME-K1), so a /me
 * learner's settings are read as a school child's are: once, as the /me
 * account, after it has said it is /me's.
 *
 * The real root providers, session store and API client; only the network
 * is a stand-in, answering as the server does. Who-am-I answers when the
 * test says, so whatever the providers would do in between has its chance.
 */

const LOGIN = {
  accessToken: "tok-me",
  tokenType: "bearer",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  userId: "me-1",
  role: "student",
  replacedSession: false,
};

const WHO: MeWhoAmI = {
  userId: "me-1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Every request that left, as its path and the token it carried. */
let sent: { path: string; auth: string | undefined }[] = [];
let answerWhoAmI: () => void = () => {};

beforeEach(() => {
  clearSession();
  window.localStorage.clear();
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      // The backend's own path: the client goes through the same-origin
      // proxy, `/api/backend` (`client.ts`).
      const path = url
        .replace(/^[a-z]+:\/\/[^/]+/i, "")
        .replace(/^\/api\/backend/, "")
        .split("?")[0];
      const headers = (init?.headers ?? {}) as Record<string, string>;
      sent.push({ path, auth: headers.Authorization });
      if (path === "/api/v1/auth/me") {
        return new Promise<Response>((resolve) => {
          answerWhoAmI = () => resolve(json(200, WHO));
        });
      }
      if (path === "/api/v1/settings/me") {
        return Promise.resolve(json(200, { userId: "me-1", preferences: {} }));
      }
      // Everything else a /me account may not use, as the server refuses it.
      return Promise.resolve(
        json(403, {
          detail: {
            code: "school_account_required",
            message: "This needs a school account.",
          },
        }),
      );
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSession();
  window.localStorage.clear();
  delete document.documentElement.dataset.a11yPending;
});

/** The session store announces a microtask later; let it land. */
const settle = () => act(async () => {});

describe("a /me sign-in under the root providers", () => {
  it("sends no notifications read, and holds no screen once the settings have answered", async () => {
    render(
      <AppProviders>
        <span />
      </AppProviders>,
    );
    await settle();

    let signedIn: Promise<MeWhoAmI> | undefined;
    await act(async () => {
      signedIn = storeMeSession(LOGIN);
    });
    await act(async () => {
      answerWhoAmI();
      await signedIn;
    });
    await settle();

    expect(getSession()).toMatchObject({
      userId: "me-1",
      accountType: "individual",
    });
    const paths = sent.map((r) => r.path);
    expect(paths.filter((p) => p.startsWith("/api/notifications"))).toEqual([]);
    expect(document.documentElement.dataset.a11yPending).toBeUndefined();
  });

  it("reads the settings once, as the /me account, after it has said it is /me's (ME-K1)", async () => {
    render(
      <AppProviders>
        <span />
      </AppProviders>,
    );
    await settle();

    let signedIn: Promise<MeWhoAmI> | undefined;
    await act(async () => {
      signedIn = storeMeSession(LOGIN);
    });
    expect(sent.filter((r) => r.path === "/api/v1/settings/me")).toEqual([]);

    await act(async () => {
      answerWhoAmI();
      await signedIn;
    });
    await settle();

    const reads = sent.filter((r) => r.path === "/api/v1/settings/me");
    expect(reads).toHaveLength(1);
    expect(reads[0].auth).toBe("Bearer tok-me");
  });

  it("asks who signed in as the new token", async () => {
    render(
      <AppProviders>
        <span />
      </AppProviders>,
    );
    await settle();

    let signedIn: Promise<MeWhoAmI> | undefined;
    await act(async () => {
      signedIn = storeMeSession(LOGIN);
    });
    await act(async () => {
      answerWhoAmI();
      await signedIn;
    });

    expect(sent.find((r) => r.path === "/api/v1/auth/me")?.auth).toBe(
      "Bearer tok-me",
    );
  });
});
