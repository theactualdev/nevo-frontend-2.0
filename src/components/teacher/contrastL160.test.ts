import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * L160 (Lydia, 8 Dec): three places in the teacher console where words sat on
 * a violet too light to read against, each given its colours:
 *
 *  - upload progress (C07e): the active step's number, navy on cream - the
 *    frame's cream on Soft Violet measured 2.34:1;
 *  - lesson review (C07k): the "Worth a check" and "Nothing found" chips,
 *    Violet-Ink at full opacity on Cream Panel - on the frame's light violet
 *    tint they measured 4.10:1;
 *  - Connect: the unread count, cream on navy - cream on Soft Violet measured
 *    2.34:1, and no frame draws it.
 *
 * Read from the source, as the contrast floor is, so a restyle cannot put the
 * old pair back unseen; and each new pair measured, at the 4.5:1 small text
 * needs.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const CSS = read("src/app/globals.css");

/** The value `--color-nevo-<name>` is declared as, read from the stylesheet. */
function token(name: string): string {
  const m = new RegExp(`--color-nevo-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS);
  if (!m) throw new Error(`--color-nevo-${name} is not declared`);
  return m[1];
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(text: string, ground: string): number {
  const [a, b] = [luminance(token(text)), luminance(token(ground))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("L160, the teacher console's three violets", () => {
  it("draws the active upload step's number navy on cream", () => {
    const source = read("src/components/teacher/Upload/ParseProgress.tsx");

    expect(source).toMatch(/active &&\s+"bg-nevo-cream text-nevo-navy /);
    expect(source).not.toContain("bg-nevo-violet text-nevo-cream");
  });

  it.each([
    "src/components/teacher/LessonReview/LessonReviewFlow.tsx",
    "src/components/teacher/LessonReview/StepChecks.tsx",
  ])("draws the review chips Violet-Ink on Cream Panel: %s", (path) => {
    const source = read(path);

    expect(source).toContain('"bg-nevo-cream-inset text-nevo-violet-text"');
    expect(source).not.toMatch(/bg-nevo-violet\/\d+ text-nevo-violet-text/);
  });

  it("draws Connect's unread count cream on navy", () => {
    const source = read("src/components/teacher/Connect/ConnectView.tsx");

    expect(source).toMatch(/rounded-full bg-nevo-navy px-1\.5 text-\[11px\] font-semibold text-nevo-cream/);
    expect(source).not.toContain("bg-nevo-violet px-1.5");
  });

  it("measures every new pair at 4.5:1 or more", () => {
    expect(ratio("navy", "cream")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("violet-text", "cream-inset")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("cream", "navy")).toBeGreaterThanOrEqual(4.5);
    // The pairs they replace, so this measures what it says it does.
    expect(ratio("cream", "violet")).toBeLessThan(3);
  });
});
