import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { AppProviders } from "@/context/providers";
import { clearSession, getSession } from "@/lib/auth/session";
import { storeMeSession, type MeWhoAmI } from "./account";

/**
 * NO REFUSED CALL ON A /ME SIGN-IN (Hub, 5 Dec).
 *
 * The root providers read a signed-in student's settings and notifications,
 * and both routes answer a /me account 403 `school_account_required`
 * (`account_scope.py`, e074d67). The providers leave a session alone once it
 * says it is /me's, so the door must never store one that does not say so
 * yet. It stored the token first and asked `GET /auth/me` after, and in
 * between the session was a school student's: one refused call from each
 * provider on every /me sign-in, and on a new device the page held unseen
 * until the refusal came back.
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
  it("sends neither the settings read nor the notifications read, and holds no screen", async () => {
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
    expect(paths.filter((p) => p.includes("/settings/me"))).toEqual([]);
    expect(paths.filter((p) => p.startsWith("/api/notifications"))).toEqual([]);
    expect(document.documentElement.dataset.a11yPending).toBeUndefined();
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
