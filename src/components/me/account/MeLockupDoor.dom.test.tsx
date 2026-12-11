import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MeLockupDoor } from "./MeLockupDoor";

/**
 * The doors on the lockup (`Nevo Registration Frame`, `Nevo Login Frame`,
 * design f9c5a33): the lockup centred with the body on a phone (Olayinka and
 * Lydia, 11 Dec) and where the splash draws it from 768, and each door's body
 * its own distance below.
 */
describe("a /me door on the lockup", () => {
  it("centres the lockup and the body on a phone, and starts the lockup where the splash draws it from 768", () => {
    render(<MeLockupDoor>body</MeLockupDoor>);
    const above = screen.getByRole("main").previousElementSibling!.previousElementSibling!;
    expect(above).toHaveAttribute("aria-hidden", "true");
    expect(above).toHaveClass("flex-[1_1_30px]", "min-h-0", "md:flex-[0_1_auto]", "md:h-[35.5dvh]", "xl:h-[30dvh]");
    expect(above).not.toHaveClass("h-[34dvh]");
    const below = screen.getByRole("main").nextElementSibling!;
    expect(below).toHaveAttribute("aria-hidden", "true");
    expect(below).toHaveClass("flex-1", "md:hidden");
    expect(screen.getByAltText("Nevo")).toBeInTheDocument();
    expect(document.querySelector("mask")).toBeNull();
  });

  it("holds the lockup still once the person starts, so a failure or the guardian group comes in under it", () => {
    render(
      <MeLockupDoor door="sign-in">
        <input aria-label="Email" />
      </MeLockupDoor>,
    );
    const above = screen.getByRole("main").previousElementSibling!.previousElementSibling!;
    expect(above.className).not.toContain("--door-held");
    fireEvent.keyDown(screen.getByLabelText("Email"), { key: "a" });
    expect(above).toHaveClass("max-md:h-[var(--door-held)]", "max-md:flex-[0_1_auto]");
  });

  it.each([
    ["sign-up", undefined, ["pt-[18px]", "md:pt-11", "xl:pt-[34px]", "2xl:pt-10"]],
    ["sign-in", "sign-in" as const, ["pt-[30px]", "md:pt-11", "xl:pt-[34px]", "2xl:pt-10"]],
  ])("starts %s's body its frame's distance below the lockup, 1600 included", (_, door, gap) => {
    render(<MeLockupDoor door={door}>body</MeLockupDoor>);
    const main = screen.getByRole("main");
    expect(main).toHaveClass(...gap, "px-8", "md:px-16", "xl:px-20", "pb-5");
    expect(main).toHaveTextContent("body");
  });
});
