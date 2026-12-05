import { describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

/**
 * /me stays out of search until launch (ME-R8, about 3 Jan): left out of the
 * sitemap, and kept out of the index by the noindex on its pages. The guardian
 * link and the pre-launch waitlist never belong in the sitemap either.
 */
const UNLISTED = ["/me", "/guardian", "/waitlist"];

describe("search before /me launches", () => {
  it("lists none of /me, the guardian link or the waitlist in the sitemap", () => {
    for (const { url } of sitemap()) {
      const path = new URL(url).pathname;
      for (const p of UNLISTED) {
        expect(path === p || path.startsWith(`${p}/`)).toBe(false);
      }
    }
  });

  /*
   * A crawler barred by robots.txt never fetches the page, so it never reads
   * the noindex - and can still list the bare address. /me is kept out by its
   * noindex, so robots must leave it crawlable.
   */
  it("leaves /me crawlable, so its noindex is read", () => {
    const rules = [robots().rules].flat();
    const barred = rules.flatMap((r) => [r.disallow ?? []].flat());
    for (const path of ["/me", "/me/", "/me/signup"]) {
      expect(barred.some((d) => d === "/" || path.startsWith(d))).toBe(false);
    }
  });
});
