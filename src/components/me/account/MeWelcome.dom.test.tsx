import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MeWelcome } from "./MeWelcome";

/**
 * 01 Welcome on /me: what Nevo is, and two doors - creating an account first,
 * signing in second. No school, code or teacher anywhere: nobody here was
 * handed a code or invited.
 */
describe("/me's Welcome", () => {
  it("says what Nevo is, in the frame's words", () => {
    render(<MeWelcome />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Nevo teaches you what you are studying" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Upload your own material and Nevo teaches it to you, at the level and pace that suit how you learn.",
      ),
    ).toBeInTheDocument();
  });

  it("offers creating an account first, then signing in, each to its own door", () => {
    render(<MeWelcome />);
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Create an account", "/me/signup"],
      ["Sign in", "/me/sign-in"],
    ]);
    // The primary is the navy button; signing in is the quiet one.
    expect(links[0]).toHaveClass("bg-nevo-navy");
    expect(links[1]).not.toHaveClass("bg-nevo-navy");
  });

  it("carries no school, code, teacher, class or roster", () => {
    render(<MeWelcome />);
    expect(document.body.textContent).not.toMatch(/school|code|teacher|class|assignment|roster/i);
  });
});
