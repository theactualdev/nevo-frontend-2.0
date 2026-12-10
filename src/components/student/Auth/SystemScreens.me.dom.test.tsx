import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ME_SIGN_UP_OPEN } from "@/lib/api/me/doors";
import { SessionEndScreen } from "./SessionEndScreen";
import { AccountOnPauseScreen } from "./AccountOnPauseScreen";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * BOARD 28's SCREENS IN /me's WORDS (plan, wave 2, item 9). /me has no
 * teacher, no school and no shared tablet, and its door is its own sign-in.
 * Every word is the Individual Learner frames': 28a, board 28's timeout and
 * signed-in-elsewhere screens, 28b, and 28d. The school's screens are
 * unchanged.
 *
 * HELD (Lydia's §29): every line on /me that says to get in touch goes to
 * support@nevolearning.com (her §21, 8 Dec), and `ME_SUPPORT`, the one switch
 * for all five such lines (`support.ts`), draws them only once she confirms
 * somebody reads that inbox. There is no "tell us" line without a route (her
 * 10 Nov rule), and "we will look into it" says someone will act. The switch
 * is off, so nothing is drawn in their place.
 * 28d's "Create a new account" came on with sign-up (Lydia, 8 Dec; M35), on
 * the switch that draws Welcome's and Sign-in's, so 28d on /me is its heading,
 * its first line and that way out (AccountClosedScreen.signUpShut draws it
 * with the switch off).
 */

const text = () => document.body.textContent ?? "";

/** What a held line would say. None of it is drawn on /me. */
const HELD = /get in touch|look into it/i;

describe("a /me session that has ended", () => {
  it("is 28a when it was ended for them, and signs in again at /me's door", () => {
    render(<SessionEndScreen variant="revoked" next="/me/lessons" route="me" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Your session has ended." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sign in again to continue.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/me/sign-in?next=%2Fme%2Flessons",
    );
  });

  it("draws nothing for who to tell when it was signed in elsewhere: that line is held", () => {
    render(<SessionEndScreen variant="replaced" route="me" />);

    const heading = screen.getByRole("heading", { level: 1, name: "Your session has ended." });
    const back = screen.getByRole("link", { name: "Log back in" });
    // Nothing stands in the line's place: the heading leads to the way in.
    expect(heading.nextElementSibling).toBe(back);
    expect(back.getAttribute("href")).toBe("/me/sign-in");
    expect(text()).not.toMatch(HELD);
    expect(text()).not.toMatch(/teacher|school/i);
  });

  it("keeps board 28's words for a timeout, at /me's door", () => {
    render(<SessionEndScreen variant="expired" next="/me/home" route="me" />);

    expect(screen.getByText("You've been away for a while")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log back in" }).getAttribute("href")).toBe(
      "/me/sign-in?next=%2Fme%2Fhome",
    );
  });

  it("is the school's own on the school's route", () => {
    render(<SessionEndScreen variant="replaced" />);

    expect(screen.getByText("If that wasn't you, tell your teacher.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log back in" }).getAttribute("href")).toBe(
      "/auth/login",
    );
  });
});

describe("a /me account on pause", () => {
  it("draws nothing for who to ask: that line is held", () => {
    render(<AccountOnPauseScreen route="me" back={{ href: "/me/sign-in" }} />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Your Nevo account is on pause.");
    const back = screen.getByRole("link", { name: "Back to sign in" });
    // Nothing stands in the line's place: the heading leads to the way back.
    expect(heading.nextElementSibling).toBe(back);
    expect(back.getAttribute("href")).toBe("/me/sign-in");
    expect(text()).not.toMatch(HELD);
    expect(text()).not.toMatch(/teacher|school/i);
  });

  it("still points the school's child at their teacher", () => {
    render(<AccountOnPauseScreen back={{ href: "/auth/login" }} />);

    expect(screen.getByText("If you have questions, talk to your teacher.")).toBeInTheDocument();
  });
});

describe("a /me account that is closed (28d)", () => {
  it("is its heading, its first line and a new account straight under it: the question still held", () => {
    // Sign-up is open (Lydia, 8 Dec; M35), so 28d offers a new account.
    expect(ME_SIGN_UP_OPEN).toBe(true);
    render(<AccountClosedScreen route="me" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Your account is closed" }),
    ).toBeInTheDocument();
    const line = screen.getByText("This account is closed, so there's nothing more to do here.");
    const newAccount = screen.getByRole("link", { name: "Create a new account" });
    expect(newAccount).toHaveAttribute("href", "/me/signup");
    // The question is still held (§29), so nothing is drawn between them,
    expect(line.nextElementSibling).toBe(newAccount);
    // and a new account is the only way on: there is none back in to this one.
    expect(screen.getAllByRole("link")).toEqual([newAccount]);
    expect(text()).not.toMatch(HELD);
    expect(text()).not.toMatch(/teacher|school|someone else using this device/i);
  });

  it("offers no way back in to the closed account", () => {
    render(<AccountClosedScreen route="me" />);

    expect(screen.queryByRole("link", { name: /sign in|log back in/i })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws the ring as 28d does: 60, 72 and 76 across, its border outside that", () => {
    render(<AccountClosedScreen route="me" />);

    // jsdom lays nothing out, so the size is asserted where it lives. 28d's
    // ring sets its width and height with no box-sizing, so its 2px border
    // is drawn outside them, 64, 76 and 80 in all, as 58's chips are.
    const ring = document.querySelector("span.rounded-full");
    expect(ring?.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        "box-content",
        "border-2",
        "size-[60px]",
        "sm:size-[72px]",
        "lg:size-[76px]",
      ]),
    );
  });

  it("keeps the school's lines on the school's route", () => {
    render(<AccountClosedScreen toPicker={{ href: "/auth/login" }} />);

    expect(
      screen.getByText("If you're not sure why, ask your teacher or someone at your school."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Someone else using this device?" }),
    ).toBeInTheDocument();
  });
});
