import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * 28d ON /me WITH SIGN-UP SHUT. Its way out, "Create a new account", is drawn
 * by `ME_SIGN_UP_OPEN`, the switch that draws Welcome's and Sign-in's "Create
 * an account" too, so all three come and go together. Sign-up opened on 8 Dec
 * (Lydia; M35), and SystemScreens.me draws 28d with that way out. Here the
 * switch is off, as it would be if sign-up were shut again: nothing is drawn
 * in its place. The switch lives beside the sign-up door in
 * `lib/api/me/doors`, a plain module, so the sign-in door, which draws 28d on
 * the server, reads its value.
 */
vi.mock("@/lib/api/me/doors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/me/doors")>()),
  ME_SIGN_UP_OPEN: false,
}));

describe("a /me account that is closed (28d), with sign-up shut", () => {
  it("is its heading and first line only, with nothing drawn in the way out's place", () => {
    render(<AccountClosedScreen route="me" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Your account is closed" }),
    ).toBeInTheDocument();
    const line = screen.getByText("This account is closed, so there's nothing more to do here.");
    expect(line.nextElementSibling).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.body.textContent).not.toMatch(/create a new account/i);
  });
});
