import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { meNext } from "./meNext";

/**
 * A LINK FROM AN EMAIL, OPENED SIGNED OUT.
 *
 * The renewal reminders (`me/reminders.py`, e074d67) link "Buy another month"
 * to /me/tiers, and they are opened on whatever device the email is read on.
 * The guard and the sign-in page are two halves of one way back: the guard
 * writes `?next=`, sign-in reads it. Run through both, as the browser does.
 */
function afterSigningIn(opened: string): string | undefined {
  const res = proxy(new NextRequest(new URL(opened, "https://app.nevo.test")));
  const to = new URL(res.headers.get("location")!);
  expect(to.pathname).toBe("/me/sign-in");
  return meNext(to.searchParams.get("next") ?? undefined);
}

describe("an email's link to /me, opened signed out", () => {
  it("a renewal reminder's Buy another month: sign in, then the tiers", () => {
    expect(afterSigningIn("/me/tiers")).toBe("/me/tiers");
  });

  it("Paystack's return: sign in, then the payment, reference and all", () => {
    expect(afterSigningIn("/me/billing/complete?reference=ref-1&trxref=ref-1")).toBe(
      "/me/billing/complete?reference=ref-1&trxref=ref-1",
    );
  });

  it("onboarding is never the way back: the gate sends whoever needs it there itself", () => {
    expect(afterSigningIn("/me/onboarding")).toBeUndefined();
  });
});
