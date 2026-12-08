import { describe, expect, it } from "vitest";
import { ME_SUPPORT, ME_SUPPORT_EMAIL } from "./support";

/**
 * The one switch for the five places that tell a /me learner to get in touch
 * (Lydia, 8 Dec, §21; M30, M31).
 */
describe("where a /me learner reaches us", () => {
  it("is support@nevolearning.com, signed in or out", () => {
    expect(ME_SUPPORT_EMAIL).toBe("support@nevolearning.com");
  });

  it("is off until Lydia confirms somebody reads that inbox from the day /me opens: none of the five is drawn", () => {
    expect(ME_SUPPORT).toBeNull();
  });
});
