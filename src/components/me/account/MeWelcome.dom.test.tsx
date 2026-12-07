import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ME_SIGN_UP_OPEN } from "@/lib/api/me/doors";
import { MeWelcome } from "./MeWelcome";

/**
 * 01 Welcome on /me: what Nevo is, and two doors - creating an account first,
 * signing in second (the first held until sign-up can finish). No school,
 * code or teacher anywhere: nobody here was handed a code or invited.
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

  it("draws no way to sign-up while it is held, and nothing in its place - only Sign in, as the frame draws it", () => {
    // Sign-up ships with the code screen (ME-C2); until then a sign-up can't
    // finish, so its door is not drawn (Hub, 6 Dec; Lydia's ME-R7 for where
    // it leads meanwhile).
    expect(ME_SIGN_UP_OPEN).toBe(false);
    render(<MeWelcome />);
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Sign in", "/me/sign-in"],
    ]);
    expect(document.querySelector('a[href="/me/signup"]')).toBeNull();
    expect(screen.queryByText("Create an account")).toBeNull();
    // Signing in stays the quiet button: it is not promoted to fill the gap.
    expect(links[0]).not.toHaveClass("bg-nevo-navy");
  });

  it("carries no school, code, teacher, class or roster", () => {
    render(<MeWelcome />);
    expect(document.body.textContent).not.toMatch(/school|code|teacher|class|assignment|roster/i);
  });
});
