import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MeLockupDoor } from "./MeLockupDoor";

/**
 * The doors on the lockup (`Nevo Registration Frame`, `Nevo Login Frame`,
 * design f9c5a33): the lockup where the splash leaves it, and each door's
 * body its own distance below.
 */
describe("a /me door on the lockup", () => {
  it("puts the lockup where the splash leaves it, the space above giving way first", () => {
    render(<MeLockupDoor>body</MeLockupDoor>);
    const spacer = screen.getByRole("main").previousElementSibling!.previousElementSibling!;
    expect(spacer).toHaveAttribute("aria-hidden", "true");
    expect(spacer).toHaveClass("h-[34dvh]", "md:h-[35.5dvh]", "xl:h-[30dvh]", "shrink", "min-h-0");
    expect(screen.getByAltText("Nevo")).toBeInTheDocument();
    expect(document.querySelector("mask")).toBeNull();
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
