import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ME_SIGN_UP } from "@/lib/api/me/doors";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * 28d ON /me THE DAY SIGN-UP OPENS. Its way out, "Create a new account", is
 * drawn by Admin's `ME_SIGN_UP_OPEN`, the switch that draws Welcome's and
 * Sign-in's "Create an account" too, so all three come on together, in the
 * change that ships sign-up and the code screen (Hub, 7 Dec). The switch lives
 * beside the sign-up door in `lib/api/me/doors`, a plain module, so the
 * sign-in door, which draws 28d on the server, reads its value. While the
 * switch is off, SystemScreens.me pins 28d to its heading and first line.
 * Here it is on.
 */
vi.mock("@/lib/api/me/doors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/me/doors")>()),
  ME_SIGN_UP_OPEN: true,
}));

describe("a /me account that is closed (28d), once sign-up is open", () => {
  it("offers a new account, straight under its first line", () => {
    render(<AccountClosedScreen route="me" />);

    const line = screen.getByText("This account is closed, so there's nothing more to do here.");
    const newAccount = screen.getByRole("link", { name: "Create a new account" });
    expect(newAccount).toHaveAttribute("href", ME_SIGN_UP);
    // The question is still held (item 31), so nothing is drawn between them,
    expect(line.nextElementSibling).toBe(newAccount);
    // and a new account is the only way on: there is none back in to this one.
    expect(screen.getAllByRole("link")).toEqual([newAccount]);
  });
});
