import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StructureTree } from "./StructureTree";

/**
 * L128 (a) (Lydia, 8 Dec): design drops C07d's Remove until the server's
 * confirm deletes a section no lesson claims (S68). Today a removed part
 * would still reach children, and nothing keeps anything for 7 days - so the
 * signed-out sample of the screen offers no Remove either, and never says it
 * has kept anything.
 */
describe("the sample structure preview", () => {
  it("offers no Remove, at either level", () => {
    render(<StructureTree />);

    expect(screen.queryByTitle(/Remove/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/kept it for|7 days/i)).not.toBeInTheDocument();
  });

  it("still steers the block: merging is offered", () => {
    render(<StructureTree />);

    expect(screen.getAllByTitle(/Merge into/i).length).toBeGreaterThan(0);
  });
});
