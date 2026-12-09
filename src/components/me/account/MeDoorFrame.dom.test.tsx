import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MeDoorFrame } from "./MeDoorFrame";

/**
 * The /me door frame's body, as 51's code screen and the 59/60 form frames
 * draw it: no top padding at any width, so a centred column centres in what
 * the corner leaves (the Hub, 9 Dec).
 */
describe("MeDoorFrame's body", () => {
  it("centres its column with no top padding on a phone, as 51's frame does", () => {
    render(
      <MeDoorFrame>
        <p>Column</p>
      </MeDoorFrame>,
    );
    const body = screen.getByRole("main");

    expect(body).toHaveClass("items-center");
    expect(body.className).not.toMatch(/(^|\s)(md:)?pt-/);
  });

  it("still starts a top column 16 below the corner on a phone, and centres it from 768", () => {
    render(
      <MeDoorFrame top>
        <p>Column</p>
      </MeDoorFrame>,
    );

    expect(screen.getByRole("main")).toHaveClass("items-start", "pt-4", "md:items-center", "md:pt-0");
  });
});
