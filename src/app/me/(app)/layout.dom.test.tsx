import { describe, expect, it } from "vitest";
import { metadata } from "./layout";

/**
 * /me's signed-in pages are never indexed: they sit behind sign-in, so launch
 * day leaves this line alone. The doors carry their own, in `(public)`, and
 * that is the one launch day lifts (ME-R8).
 */
describe("/me's signed-in pages", () => {
  it("are never indexed or followed", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
