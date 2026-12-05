import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MeGate } from "./MeGate";
import { useMeAccount } from "./MeAccount";
import { clearSession, getSession, setSession } from "@/lib/auth/session";
import { meFetch } from "@/lib/mocks/me";

/*
 * THE SIGNED-IN GATE. Every /me page behind sign-in asks the server who this
 * is before it draws anything (`GET /auth/me`): the route guard read a cookie
 * this browser wrote, which says what the session was, not what the account
 * is. A learner who has not finished onboarding is sent to finish it; one
 * waiting on a guardian is not stopped, since the waiting screen's own words
 * are "You can take your onboarding and look around while you wait".
 */

const nav = vi.hoisted(() => ({ replace: vi.fn(), pathname: "/me/home" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
}));

const who = (over: Record<string, unknown> = {}) => ({
  userId: "learner-1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
  firstName: "Ada",
  lastName: "Okafor",
  consent: { required: false, state: "not_required" },
  ...over,
});
const readiness = (complete: boolean) => ({
  complete,
  modules: [],
  subjects: [],
  nextModule: complete ? null : "grid_span",
});

function signIn() {
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
}

beforeEach(() => {
  nav.pathname = "/me/home";
  signIn();
});

afterEach(() => {
  cleanup();
  clearSession();
  vi.unstubAllGlobals();
  nav.replace.mockClear();
  window.history.replaceState(null, "", "/");
});

describe("the /me signed-in gate", () => {
  it("draws nothing until the server has said who this is", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));

    render(<MeGate>inside</MeGate>);

    expect(screen.queryByText("inside")).toBeNull();
  });

  it("lets in a learner who has finished onboarding", async () => {
    const stub = meFetch({
      "GET /api/v1/auth/me": who(),
      "GET /api/v1/students/me/onboarding": readiness(true),
    });
    vi.stubGlobal("fetch", stub.fetch);

    render(<MeGate>inside</MeGate>);

    expect(await screen.findByText("inside")).toBeTruthy();
    expect(stub.misses).toEqual([]);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("sends a learner who has not finished onboarding to finish it, and back", async () => {
    nav.pathname = "/me/lessons";
    vi.stubGlobal(
      "fetch",
      meFetch({
        "GET /api/v1/auth/me": who(),
        "GET /api/v1/students/me/onboarding": readiness(false),
      }).fetch,
    );

    render(<MeGate>inside</MeGate>);

    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/me/onboarding?next=%2Fme%2Flessons"),
    );
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("does not stop a learner who is waiting on a guardian", async () => {
    vi.stubGlobal(
      "fetch",
      meFetch({
        "GET /api/v1/auth/me": who({ consent: { required: true, state: "outstanding" } }),
        "GET /api/v1/students/me/onboarding": readiness(true),
      }).fetch,
    );

    render(<MeGate>inside</MeGate>);

    expect(await screen.findByText("inside")).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it.each(["/me/onboarding", "/me/onboarding/motor", "/me/waiting"])(
    "asks nothing about onboarding on %s",
    async (path) => {
      nav.pathname = path;
      const stub = meFetch({ "GET /api/v1/auth/me": who() });
      vi.stubGlobal("fetch", stub.fetch);

      render(<MeGate>inside</MeGate>);

      expect(await screen.findByText("inside")).toBeTruthy();
      expect(stub.calls).toEqual(["GET /api/v1/auth/me"]);
    },
  );

  it("ends a school account's session rather than drawing /me for it", async () => {
    const stub = meFetch({
      "GET /api/v1/auth/me": who({ accountType: "school" }),
      "POST /api/v1/auth/logout": { __status: 204, body: null },
    });
    vi.stubGlobal("fetch", stub.fetch);

    render(<MeGate>inside</MeGate>);

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me/sign-in"));
    expect(getSession()).toBeNull();
    expect(stub.calls).toContain("POST /api/v1/auth/logout");
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("sends someone with no session to sign in, with the way back, asking the server nothing", async () => {
    clearSession();
    nav.pathname = "/me/lessons";
    window.history.replaceState(null, "", "/me/lessons?tab=all");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    render(<MeGate>inside</MeGate>);

    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/me/sign-in?next=%2Fme%2Flessons%3Ftab%3Dall"),
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("says so when it cannot reach the server, and asks again on Try again", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "down" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockImplementation(
        meFetch({
          "GET /api/v1/auth/me": who(),
          "GET /api/v1/students/me/onboarding": readiness(true),
        }).fetch,
      );
    vi.stubGlobal("fetch", fetch);

    render(<MeGate>inside</MeGate>);

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText("inside")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("inside")).toBeTruthy();
    expect(screen.queryByText("Something went wrong")).toBeNull();
  });

  it("gives the pages inside it the account the server named", async () => {
    vi.stubGlobal(
      "fetch",
      meFetch({
        "GET /api/v1/auth/me": who(),
        "GET /api/v1/students/me/onboarding": readiness(true),
      }).fetch,
    );
    function FirstName() {
      return <p>{useMeAccount().firstName}</p>;
    }

    render(
      <MeGate>
        <FirstName />
      </MeGate>,
    );

    expect(await screen.findByText("Ada")).toBeTruthy();
  });
});
