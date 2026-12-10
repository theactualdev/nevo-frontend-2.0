import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * 28b: "the lesson the child was on stays visible but goes quiet behind a soft
 * scrim, and a calm card explains in two lines ... After they tap Okay it
 * settles into a full paused screen with the same two lines and nothing
 * further to do."
 *
 * The pause flag is sticky for the life of a page by design, so every test
 * takes a fresh copy of the module and the host that reads it.
 */

/*
 * Every test re-imports the host on a reset module registry, so each one pays
 * a cold import of Radix and `next/image`. Alone that is quick; on a contended
 * worker the first test wore it and timed out at 5s.
 */
vi.setConfig({ testTimeout: 30_000 });

const clearSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  clearSession,
}));

async function fresh() {
  vi.resetModules();
  const pause = await import("@/lib/auth/accountPause");
  const { AccountPauseHost } = await import("./AccountPauseHost");
  return { pause, AccountPauseHost };
}

function Lesson() {
  return <p>How a leaf makes food</p>;
}

beforeEach(() => {
  clearSession.mockClear();
});

describe("a pause that lands while a child is reading", () => {
  it("draws nothing until there is a pause", async () => {
    const { AccountPauseHost } = await fresh();
    render(
      <>
        <Lesson />
        <AccountPauseHost />
      </>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is the host the client looks for before it decides not to leave", async () => {
    const { pause, AccountPauseHost } = await fresh();
    const { unmount } = render(<AccountPauseHost />);

    expect(pause.pauseHostsMounted()).toBe(1);
    unmount();
    expect(pause.pauseHostsMounted()).toBe(0);
  });

  it("puts the card over the lesson, which stays where it was", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(
      <>
        <Lesson />
        <AccountPauseHost />
      </>,
    );

    act(() => pause.announceAccountPause());

    expect(
      screen.getByRole("dialog", { name: "Your Nevo account is on pause." }),
    ).toBeInTheDocument();
    expect(screen.getByText("If you have questions, talk to your teacher.")).toBeInTheDocument();
    // Still there, not navigated away from: it is behind the scrim, faded
    // as 28b draws it (opacity 0.55, saturate 0.9).
    expect(document.body.textContent).toContain("How a leaf makes food");
    expect(document.querySelector("[data-pause-fade]")).toHaveClass(
      "bg-nevo-cream/45",
      "backdrop-saturate-90",
    );
    // And the session is kept until Okay - clearing it here would turn the
    // lesson behind the scrim into the signed-out sample walkthrough.
    expect(clearSession).not.toHaveBeenCalled();
  });

  it("cannot be waved away, because there is nothing behind it to go back to", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);
    act(() => pause.announceAccountPause());

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("carries the student focus ring, though it portals out of the shell", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);
    act(() => pause.announceAccountPause());

    expect(screen.getByRole("dialog")).toHaveAttribute(
      "data-nevo-console",
      "student",
    );
  });

  it("settles into the full paused screen on Okay, with nothing for the paused child to retry", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);
    act(() => pause.announceAccountPause());

    fireEvent.click(screen.getByRole("button", { name: "Okay" }));

    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your Nevo account is on pause.",
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // The one control is the way back to the picker (D52), not a retry.
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("leaves a way back to the picker, by a full page load (D52)", async () => {
    // A shared tablet showing a screen with no controls locks every other
    // child out of it. A FULL load, not a client push: the pause is sticky
    // for this page, and the next child must not inherit it.
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);
    act(() => pause.announceAccountPause());
    fireEvent.click(screen.getByRole("button", { name: "Okay" }));

    const back = screen.getByRole("link", { name: "Back to sign in" });
    expect(back).toHaveAttribute("href", "/auth/login");
    expect(screen.queryByText(/try again|log back in/i)).toBeNull();
  });

  it("still shows a pause that landed before it mounted", async () => {
    // A route change racing the 401: the flag is sticky so the card is not lost.
    const { pause, AccountPauseHost } = await fresh();
    pause.announceAccountPause();

    render(<AccountPauseHost />);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

/**
 * D64, 6 Oct: "The glyph is the pause bars, not the brand mark." The card's
 * circle carried the Nevo icon, borrowed while 28b's slot was empty.
 */
describe("the card's glyph", () => {
  it("is 28b's pause bars, not the brand mark", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);
    act(() => pause.announceAccountPause());

    const card = screen.getByRole("dialog");
    expect(card.querySelectorAll("svg rect")).toHaveLength(2);
    expect(card.querySelector("img")).toBeNull();
  });
});

/**
 * D53 and D116: a removed child reads that their account is closed, never on
 * pause - on 28d, the closed state drawn once and reused. No frame draws a
 * closed card over a lesson, so the screen covers the page at once, and it is
 * terminal: no way back in. Product, 7 Oct: straight there, with nothing about
 * saving or pausing, and one line that frees the device for the next child.
 */
describe("a closed account that lands while a child is reading", () => {
  it("covers the page with 28d at once, with no card, no Okay and nothing about progress", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(
      <>
        <Lesson />
        <AccountPauseHost />
      </>,
    );

    act(() => pause.announceAccountPause("account_closed"));

    const dialog = screen.getByRole("dialog", {
      name: "Your account is closed",
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your account is closed",
    );
    expect(document.body.textContent).not.toMatch(/pause|saved|progress/i);
    expect(screen.queryByText("If you have questions, talk to your teacher.")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // Its one control is the next child's, to the picker by a full page load:
    // the closure is sticky for this page.
    expect(
      within(dialog).getByRole("link", {
        name: "Someone else using this device?",
      }),
    ).toHaveAttribute("href", "/auth/login");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("ends the session, which nothing on 28d can use", async () => {
    const { pause, AccountPauseHost } = await fresh();
    render(<AccountPauseHost />);

    act(() => pause.announceAccountPause("account_closed"));

    expect(clearSession).toHaveBeenCalledTimes(1);
  });
});

/**
 * /me (plan, wave 2, item 9): the same host, held by /me's signed-in layout,
 * in /me's words. The screen 28b's card settles into has /me's sign-in as its
 * way back. A closed account is 28d in /me's words.
 *
 * HELD (Lydia's §29): the card's and the screen's "If you have questions,
 * get in touch with us." and 28d's "If you want this account back, get in
 * touch and we will look into it." go to support@nevolearning.com (her §21,
 * 8 Dec), and `ME_SUPPORT` draws them, each then the address, only once she
 * confirms somebody reads that inbox. As it ships the switch is off, and
 * nothing is drawn for any of them; one test below turns it on. 28d's
 * "Create a new account" came on with sign-up (Lydia, 8 Dec; M35).
 */
const HELD = /get in touch|look into it/i;

describe("on /me", () => {
  async function onMe() {
    const host = await fresh();
    // The same module registry as the host, so the route reaches it.
    const { LearnerRouteProvider } = await import("../learnerRoute");
    render(
      <LearnerRouteProvider route="me">
        <Lesson />
        <host.AccountPauseHost />
      </LearnerRouteProvider>,
    );
    return host;
  }

  it("draws 28b's card with nothing for who to ask, and no teacher: that line is held", async () => {
    const { pause } = await onMe();

    act(() => pause.announceAccountPause());

    const dialog = screen.getByRole("dialog", { name: "Your Nevo account is on pause." });
    const heading = within(dialog).getByRole("heading", { name: "Your Nevo account is on pause." });
    // Nothing stands in the line's place: the heading leads to Okay, and the
    // card describes itself by nothing that is not there.
    expect(heading.nextElementSibling).toBe(within(dialog).getByRole("button", { name: "Okay" }));
    expect(dialog.hasAttribute("aria-describedby")).toBe(false);
    expect(document.body.textContent).not.toMatch(HELD);
    expect(document.body.textContent).not.toMatch(/teacher/i);
    expect(document.body.textContent).toContain("How a leaf makes food");
  });

  it("with somebody reading support@nevolearning.com: the card's line, then the address (M30, M31)", async () => {
    vi.doMock("@/lib/api/me/support", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/api/me/support")>()),
      ME_SUPPORT: { email: "support@nevolearning.com", href: "mailto:support@nevolearning.com" },
    }));
    try {
      const { pause } = await onMe();
      act(() => pause.announceAccountPause());

      const dialog = screen.getByRole("dialog", { name: "Your Nevo account is on pause." });
      const line = within(dialog).getByText("If you have questions, get in touch with us.");
      const address = within(dialog).getByRole("link", { name: "support@nevolearning.com" });
      expect(address).toHaveAttribute("href", "mailto:support@nevolearning.com");
      expect(line.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(dialog).toHaveAccessibleDescription("If you have questions, get in touch with us.");
    } finally {
      vi.doUnmock("@/lib/api/me/support");
    }
  });

  it("settles on Okay into the pause screen in /me's words, its way back /me's sign-in", async () => {
    const { pause } = await onMe();
    act(() => pause.announceAccountPause());

    fireEvent.click(screen.getByRole("button", { name: "Okay" }));

    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your Nevo account is on pause.",
    );
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute(
      "href",
      "/me/sign-in",
    );
    expect(document.body.textContent).not.toMatch(HELD);
    expect(document.body.textContent).not.toMatch(/teacher/i);
  });

  it("covers the page with 28d's heading, first line and a new account when the account is closed", async () => {
    const { pause } = await onMe();

    act(() => pause.announceAccountPause("account_closed"));

    const dialog = screen.getByRole("dialog", { name: "Your account is closed" });
    expect(
      within(dialog).getByText("This account is closed, so there's nothing more to do here."),
    ).toBeInTheDocument();
    const newAccount = within(dialog).getByRole("link", { name: "Create a new account" });
    expect(newAccount).toHaveAttribute("href", "/me/signup");
    expect(within(dialog).getAllByRole("link")).toEqual([newAccount]);
    expect(document.body.textContent).not.toMatch(HELD);
    expect(document.body.textContent).not.toMatch(/teacher|school|someone else/i);
    expect(clearSession).toHaveBeenCalled();
  });
});
