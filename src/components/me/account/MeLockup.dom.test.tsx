import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MeLockup } from "./MeLockupDoor";

/**
 * ONE LOCKUP FOR /me, AT TWO SIZES (the Hub, 10 Dec 18:01Z). Both sizes are
 * worked out here the way `Individual Learner/Nevo Lockup` works them
 * (design 32422c1), so they are pinned to the frame's own arithmetic, not to
 * numbers copied out of it:
 *  - the gap 0.3488 of the icon; the wordmark 0.6353 of it high, 0.2412 of
 *    it down, 335/108 as wide as it is high;
 *  - the wordmark's 1080 square scaled to that height and cropped at 392,523.
 * The icon at each width is the frame's `layout()`:
 *  - `Nevo Registration Frame` (and Login): 72 on a phone, 96 from 768;
 *  - `Nevo Form Slot Frame` (waitlist and enquiry): 46, 58 from 768, 62 from
 *    1280 and at 1600.
 */
function frameLockup(icon: number, at: "" | "md" | "xl") {
  const wordH = Math.round(icon * 0.6353);
  const wordW = Math.round(wordH * (335 / 108));
  const gap = Math.round(icon * 0.3488);
  const wordTop = Math.round(icon * 0.2412);
  const square = Math.round((1080 * wordH) / 108);
  const left = Math.round((-392 * wordH) / 108);
  const top = Math.round((-523 * wordH) / 108);
  const c = (name: string) => (at ? `${at}:${name}` : name);
  return {
    lockup: [c(`gap-[${gap}px]`)],
    icon: [c(`size-[${icon}px]`)],
    clip: [c(`mt-[${wordTop}px]`), c(`h-[${wordH}px]`), c(`w-[${wordW}px]`)],
    word: [c(`size-[${square}px]`), c(`-left-[${-left}px]`), c(`-top-[${-top}px]`)],
  };
}

const parts = () => {
  const word = screen.getByAltText("Nevo");
  const icon = document.querySelector("svg") as SVGElement;
  return { lockup: icon.parentElement as HTMLElement, icon, clip: word.parentElement as HTMLElement, word };
};

const SIZES = [
  ["registration's, the default", undefined, [[72, ""], [96, "md"]]],
  ["the form slot's", "form-slot", [[46, ""], [58, "md"], [62, "xl"]]],
] as const;

describe("the lockup's sizes, as the frames work them", () => {
  it.each(SIZES)("draws %s at the frame's icon for each width", (_, size, steps) => {
    render(<MeLockup size={size} />);
    const drawn = parts();

    for (const [icon, at] of steps) {
      const frame = frameLockup(icon, at);
      expect(drawn.lockup).toHaveClass(...frame.lockup, "flex", "items-start");
      expect(drawn.icon).toHaveClass(...frame.icon);
      expect(drawn.clip).toHaveClass(...frame.clip, "overflow-hidden");
      expect(drawn.word).toHaveClass(...frame.word);
    }
  });

  it.each(SIZES)("changes %s at no width the frame does not", (_, size, steps) => {
    render(<MeLockup size={size} />);
    const drawn = parts();
    const used = new Set(steps.map(([, at]) => at));
    const classes = [drawn.lockup, drawn.icon, drawn.clip, drawn.word].flatMap((el) => [...el.classList]);

    for (const at of ["md", "lg", "xl", "2xl"]) {
      if (used.has(at as never)) continue;
      expect(classes.filter((name) => name.startsWith(`${at}:`))).toEqual([]);
    }
  });

  it.each(SIZES)("crops %s from the frame's own assets, asking for the largest it draws", (_, size, steps) => {
    render(<MeLockup size={size} />);
    const drawn = parts();
    const largest = Math.round((1080 * Math.round(steps[steps.length - 1][0] * 0.6353)) / 108);

    expect(drawn.icon.querySelector("image")).toHaveAttribute("href", "/brand/logo-icon-purple.png");
    expect(decodeURIComponent(drawn.word.getAttribute("src") ?? "")).toContain("/brand/logo-wordmark-purple.png");
    expect(drawn.word).toHaveAttribute("width", String(largest));
  });
});

describe("one lockup on /me", () => {
  it("is drawn in one place: no other /me file carries the brand's icon or wordmark", () => {
    const root = join(process.cwd(), "src/components/me");
    const files = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => f.replace(/\\/g, "/"));
    const drawing = files.filter((f) =>
      /logo-(icon|wordmark)-purple\.png/.test(readFileSync(join(root, f), "utf8")),
    );

    expect(drawing).toEqual(["account/MeLockupDoor.tsx"]);
  });
});
