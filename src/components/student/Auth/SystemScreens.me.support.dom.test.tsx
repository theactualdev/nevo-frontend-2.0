import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SessionEndScreen } from "./SessionEndScreen";
import { AccountOnPauseScreen } from "./AccountOnPauseScreen";
import { AccountClosedScreen } from "./AccountClosedScreen";

/**
 * BOARD 28's GET-IN-TOUCH LINES ON /me, WITH THE SUPPORT SWITCH ON (Lydia,
 * 8 Dec, §21; M30, M31). Three of the five places are these screens: 28's
 * signed-in-elsewhere line, 28b's settled pause and 28d's question. Each
 * resolves to support@nevolearning.com, signed in or out, only while somebody
 * reads that inbox, so all three are drawn by one switch (`ME_SUPPORT`). Each
 * line is the frame's, verbatim, and the address follows it as a link, as
 * the other screens that name it draw it. With the switch off, which it is
 * until Lydia confirms, SystemScreens.me pins all three to nothing.
 */
vi.mock("@/lib/api/me/support", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/me/support")>()),
  ME_SUPPORT: { email: "support@nevolearning.com", href: "mailto:support@nevolearning.com" },
}));

const address = () => screen.getByRole("link", { name: "support@nevolearning.com" });
const follows = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("/me's get-in-touch lines, while somebody reads support@nevolearning.com", () => {
  it("28, signed in elsewhere: the frame's line, then the address", () => {
    render(<SessionEndScreen variant="replaced" next="/me/home" route="me" />);

    const line = screen.getByText("If that wasn't you, get in touch with us.");
    expect(address()).toHaveAttribute("href", "mailto:support@nevolearning.com");
    expect(follows(line, address())).toBe(true);
  });

  it("28b, the settled pause: the frame's line, then the address", () => {
    render(<AccountOnPauseScreen route="me" back={{ href: "/me/sign-in" }} />);

    const line = screen.getByText("If you have questions, get in touch with us.");
    expect(address()).toHaveAttribute("href", "mailto:support@nevolearning.com");
    expect(follows(line, address())).toBe(true);
  });

  it("28d: the frame's question, then the address", () => {
    render(<AccountClosedScreen route="me" />);

    const ask = screen.getByText(
      "If you want this account back, get in touch and we will look into it.",
    );
    expect(address()).toHaveAttribute("href", "mailto:support@nevolearning.com");
    expect(follows(ask, address())).toBe(true);
  });

  it("leaves the school's screens as they are: their lines point at the teacher", () => {
    render(<SessionEndScreen variant="replaced" next="/student/home" />);
    expect(screen.getByText("If that wasn't you, tell your teacher.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "support@nevolearning.com" })).toBeNull();
  });
});
