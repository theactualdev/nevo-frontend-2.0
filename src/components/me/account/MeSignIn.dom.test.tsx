import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SIGN_IN_OURS_COPY } from "@/components/student/Auth/signInMoments";
import { ApiError } from "@/lib/api/client";
import { resetServerClock } from "@/lib/api/serverClock";
import { clearSession, getSession } from "@/lib/auth/session";
import { heldSignUp } from "./heldSignUp";
import { ME_SIGN_IN_COPY, MeSignIn } from "./MeSignIn";
import { rememberedEmail, rememberEmail } from "./rememberedEmail";

const { api, router } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() },
  router: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
/** Sign-up's switch as built, unless a test shuts it. */
const door = vi.hoisted(() => ({ shut: false }));
vi.mock("@/lib/api/me/doors", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api/me/doors")>();
  return {
    ...real,
    get ME_SIGN_UP_OPEN() {
      return door.shut ? false : real.ME_SIGN_UP_OPEN;
    },
  };
});
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api,
}));

const LOGIN = {
  accessToken: "tok",
  tokenType: "bearer",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  userId: "u1",
  role: "student",
  replacedSession: false,
};
const ME_LEARNER = { userId: "u1", accountType: "individual", role: "student", emailVerified: true };

type Handler = (body?: unknown) => unknown;
function serve(post: Record<string, Handler>, who: Handler = () => ME_LEARNER) {
  api.post.mockImplementation(async (path: string, body?: unknown) => {
    const h = post[path] ?? (path === "/api/v1/auth/logout" ? () => undefined : null);
    if (!h) throw new Error("unexpected POST " + path);
    return h(body);
  });
  api.get.mockImplementation(async (path: string) => {
    if (path !== "/api/v1/auth/me") throw new Error("unexpected GET " + path);
    return who();
  });
}
const refuse = (status: number, code: string, extra: object = {}) => () => {
  throw new ApiError(status, "x", { detail: { code, ...extra } });
};

const posted = (path: string) =>
  api.post.mock.calls.filter(([p]) => p === path).map(([, body]) => body);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fill = () => {
  type("Email", "ada@example.com");
  type("Password", "a long passphrase");
};
const press = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));

beforeEach(() => {
  router.replace.mockReset();
  router.push.mockReset();
  api.get.mockReset();
  api.post.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearSession();
});
afterEach(() => {
  door.shut = false;
  resetServerClock();
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearSession();
});

describe("/me's Sign-in (frame 00)", () => {
  it("draws the frame's form in its words, greets nobody, and offers forgot-password, then sign-up (open, Lydia 8 Dec; M35)", () => {
    render(<MeSignIn />);
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Remember my email" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Forget this email" })).toBeNull();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/me/forgot-password");
    expect(screen.getByRole("link", { name: "Don't have an account? Sign up" })).toHaveAttribute(
      "href",
      "/me/signup",
    );
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/me/forgot-password",
      "/me/signup",
    ]);
    expect(screen.queryByText(/welcome/i)).toBeNull();
  });

  it("with sign-up shut, draws no way to it and nothing in its place", () => {
    door.shut = true;
    render(<MeSignIn />);
    expect(screen.queryByText(ME_SIGN_IN_COPY.noAccount, { exact: false })).toBeNull();
    expect(screen.queryByText(ME_SIGN_IN_COPY.signUp)).toBeNull();
    expect(document.querySelector('a[href="/me/signup"]')).toBeNull();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/me/forgot-password"]);
  });

  it("shows a remembered address, ticked, with the way to forget it - which empties the field and the device", () => {
    rememberEmail("ada@example.com");
    render(<MeSignIn />);
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.getByRole("checkbox", { name: "Remember my email" })).toBeChecked();
    // Inside the field on a wide screen, beneath it on a phone: one each.
    const forget = screen.getAllByRole("button", { name: "Forget this email" });
    expect(forget).toHaveLength(2);
    fireEvent.click(forget[0]);
    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Remember my email" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Forget this email" })).toBeNull();
    expect(rememberedEmail()).toBeNull();
  });

  it("sends nothing with a field blank, and marks it without a word", () => {
    serve({});
    render(<MeSignIn />);
    type("Email", "ada@example.com");
    press();
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a /me learner: stores the session as a /me account and goes Home, remembering the address only if ticked", async () => {
    rememberEmail("old@example.com");
    serve({ "/api/v1/auth/login/password": () => LOGIN });
    render(<MeSignIn />);
    fill();
    fireEvent.click(screen.getByRole("checkbox", { name: "Remember my email" }));
    press();
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/home"));
    expect(posted("/api/v1/auth/login/password")).toEqual([
      { email: "ada@example.com", password: "a long passphrase" },
    ]);
    expect(getSession()).toMatchObject({ token: "tok", accountType: "individual" });
    // Unticked: nothing is kept on the device.
    expect(rememberedEmail()).toBeNull();
  });

  it("remembers the address when ticked, and goes where next asked", async () => {
    serve({ "/api/v1/auth/login/password": () => LOGIN });
    render(<MeSignIn next="/me/tiers" />);
    fill();
    fireEvent.click(screen.getByRole("checkbox", { name: "Remember my email" }));
    press();
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/me/tiers"));
    expect(rememberedEmail()).toBe("ada@example.com");
  });

  it("shows the frame's working line while signing in", () => {
    api.post.mockReturnValue(new Promise(() => {}));
    render(<MeSignIn />);
    fill();
    press();
    expect(screen.getByRole("status")).toHaveTextContent("Taking you to your lessons…");
  });

  it("the working ring is frame 00's as it renders: 40 inside its 3px border, 46 across (Hub 8 Dec)", () => {
    api.post.mockReturnValue(new Promise(() => {}));
    render(<MeSignIn />);
    fill();
    press();
    const ring = screen.getByRole("status").querySelector("span");
    expect(ring).toHaveClass("box-content", "size-10", "border-[3px]");
  });

  it("sits on the lockup the splash leaves behind, Sign in's own 30 below it - the form and the working line both", () => {
    api.post.mockReturnValue(new Promise(() => {}));
    render(<MeSignIn />);
    const onTheLockup = () => {
      expect(screen.getByAltText("Nevo")).toBeInTheDocument();
      expect(screen.getByRole("main")).toHaveClass("pt-[30px]", "md:pt-11", "xl:pt-[34px]", "2xl:pt-10");
    };
    onTheLockup();
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Continue" }));
    fill();
    press();
    onTheLockup();
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("status"));
  });

  it("wrong details: one line that never says which, and nothing stored", async () => {
    serve({ "/api/v1/auth/login/password": refuse(401, "authentication_failed") });
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email and password do not match. Check both and try again.",
    );
    expect(getSession()).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
  });

  it("paused by the server: the frame's pause, minutes by its clock, fields kept, Continue pressable but sending nothing", async () => {
    const retryAt = new Date(Date.now() + 12 * 60_000 - 5_000).toISOString();
    serve({ "/api/v1/auth/login/password": refuse(429, "too_many_attempts", { retryAt }) });
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("heading", { level: 1, name: "Let's pause here" })).toBeInTheDocument();
    expect(screen.getByText("You can try your password again in 12 minutes.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.queryByRole("checkbox")).toBeNull();
    const cont = screen.getByRole("button", { name: "Continue" });
    expect(cont).toBeEnabled();
    press();
    expect(posted("/api/v1/auth/login/password")).toHaveLength(1);
  });

  it("frame 00's measures (design check, 8 Dec): both headings on the font's own line, and the pause note centred as the column centres it", async () => {
    const retryAt = new Date(Date.now() + 12 * 60_000 - 5_000).toISOString();
    serve({ "/api/v1/auth/login/password": refuse(429, "too_many_attempts", { retryAt }) });
    render(<MeSignIn />);
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toHaveClass("leading-[normal]");
    fill();
    press();
    expect(await screen.findByRole("heading", { level: 1, name: "Let's pause here" })).toHaveClass("leading-[normal]");
    const note = screen.getByText("You can try your password again in 12 minutes.");
    expect(note).toHaveClass("text-center");
    expect(note).not.toHaveClass("text-left");
  });

  it("a remembered address on a phone: the field keeps the frame's 18 at its end, since the way to forget it sits beneath (design check, 8 Dec)", () => {
    rememberEmail("ada@example.com");
    render(<MeSignIn />);
    const field = screen.getByLabelText("Email").closest("label")?.parentElement;
    expect(field).toHaveClass("pr-[18px]", "md:pr-2.5");
    expect(field).not.toHaveClass("pr-2.5");
  });

  it("an address never proven: a fresh code goes to it, and the code screen takes over", async () => {
    serve({
      "/api/v1/auth/login/password": refuse(403, "email_unverified"),
      "/api/v1/auth/verify-email/resend": () => ({ status: "accepted" }),
    });
    render(<MeSignIn />);
    fill();
    press();
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/me/verify"));
    expect(posted("/api/v1/auth/verify-email/resend")).toEqual([{ email: "ada@example.com" }]);
    // Marked as sign-in's, so the code screen can say why they are there (ME-C3).
    expect(heldSignUp()).toEqual({ email: "ada@example.com", fromSignIn: true });
  });

  it("an address never proven, when the fresh code cannot go: says so in the doors' own line and stays", async () => {
    serve({
      "/api/v1/auth/login/password": refuse(403, "email_unverified"),
      "/api/v1/auth/verify-email/resend": () => {
        throw new ApiError(0, "x");
      },
    });
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("a school learner: signed out again and pointed at the school's door (D128)", async () => {
    serve(
      { "/api/v1/auth/login/password": () => LOGIN },
      () => ({ ...ME_LEARNER, accountType: "school" }),
    );
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("heading", { name: "Looking for your school?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the school sign-in" })).toHaveAttribute("href", "/auth/login");
    expect(posted("/api/v1/auth/logout")).toHaveLength(1);
    expect(getSession()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("any other account: signed out again and told nothing about it (D128)", async () => {
    serve(
      { "/api/v1/auth/login/password": () => ({ ...LOGIN, role: "teacher" }) },
      () => ({ ...ME_LEARNER, accountType: "school", role: "teacher" }),
    );
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("heading", { name: "We couldn't sign you in" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(getSession()).toBeNull();
  });

  it("a paused account: the pause screen in /me's words, and Back to sign in returns to the form", async () => {
    serve({ "/api/v1/auth/login/password": refuse(401, "account_paused") });
    render(<MeSignIn />);
    fill();
    press();

    const heading = await screen.findByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Your Nevo account is on pause.");
    // Its "get in touch" line is held (Lydia's item 31): nothing is drawn for it.
    expect(document.body.textContent).not.toMatch(/get in touch/i);
    expect(document.body.textContent).not.toMatch(/teacher|school/i);
    expect(getSession()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));

    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  });

  it("a closed account: 28d's heading, first line and a new account, and no way back in", async () => {
    serve({ "/api/v1/auth/login/password": refuse(401, "account_closed") });
    render(<MeSignIn />);
    fill();
    press();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Your account is closed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This account is closed, so there's nothing more to do here."),
    ).toBeInTheDocument();
    // Its question is held (Lydia's item 31): nothing is drawn for it. Its
    // way out came on with sign-up (Lydia, 8 Dec; M35).
    expect(document.body.textContent).not.toMatch(/get in touch|look into it/i);
    expect(screen.getByRole("link", { name: "Create a new account" })).toHaveAttribute(
      "href",
      "/me/signup",
    );
    expect(document.body.textContent).not.toMatch(/teacher|school|someone else/i);
    expect(screen.queryByRole("button", { name: /sign in|continue/i })).toBeNull();
    expect(getSession()).toBeNull();
  });

  it("in, but the account question failed: signed out again, nothing half-stored, the doors' own line", async () => {
    serve({ "/api/v1/auth/login/password": () => LOGIN }, () => {
      throw new ApiError(0, "x");
    });
    render(<MeSignIn />);
    fill();
    press();
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_OURS_COPY);
    expect(getSession()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
