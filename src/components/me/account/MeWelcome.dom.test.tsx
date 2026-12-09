import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MeWelcome } from "./MeWelcome";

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

afterEach(() => {
  door.shut = false;
});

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

  it("offers Create an account first, the one navy button, then Sign in: sign-up is open (Lydia, 8 Dec; M35)", () => {
    render(<MeWelcome />);
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Create an account", "/me/signup"],
      ["Sign in", "/me/sign-in"],
    ]);
    expect(links[0]).toHaveClass("bg-nevo-navy");
    expect(links[1]).not.toHaveClass("bg-nevo-navy");
  });

  it("with sign-up shut, draws no way to it and nothing in its place - only Sign in", () => {
    door.shut = true;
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

/**
 * An entrance that waits with no backwards fill draws its element whole
 * through the wait, then blanks it and fades it up: a flash. Each one here
 * holds its first frame until it starts (the Hub, 9 Dec).
 */
describe("the delayed entrances", () => {
  it("hold their first frame until they start, so nothing flashes", () => {
    const { container } = render(<MeWelcome />);
    const delayed = container.querySelectorAll('[class*="motion-safe:delay-"]');

    expect(delayed).toHaveLength(2);
    for (const el of delayed) {
      expect(el.getAttribute("class")).toContain("motion-safe:fill-mode-both");
    }
  });
});
