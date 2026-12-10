import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * THE FRAMES' HEADINGS SIT ON THE FONT'S OWN LINE (the /me design check, and
 * the Hub's line-height rule, 8 Dec 23:27Z: on /me-only screens a heading's
 * leading follows the rendered frame). Frames 20, 21, 22, 54, 56's confirming
 * heading and 61's done state set no line-height on a heading, so it draws at
 * Inter's "normal" (about 1.21). (The Form Slot's, 59 and 60, came with its
 * rebuild on the registration pattern and is tested there.) Ours took the app's
 * 1.5, or text-lg's and text-2xl's own, so each stood 4 to 7px taller than
 * the frame's and moved everything under it.
 *
 * Read from the source, as the account and billing screens' test does: every
 * heading on these screens says `leading-[normal]`, or takes a constant that
 * does. Upload has no frame (ME-D1); its heading is the tab title Lessons and
 * Progress draw, so it sits on the same line as theirs. Two headings say
 * otherwise because their own frame or ruling does: 61's form heading is 1.3
 * in the frame, and its gone-link line (M9, no frame) keeps its 1.4.
 */
const read = (path: string) => readFileSync(join(process.cwd(), "src/components/me", path), "utf8");

/** Every heading's opening tag in a file: h1 to h3, and the sheet's title. */
const headings = (source: string) => source.match(/<(h[1-3]|SheetTitle)\b[^>]*>/g) ?? [];

const SCREENS: Array<[file: string, count: number]> = [
  ["library/MeLessons.tsx", 3],
  ["library/MeLessonPreview.tsx", 1],
  ["library/MeUpload.tsx", 1],
  ["library/MeTiers.tsx", 3],
  ["library/LimitPanel.tsx", 1],
  ["progress/MeProgress.tsx", 2],
];

describe("the /me library's headings sit on the font's own line, as the frames draw them", () => {
  for (const [file, count] of SCREENS) {
    it(`${file}: every heading`, () => {
      const tags = headings(read(file));
      expect(tags).toHaveLength(count);
      for (const tag of tags) expect(tag, `${file}: ${tag}`).toContain("leading-[normal]");
    });
  }

  it("the guardian page: done at the font's own line, the form's at 61's 1.3, a gone link's at 1.4", () => {
    const tags = headings(read("guardian-page/GuardianConsentPage.tsx"));
    expect(tags).toHaveLength(3);
    expect(tags.filter((tag) => tag.includes("leading-[normal]"))).toHaveLength(1);
    expect(tags.filter((tag) => tag.includes("leading-[1.3]"))).toHaveLength(1);
    expect(tags.filter((tag) => tag.includes("leading-[1.4]"))).toHaveLength(1);
    expect(tags.find((tag) => tag.includes("leading-[normal]"))).toContain("text-center");
  });
});
