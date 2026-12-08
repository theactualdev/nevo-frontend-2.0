import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { resetServerClock } from "@/lib/api/serverClock";
import { clearSession, setSession } from "@/lib/auth/session";
import { fixturesFor, meFetch, type Fixtures, type MeScenario } from "@/lib/mocks/me";
import { ME_WAITING_COPY, ME_WAITING_NAME_BUTTON, MeWaiting } from "./MeWaiting";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push, back: vi.fn() }),
  usePathname: () => "/me/waiting",
}));

const CONSENT = "GET /api/v1/me/consent";
const RESEND = "POST /api/v1/me/guardian-invite/resend";
const INVITE = "POST /api/v1/me/guardian-invite";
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
const sends = (calls: string[], label = RESEND) => calls.filter((c) => c === label).length;
const resendButton = () => screen.getByRole("button", { name: "Send it again" });
const differentButton = () => screen.getByRole("button", { name: "Use a different email" });
const sendDifferent = () => screen.getByRole("button", { name: "Send it to a different address" });
const field = () => screen.getByLabelText("Your parent or guardian's email");
/** The bodies the screen POSTed to name a guardian. */
const named = (fetch: { mock: { calls: Parameters<typeof globalThis.fetch>[] } }) =>
  fetch.mock.calls
    .filter(
      ([url, init]) => String(url).endsWith("/api/v1/me/guardian-invite") && init?.method === "POST",
    )
    .map(([, init]) => JSON.parse(String(init?.body)));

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

  it("past fourteen days: 53's body, which offers a different email, with the control that does it", async () => {
    serve("under-18-guardian-past-fourteen-days");
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    expect(screen.getByText(ME_WAITING_COPY.fourteen)).toBeInTheDocument();
    expect(screen.queryByText(/^We have sent /)).toBeNull();
    expect(differentButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps 52's body while not dormant, with Use a different email beside Send it again", async () => {
    serve("under-18-guardian-waiting");
    render(<MeWaiting />);
    await screen.findByRole("heading", { name: "Waiting for your guardian" });
    expect(screen.getByText(WAITING_BODY)).toBeInTheDocument();
    expect(differentButton()).toBeInTheDocument();
    // The field opens only on asking.
    expect(screen.queryByLabelText("Your parent or guardian's email")).toBeNull();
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

  it("draws nothing while nobody is named and its button has no word (held, 8 Dec) - never Lydia's line without a way to act on it", async () => {
    expect(ME_WAITING_NAME_BUTTON).toBeNull();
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

  it("sends again once per press, showing the send while it is out, then Lydia's Sent again.", async () => {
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
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(resendButton()).toBeEnabled());
    expect(sends(stub.calls)).toBe(1);
    expect(screen.getByRole("status")).toHaveTextContent(/^Sent again\.$/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rests Send it again through the server's pause, saying when it ends in Lydia's words", async () => {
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
    expect(screen.getByRole("status")).toHaveTextContent(/^You can send again in 2 minutes\.$/);
    expect(screen.queryByText("Sent again.")).toBeNull();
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

  describe("a different email", () => {
    const OTHER = "auntie.ngozi@example.com";
    const renamed = {
      required: true,
      state: "outstanding",
      guardianContact: OTHER,
      blocked: ["upload"],
      actions: ["resend_invite", "change_contact"],
    };

    it("opens frame 50's guardian field with Lydia's button, and names the new address once the server has it", async () => {
      const stub = serve("under-18-guardian-past-fourteen-days", { [INVITE]: renamed });
      const fetch = vi.mocked(globalThis.fetch);
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      expect(differentButton()).toHaveAttribute("aria-expanded", "true");
      expect(field()).toHaveFocus();
      fireEvent.change(field(), { target: { value: `  ${OTHER} ` } });
      fireEvent.click(sendDifferent());
      expect(
        await screen.findByText(new RegExp(`^We have sent ${OTHER.replace(/\./g, "\\.")} a page`)),
      ).toBeInTheDocument();
      expect(named(fetch)).toEqual([{ contact: OTHER }]);
      expect(sends(stub.calls, INVITE)).toBe(1);
      // The form closes; nothing else is said.
      expect(screen.queryByLabelText("Your parent or guardian's email")).toBeNull();
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("sends nothing blank, marking the field without a word", async () => {
      const stub = serve("under-18-guardian-waiting");
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.click(sendDifferent());
      expect(field()).toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(sends(stub.calls, INVITE)).toBe(0);
    });

    it("says Enter an email address. for something that is not one, and sends nothing", async () => {
      const stub = serve("under-18-guardian-waiting");
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.change(field(), { target: { value: "auntie at home" } });
      fireEvent.click(sendDifferent());
      expect(await screen.findByRole("alert")).toHaveTextContent(/^Enter an email address\.$/);
      expect(field()).toHaveAttribute("aria-invalid", "true");
      expect(sends(stub.calls, INVITE)).toBe(0);
      // Typing again takes the line away.
      fireEvent.change(field(), { target: { value: "auntie@" } });
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("the learner's own address: the server's refusal in Lydia's line, under the field", async () => {
      serve("under-18-guardian-waiting", {
        [INVITE]: { __status: 422, body: { detail: { code: "guardian_contact_is_learner" } } },
      });
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.change(field(), { target: { value: "me@example.com" } });
      fireEvent.click(sendDifferent());
      expect(await screen.findByRole("alert")).toHaveTextContent(
        /^Use a parent or guardian's address, not your own\.$/,
      );
      expect(field()).toHaveValue("me@example.com");
      expect(screen.getByText(WAITING_BODY)).toBeInTheDocument();
    });

    it("the server's own check of the address (422, no code): Enter an email address.", async () => {
      serve("under-18-guardian-waiting", {
        [INVITE]: { __status: 422, body: { detail: [{ type: "value_error", loc: ["body", "contact"] }] } },
      });
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.change(field(), { target: { value: "a@b.c" } });
      fireEvent.click(sendDifferent());
      expect(await screen.findByRole("alert")).toHaveTextContent(/^Enter an email address\.$/);
    });

    it("rests every send through the server's pause, the change's included, and says when it ends", async () => {
      const retryAt = new Date(Date.now() + 5 * 60_000).toISOString();
      const stub = serve("under-18-guardian-waiting", {
        [INVITE]: { __status: 429, body: { detail: { code: "too_many_attempts", retryAt } } },
      });
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.change(field(), { target: { value: "auntie@example.com" } });
      fireEvent.click(sendDifferent());
      expect(await screen.findByRole("status")).toHaveTextContent(/^You can send again in 5 minutes\.$/);
      expect(sendDifferent()).toBeDisabled();
      expect(resendButton()).toBeDisabled();
      fireEvent.click(resendButton());
      await act(async () => {});
      expect(sends(stub.calls, INVITE)).toBe(1);
      expect(sends(stub.calls)).toBe(0);
    });

    it("closes again on Use a different email, taking any line with it", async () => {
      serve("under-18-guardian-waiting");
      render(<MeWaiting />);
      await screen.findByRole("heading", { name: "Waiting for your guardian" });
      fireEvent.click(differentButton());
      fireEvent.change(field(), { target: { value: "nope" } });
      fireEvent.click(sendDifferent());
      await screen.findByRole("alert");
      fireEvent.click(differentButton());
      expect(differentButton()).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByLabelText("Your parent or guardian's email")).toBeNull();
    });
  });
});
