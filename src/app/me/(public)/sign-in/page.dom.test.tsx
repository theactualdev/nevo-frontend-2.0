import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MeSignInPage, { generateMetadata } from "./page";

/**
 * /me's door when a session ends (plan, wave 2, item 9). A /me page's 401 is
 * sent here by `meSessionEndedDoor`, with the server's reason as `?reason=`
 * and the page the learner was on as `?next=`: the redirect is a full page
 * load and the session is already cleared, so the URL is all that is left.
 * Until this read it, every reason drew the bare form, with no word about
 * what had happened.
 *
 * The form itself is tested on its own (`MeSignIn`); here, which screen the
 * door draws, in /me's words, and where each one's way on leads.
 */
vi.mock("@/components/me/account/MeSignIn", () => ({
  MeSignIn: ({ next }: { next?: string }) => (
    <p>{next ? `the sign-in form, then ${next}` : "the sign-in form"}</p>
  ),
}));

/**
 * What a held line would say (Lydia's item 31): none of it is drawn on /me.
 * See `SystemScreens.me.dom.test.tsx`.
 */
const HELD = /get in touch|look into it/i;

const searchParams = (q: { reason?: string; next?: string }) => Promise.resolve(q);
const doorFor = async (q: { reason?: string; next?: string }) =>
  render(await MeSignInPage({ searchParams: searchParams(q) }));

describe("/me's sign-in, when a session has ended", () => {
  it("is the form when nothing ended", async () => {
    await doorFor({ next: "/me/lessons" });

    expect(screen.getByText("the sign-in form, then /me/lessons")).toBeInTheDocument();
  });

  it("is 28a when the session was ended for them, its Sign in the form and the way back", async () => {
    await doorFor({ reason: "session_revoked", next: "/me/lessons" });

    expect(
      screen.getByRole("heading", { level: 1, name: "Your session has ended." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/me/sign-in?next=%2Fme%2Flessons",
    );
    expect(screen.queryByText(/the sign-in form/)).toBeNull();
  });

  it("is board 28's timeout for an expired session", async () => {
    await doorFor({ reason: "session_expired" });

    expect(screen.getByText("You've been away for a while")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log back in" })).toHaveAttribute(
      "href",
      "/me/sign-in",
    );
  });

  it("is the signed-in-elsewhere screen, with nothing for who to tell: that line is held", async () => {
    await doorFor({ reason: "session_replaced" });

    expect(
      screen.getByRole("heading", { level: 1, name: "Your session has ended." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log back in" })).toHaveAttribute(
      "href",
      "/me/sign-in",
    );
    expect(document.body.textContent).not.toMatch(HELD);
  });

  it("is the pause screen for a paused account, with the form as its way back", async () => {
    await doorFor({ reason: "account_paused", next: "/me/home" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your Nevo account is on pause.",
    );
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute(
      "href",
      "/me/sign-in",
    );
    expect(document.body.textContent).not.toMatch(HELD);
  });

  it("is 28d's heading, first line and a new account for a closed account, with no way back in", async () => {
    await doorFor({ reason: "account_closed" });

    expect(
      screen.getByRole("heading", { level: 1, name: "Your account is closed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This account is closed, so there's nothing more to do here."),
    ).toBeInTheDocument();
    // Its way out came on with sign-up (Lydia, 8 Dec; M35); none back in.
    expect(screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Create a new account", "/me/signup"],
    ]);
    expect(document.body.textContent).not.toMatch(HELD);
  });

  it("never draws the school's words", async () => {
    for (const reason of [
      "session_revoked",
      "session_replaced",
      "session_expired",
      "account_paused",
      "account_closed",
      "something_new",
    ]) {
      const { unmount } = await doorFor({ reason });
      expect(document.body.textContent).not.toMatch(/teacher|school|someone else/i);
      unmount();
    }
  });

  it("names the tab for what the screen says", async () => {
    const title = async (reason?: string) =>
      (await generateMetadata({ searchParams: searchParams(reason ? { reason } : {}) })).title;

    expect(await title()).toBe("Sign in - Nevo");
    expect(await title("session_expired")).toBe("Session expired - Nevo");
    expect(await title("session_revoked")).toBe("Session ended - Nevo");
    expect(await title("session_replaced")).toBe("Session ended - Nevo");
    expect(await title("account_paused")).toBe("Account on pause - Nevo");
    expect(await title("account_closed")).toBe("Account closed - Nevo");
  });
});
