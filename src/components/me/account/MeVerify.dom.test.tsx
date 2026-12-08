import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { ApiError } from "@/lib/api/client";
import { resetServerClock } from "@/lib/api/serverClock";
import { clearSession, getSession } from "@/lib/auth/session";
import type { MeDoorLines } from "./doorLines";
import { heldSignUp, holdSignUp } from "./heldSignUp";
import { MeVerify } from "./MeVerify";

const { api, router } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() },
  router: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api,
}));

/** The lines waiting on Lydia: the real, empty ones unless a test words them. */
const door = vi.hoisted(() => ({ worded: null as MeDoorLines | null }));
vi.mock("./doorLines", async (importOriginal) => {
  const real = await importOriginal<typeof import("./doorLines")>();
  return {
    ...real,
    get ME_DOOR_LINES() {
      return door.worded ?? real.ME_DOOR_LINES;
    },
  };
});

/** Stand-ins for her lines, so a test can see where each one goes. */
const WORDED: MeDoorLines = {
  dateOfBirthEmpty: null,
  dateOfBirthNotPast: null,
  dateOfBirthOver120: null,
  codePaused: (left) => `PAUSED FOR ${left}`,
  codeResent: "RESENT",
  confirmFirst: "CONFIRM FIRST",
};
const SENT_LINE = "We sent a code to ada@example.com. It works for the next 30 minutes.";

const LOGIN = {
  accessToken: "tok",
  tokenType: "bearer",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  userId: "u1",
  role: "student",
  replacedSession: false,
};
const ADULT = {
  userId: "u1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
  consent: { required: false, state: "not_required" },
};
const UNDER = {
  ...ADULT,
  consent: { required: true, state: "outstanding" },
};

type Handler = (body?: unknown) => unknown;
function serve(post: Record<string, Handler>, who: Handler = () => ADULT) {
  api.post.mockImplementation(async (path: string, body?: unknown) => {
    const h = post[path];
    if (!h) throw new Error("unexpected POST " + path);
    return h(body);
  });
  api.get.mockImplementation(async (path: string) => {
    if (path !== "/api/v1/auth/me") throw new Error("unexpected GET " + path);
    return who();
  });
}

const codeBox = () => screen.getByRole("textbox");
const type = (value: string) => fireEvent.change(codeBox(), { target: { value } });
const press = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));
const posted = (path: string) =>
  api.post.mock.calls.filter(([p]) => p === path).map(([, body]) => body);

beforeEach(() => {
  router.replace.mockReset();
  router.push.mockReset();
  api.get.mockReset();
  api.post.mockReset();
  window.sessionStorage.clear();
  clearSession();
});
afterEach(() => {
  vi.useRealTimers();
  resetServerClock();
  window.sessionStorage.clear();
  clearSession();
  door.worded = null;
});

describe("/me's Email verification (frame 51)", () => {
  it("with no address held, sends them to sign in - there is nobody to send a code to", () => {
    render(<MeVerify />);
    expect(router.replace).toHaveBeenCalledWith("/me/sign-in");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("says where the code went and how long it lasts, in the frame's words", () => {
    holdSignUp({ email: "ada@example.com" });
    render(<MeVerify />);
    expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeInTheDocument();
    expect(
      screen.getByText("We sent a code to ada@example.com. It works for the next 30 minutes."),
    ).toBeInTheDocument();
    // The code box is named by that line, and asks for the numeric keypad.
    expect(codeBox()).toHaveAccessibleName(
      "We sent a code to ada@example.com. It works for the next 30 minutes.",
    );
    expect(codeBox()).toHaveAttribute("inputmode", "numeric");
    expect(codeBox()).toHaveAttribute("autocomplete", "one-time-code");
    expect(screen.getByRole("button", { name: "Send a new code" })).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("takes digits only, six at most", () => {
    holdSignUp({ email: "ada@example.com" });
    render(<MeVerify />);
    type("4K9T2M");
    expect(codeBox()).toHaveValue("492");
    type("12345678");
    expect(codeBox()).toHaveValue("123456");
  });

  it("sends nothing until all six are in", () => {
    holdSignUp({ email: "ada@example.com" });
    serve({});
    render(<MeVerify />);
    type("12345");
    press();
    expect(api.post).not.toHaveBeenCalled();
    expect(codeBox()).toHaveFocus();
  });

  it("an adult: stores the session as a /me account, names nobody, and goes on to the warm-up", async () => {
    holdSignUp({ email: "ada@example.com" });
    serve({ "/api/v1/auth/verify-email": () => LOGIN });
    render(<MeVerify />);
    type("123456");
    press();
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/onboarding"));
    expect(posted("/api/v1/auth/verify-email")).toEqual([{ email: "ada@example.com", code: "123456" }]);
    expect(getSession()).toMatchObject({ token: "tok", userId: "u1", accountType: "individual" });
    expect(posted("/api/v1/me/guardian-invite")).toEqual([]);
    expect(heldSignUp()).toBeNull();
  });

  it("an under-18: names the guardian sign-up held, once the session exists, then goes to the wait", async () => {
    holdSignUp({ email: "ada@example.com", guardianContact: "parent@example.com" });
    let sessionAtInvite: unknown = null;
    serve(
      {
        "/api/v1/auth/verify-email": () => LOGIN,
        "/api/v1/me/guardian-invite": () => {
          sessionAtInvite = getSession();
          return {};
        },
      },
      () => UNDER,
    );
    render(<MeVerify />);
    type("123456");
    press();
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/waiting"));
    expect(posted("/api/v1/me/guardian-invite")).toEqual([{ contact: "parent@example.com" }]);
    expect(sessionAtInvite).toMatchObject({ accountType: "individual" });
    expect(heldSignUp()).toBeNull();
  });

  it("still goes to the wait when naming the guardian is refused - the wait reads where consent stands", async () => {
    holdSignUp({ email: "ada@example.com", guardianContact: "ada@example.com" });
    serve(
      {
        "/api/v1/auth/verify-email": () => LOGIN,
        "/api/v1/me/guardian-invite": () => {
          throw new ApiError(422, "x", { detail: { code: "guardian_contact_is_learner" } });
        },
      },
      () => UNDER,
    );
    render(<MeVerify />);
    type("123456");
    press();
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/waiting"));
  });

  it("shows the frame's working state while the code is checked", () => {
    holdSignUp({ email: "ada@example.com" });
    api.post.mockReturnValue(new Promise(() => {}));
    render(<MeVerify />);
    type("123456");
    press();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your code");
  });

  it("a refused code: one line for wrong and run out alike, keeping what was typed until they change it", async () => {
    holdSignUp({ email: "ada@example.com" });
    serve({
      "/api/v1/auth/verify-email": () => {
        throw new ApiError(400, "x", { detail: { code: "verification_code_invalid" } });
      },
    });
    render(<MeVerify />);
    type("123456");
    press();
    expect(
      await screen.findByText("That code did not match. Check it and try again, or send a new one."),
    ).toBeInTheDocument();
    expect(codeBox()).toHaveValue("123456");
    expect(codeBox()).toHaveAttribute("aria-invalid", "true");
    type("12345");
    expect(screen.queryByText(/That code did not match/)).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("HELD on ME-C2: paused by the server, it sends nothing until retryAt - and says nothing, as no line is written", async () => {
    holdSignUp({ email: "ada@example.com" });
    const retryAt = new Date(Date.now() + 10 * 60_000).toISOString();
    serve({
      "/api/v1/auth/verify-email": () => {
        throw new ApiError(429, "x", { detail: { code: "too_many_attempts", retryAt } });
      },
    });
    render(<MeVerify />);
    type("123456");
    press();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled());
    expect(codeBox()).toBeDisabled();
    expect(screen.queryByText(/That code did not match/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.submit(codeBox().closest("form")!);
    expect(posted("/api/v1/auth/verify-email")).toHaveLength(1);
  });

  it("sends a new code to the same address, and clears the old one", async () => {
    holdSignUp({ email: "ada@example.com" });
    serve({ "/api/v1/auth/verify-email/resend": () => ({ status: "accepted" }) });
    render(<MeVerify />);
    type("123");
    fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));
    await vi.waitFor(() => expect(codeBox()).toHaveValue(""));
    expect(posted("/api/v1/auth/verify-email/resend")).toEqual([{ email: "ada@example.com" }]);
  });

  it("when the code went through but the account question failed, Continue finishes - it never spends the code twice", async () => {
    holdSignUp({ email: "ada@example.com" });
    let asks = 0;
    serve({ "/api/v1/auth/verify-email": () => LOGIN }, () => {
      asks += 1;
      if (asks === 1) throw new ApiError(0, "x");
      return ADULT;
    });
    render(<MeVerify />);
    type("123456");
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    await act(async () => press());
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/onboarding"));
    expect(posted("/api/v1/auth/verify-email")).toHaveLength(1);
    expect(getSession()).toMatchObject({ accountType: "individual" });
  });
});

describe("the code screen's three lines, waiting on Lydia (items 6 and 7)", () => {
  const sendAgain = () => fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));

  it("the pause, once she words it: her line, with the time left by the server's retryAt", async () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com" });
    const retryAt = new Date(Date.now() + 10 * 60_000).toISOString();
    serve({
      "/api/v1/auth/verify-email": () => {
        throw new ApiError(429, "x", { detail: { code: "too_many_attempts", retryAt } });
      },
    });
    render(<MeVerify />);
    type("123456");
    press();
    expect(await screen.findByText("PAUSED FOR 10 minutes")).toBeInTheDocument();
    expect(codeBox()).toBeDisabled();
  });

  it("after Send a new code, until she words it: nothing said, and no countdown - the button is back as it was", async () => {
    holdSignUp({ email: "ada@example.com" });
    serve({ "/api/v1/auth/verify-email/resend": () => ({ status: "accepted" }) });
    render(<MeVerify />);
    sendAgain();
    await vi.waitFor(() => expect(posted("/api/v1/auth/verify-email/resend")).toHaveLength(1));
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Send a new code" })).toBeEnabled(),
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("after Send a new code, once she words it: her line, only after the press, and the button still the same", async () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com" });
    serve({ "/api/v1/auth/verify-email/resend": () => ({ status: "accepted" }) });
    render(<MeVerify />);
    expect(screen.queryByText("RESENT")).toBeNull();
    sendAgain();
    expect(await screen.findByRole("status")).toHaveTextContent("RESENT");
    expect(screen.getByRole("button", { name: "Send a new code" })).toBeEnabled();
  });

  it("a press that could not send: the doors' own line, and never hers", async () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com" });
    serve({
      "/api/v1/auth/verify-email/resend": () => {
        throw new ApiError(0, "x");
      },
    });
    render(<MeVerify />);
    sendAgain();
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    expect(screen.queryByText("RESENT")).toBeNull();
  });

  it("her line goes once they press Continue again", async () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com" });
    serve({
      "/api/v1/auth/verify-email/resend": () => ({ status: "accepted" }),
      "/api/v1/auth/verify-email": () => {
        throw new ApiError(400, "x", { detail: { code: "verification_code_invalid" } });
      },
    });
    render(<MeVerify />);
    sendAgain();
    await screen.findByText("RESENT");
    type("123456");
    press();
    await screen.findByText(/That code did not match/);
    expect(screen.queryByText("RESENT")).toBeNull();
  });

  it("sent here by sign-in, once she words it: her line comes first, before where the code went", () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com", fromSignIn: true });
    render(<MeVerify />);
    const first = screen.getByText("CONFIRM FIRST");
    expect(
      first.compareDocumentPosition(screen.getByText(SENT_LINE)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeInTheDocument();
  });

  it("sent here by sign-in, until she words it: the frame as drawn, and nothing in the line's place", () => {
    holdSignUp({ email: "ada@example.com", fromSignIn: true });
    render(<MeVerify />);
    const sent = screen.getByText(SENT_LINE);
    expect(screen.getByRole("heading", { level: 1 }).nextElementSibling).toBe(sent);
  });

  it("from sign-up, her sign-in line is never drawn", () => {
    door.worded = WORDED;
    holdSignUp({ email: "ada@example.com" });
    render(<MeVerify />);
    expect(screen.queryByText("CONFIRM FIRST")).toBeNull();
    expect(screen.getByText(SENT_LINE)).toBeInTheDocument();
  });
});
