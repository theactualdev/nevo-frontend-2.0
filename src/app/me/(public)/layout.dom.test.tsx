import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import MeDoorsLayout, { metadata } from "./layout";

/**
 * /me's doors stay out of search until launch (ME-R8), and sit on the cream
 * every door frame draws.
 */
describe("/me's doors", () => {
  it("are never indexed or followed before launch", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("render the door on cream", () => {
    render(
      <MeDoorsLayout>
        <p>door</p>
      </MeDoorsLayout>,
    );
    expect(screen.getByText("door").parentElement).toHaveClass("bg-nevo-cream");
  });
});
