import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SessionEndScreen } from "./SessionEndScreen";
import { AccountOnPauseScreen } from "./AccountOnPauseScreen";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * BOARD 28's SCREENS IN /me's WORDS (plan, wave 2, item 9). /me has no
 * teacher, no school and no shared tablet, and its door is its own sign-in.
 * Every word is the Individual Learner frames': 28a, board 28's timeout and
 * signed-in-elsewhere screens, 28b's line, and 28d's two ruled replacements
 * (25 Nov). The school's screens are unchanged.
 */

const text = () => document.body.textContent ?? "";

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

  it("says who to tell in /me's words when it was signed in elsewhere", () => {
    render(<SessionEndScreen variant="replaced" route="me" />);

    expect(screen.getByText("If that wasn't you, get in touch with us.")).toBeInTheDocument();
    expect(text()).not.toMatch(/teacher|school/i);
    expect(screen.getByRole("link", { name: "Log back in" }).getAttribute("href")).toBe(
      "/me/sign-in",
    );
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
  it("points the learner at us, not a teacher", () => {
    render(<AccountOnPauseScreen route="me" back={{ href: "/me/sign-in" }} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your Nevo account is on pause.",
    );
    expect(screen.getByText("If you have questions, get in touch with us.")).toBeInTheDocument();
    expect(text()).not.toMatch(/teacher|school/i);
    expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(
      "/me/sign-in",
    );
  });

  it("still points the school's child at their teacher", () => {
    render(<AccountOnPauseScreen back={{ href: "/auth/login" }} />);

    expect(screen.getByText("If you have questions, talk to your teacher.")).toBeInTheDocument();
  });
});

describe("a /me account that is closed (28d)", () => {
  it("routes the question to us and the way out to a new account", () => {
    render(<AccountClosedScreen route="me" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Your account is closed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This account is closed, so there's nothing more to do here."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("If you want this account back, get in touch and we will look into it."),
    ).toBeInTheDocument();
    // D209: a real control, so the screen is not a dead end. A full page load:
    // the closure is sticky for the page it landed on.
    const way = screen.getByRole("link", { name: "Create a new account" });
    expect(way.getAttribute("href")).toBe("/me/signup");
    expect(text()).not.toMatch(/teacher|school|someone else using this device/i);
  });

  it("offers no way back in to the closed account", () => {
    render(<AccountClosedScreen route="me" />);

    expect(screen.queryByRole("link", { name: /sign in|log back in/i })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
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
