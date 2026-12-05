import { describe, expect, it } from "vitest";
import { meNext } from "./meNext";

describe("where /me's sign-in may send someone afterwards", () => {
  it("keeps a renewal email's landing: Buy another month opens /me/tiers", () => {
    expect(meNext("/me/tiers")).toBe("/me/tiers");
  });

  it("keeps Paystack's return with its reference, so the payment is read after signing in", () => {
    expect(meNext("/me/billing/complete?reference=nevo-me-seed-x-1&trxref=nevo-me-seed-x-1")).toBe(
      "/me/billing/complete?reference=nevo-me-seed-x-1&trxref=nevo-me-seed-x-1",
    );
  });

  it("keeps any other /me page, with a plain query, and the first of several", () => {
    expect(meNext("/me/plan")).toBe("/me/plan");
    expect(meNext("/me/checkout?tier=monthly_12")).toBe("/me/checkout?tier=monthly_12");
    expect(meNext(["/me/home", "/elsewhere"])).toBe("/me/home");
  });

  it("never sends a signed-in learner back to a door or into onboarding: Home instead", () => {
    for (const raw of [
      "/me",
      "/me/",
      "/me/sign-in",
      "/me/signup",
      "/me/verify",
      "/me/forgot-password",
      "/me/onboarding",
      "/me/onboarding/baseline",
    ]) {
      expect(meNext(raw)).toBeUndefined();
    }
  });

  it("drops anything that is not a plain /me page, however it is dressed", () => {
    for (const raw of [
      undefined,
      "",
      [],
      "/student/home",
      "/meet",
      "/me/../student",
      "/me/%2e%2e/admin",
      "/me/tiers/../../admin",
      "//evil.test/me",
      "/me//evil.test",
      "/\\evil.test",
      "https://evil.test/me",
      "me/home",
      "/me/tiers#top",
      "/me/tiers?next=https://evil.test",
    ]) {
      expect(meNext(raw)).toBeUndefined();
    }
  });
});
