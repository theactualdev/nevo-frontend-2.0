import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * THE FRAMES' HEADINGS SIT ON THE FONT'S OWN LINE (the /me design check,
 * 8 Dec). Frames 00, 00a, 52 / 53, 55 and 56 set no line-height on a
 * heading, so it draws at Inter's "normal" (about 1.21). The app's base is
 * 1.5, and text-lg / text-2xl bring their own, so every heading here was
 * 6 to 16px taller than the frame's and moved everything under it - on a
 * 375 x 812 phone it pushed Sign in past the screen, and the lockup sat
 * 6.5px above the place the splash leaves it.
 *
 * Read from the source, so a restyle cannot drop it unseen: every h1 and h2
 * on these screens says `leading-[normal]`, or takes the billing heading,
 * which does. So does checkout's what-you-get card, whose rows the frame
 * also leaves at the font's own line.
 */
const read = (path: string) => readFileSync(join(process.cwd(), "src/components/me", path), "utf8");

const SCREENS = [
  "account/MeSignIn.tsx",
  "account/MeForgotPassword.tsx",
  "account/MeWaiting.tsx",
  "billing/MePlan.tsx",
  "billing/MeCheckout.tsx",
  "billing/MeCheckoutReturn.tsx",
];

/** Every <h1 ...> and <h2 ...> opening tag in a file. */
const headings = (source: string) => source.match(/<h[12]\b[^>]*>/g) ?? [];

describe("the /me screens' headings sit on the font's own line, as the frames draw them", () => {
  it("the billing heading says so", () => {
    const frame = read("billing/MeBillingFrame.tsx");
    const heading = /export const ME_BILLING_HEADING =\s*"([^"]*)"/.exec(frame);
    expect(heading?.[1]).toContain("leading-[normal]");
  });

  for (const file of SCREENS) {
    it(`${file}: every heading`, () => {
      const tags = headings(read(file));
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) {
        expect(
          tag.includes("leading-[normal]") || tag.includes("ME_BILLING_HEADING"),
          `${file}: ${tag}`,
        ).toBe(true);
      }
    });
  }

  it("checkout's what-you-get card, and its price, whose text-2xl brings its own line", () => {
    const source = read("billing/MeCheckout.tsx");
    expect(/<dl\b[^>]*>/.exec(source)?.[0]).toContain("leading-[normal]");
    // Tailwind 4 registers its leading variable as not inherited, so the
    // card's own line does not reach a size that sets one.
    const price = /<dd className="[^"]*text-2xl[^"]*"/.exec(source);
    expect(price?.[0]).toContain("leading-[normal]");
  });
});
