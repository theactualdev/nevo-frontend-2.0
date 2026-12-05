import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { resetServerClock } from "@/lib/api/serverClock";
import { clearSession, setSession } from "@/lib/auth/session";
import { fixturesFor, meFetch, type Fixtures, type MeScenario } from "@/lib/mocks/me";
import {
  ME_WAITING_COPY,
  ME_WAITING_PAUSE_LINE,
  ME_WAITING_RESENT_LINE,
  MeWaiting,
} from "./MeWaiting";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push, back: vi.fn() }),
  usePathname: () => "/me/waiting",
}));

const CONSENT = "GET /api/v1/me/consent";
const RESEND = "POST /api/v1/me/guardian-invite/resend";
const GUARDIAN = "guardian.under-18-guardian-waiting@seed.nevo.example";
const WAITING_BODY =
  `We have sent ${GUARDIAN} a page to read and agree to. ` +
  "You can take your onboarding and look around while you wait. " +
  "Uploading your own material is the one thing that needs their consent first.";

function serve(scenario: MeScenario, over: Fixtures = {}) {
  const stub = meFetch({ ...fixturesFor(scenario), ...over });
  vi.stubGlobal("fetch", vi.fn(stub.fetch));
  return stub;
}
const sends = (calls: string[]) => calls.filter((c) => c === RESEND).length;
const resendButton = () => screen.getByRole("button", { name: "Send it again" });

beforeEach(() => {
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
});
afterEach(() => {
  cleanup();
  clearSession();
  resetServerClock();
  vi.unstubAllGlobals();
  nav.replace.mockReset();
  nav.push.mockReset();
});

describe("/me's guardian wait (frames 52 and 53)", () => {
  it("names the guardian who was sent the page, in 52's words, with Carry on and Send it again", async () => {
    const stub = serve("under-18-guardian-waiting");
    render(<MeWaiting />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Waiting for your guardian" }),
    ).toBeInTheDocument();
    expect(screen.getByText(WAITING_BODY)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Carry on" })).toHaveAttribute("href", "/me/home");
    expect(resendButton()).toBeEnabled();
    expect(stub.misses).toEqual([]);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("draws no Use a different email while its input is undrawn (ME-D4), so 53's body, which offers it, waits too", async () => {
    serve("under-18-guardian-past-fourteen-days");
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    expect(screen.queryByRole("button", { name: /different email/i })).toBeNull();
    expect(screen.queryByText(ME_WAITING_COPY.fourteen)).toBeNull();
    expect(
      screen.getByText(new RegExp(`^We have sent guardian\\.under-18-guardian-past-fourteen-days@`)),
    ).toBeInTheDocument();
  });

  it("takes its buttons from actions and the gated thing from blocked, never from state", async () => {
    serve("under-18-guardian-waiting", {
      [CONSENT]: {
        required: true,
        state: "outstanding",
        guardianContact: GUARDIAN,
        blocked: ["upload", "something_new"],
        actions: ["change_contact"],
      },
    });
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    expect(screen.queryByRole("button", { name: "Send it again" })).toBeNull();
    expect(screen.queryByText(/the one thing/)).toBeNull();
    expect(screen.getByText(/^We have sent .* look around while you wait\.$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Carry on" })).toBeInTheDocument();
  });

  it("draws nothing while nobody is named (ME-D4) - no card that names a guardian who was never asked", async () => {
    const stub = serve("under-18-no-guardian-named");
    const { container } = render(<MeWaiting />);
    await waitFor(() => expect(stub.calls).toContain(CONSENT));
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("resolves in place once nothing is held back - on to Home, saying nothing", async () => {
    const stub = serve("under-18-guardian-consented");
    const { container } = render(<MeWaiting />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me/home"));
    expect(container).toBeEmptyDOMElement();
    expect(stub.misses).toEqual([]);
  });

  it("reads again when the learner comes back to the tab, and goes on if the guardian agreed meanwhile", async () => {
    let state: MeScenario = "under-18-guardian-waiting";
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        meFetch(fixturesFor(state)).fetch(input, init),
      ),
    );
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    state = "under-18-guardian-consented";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me/home"));
  });

  it("sends again once per press, showing the send while it is out, with no line of its own yet (ME-C10)", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const stub = meFetch(fixturesFor("under-18-guardian-waiting"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") await held;
        return stub.fetch(input, init);
      }),
    );
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    fireEvent.click(resendButton());
    fireEvent.click(resendButton());
    expect(resendButton()).toHaveAttribute("aria-busy", "true");
    expect(resendButton()).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(resendButton()).toBeEnabled());
    expect(sends(stub.calls)).toBe(1);
    expect(ME_WAITING_RESENT_LINE).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rests Send it again through the server's pause, with no line of its own yet (ME-C10)", async () => {
    const retryAt = new Date(Date.now() + 2 * 60_000).toISOString();
    const stub = serve("under-18-guardian-waiting", {
      [RESEND]: { __status: 429, body: { detail: { code: "too_many_attempts", retryAt } } },
    });
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    fireEvent.click(resendButton());
    // The send has settled - the button is no longer busy with it - and rests.
    await waitFor(() => expect(resendButton()).not.toHaveAttribute("aria-busy"));
    expect(resendButton()).toBeDisabled();
    fireEvent.click(resendButton());
    await act(async () => {});
    expect(sends(stub.calls)).toBe(1);
    expect(ME_WAITING_PAUSE_LINE).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reads consent again when a send finds it moved (409), and goes on if it was granted", async () => {
    let granted = false;
    const waitingStub = meFetch(fixturesFor("under-18-guardian-waiting"));
    const grantedStub = meFetch(fixturesFor("under-18-guardian-consented"));
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") granted = true;
        return (granted ? grantedStub : waitingStub).fetch(input, init);
      }),
    );
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    fireEvent.click(resendButton());
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/me/home"));
    expect(grantedStub.calls).toEqual([RESEND, CONSENT]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("owns a send that failed any other way in the doors' own line", async () => {
    serve("under-18-guardian-waiting", {
      [RESEND]: { __status: 500, body: { detail: { code: "internal_error" } } },
    });
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    fireEvent.click(resendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    expect(resendButton()).toBeEnabled();
  });

  it("says so when it cannot read consent at all, and draws the wait on Try again", async () => {
    let up = false;
    const good = meFetch(fixturesFor("under-18-guardian-waiting"));
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        up ? good.fetch(input, init) : Promise.reject(new TypeError("Failed to fetch")),
      ),
    );
    render(<MeWaiting />);
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "Waiting for your guardian" }),
    ).toBeInTheDocument();
  });
});
