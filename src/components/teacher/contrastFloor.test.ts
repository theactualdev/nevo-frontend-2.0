import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The teacher console against the contrast floor (design HANDOVER-2026-12-06.md
 * section 4, Lydia 6 Dec): near-black text at 0.68 or above (0.72 on the inset
 * and field grounds), navy at 0.79, cream on navy at 0.63. Icons and disabled
 * controls are outside by ruling.
 *
 * A source scan, not a render: the floor is a property of the class names, and
 * a word drawn below it looks fine to anyone who can already read it. The
 * ground-by-ground values were measured when the floor went in; this holds the
 * line under them so a new class cannot slip back to /55.
 */

const ROOTS = ["src/components/teacher", "src/app/teacher"];

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sources(path, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

/** Every base (unprefixed) `text-nevo-<ink>/NN` in teacher source, with where it is. */
function tokens(ink: string) {
  const found: { at: string; alpha: number; line: string }[] = [];
  const pattern = new RegExp(`(?<![\\w:/-])text-nevo-${ink}/(\\d+)(?![\\w/\\[-])`, "g");
  for (const root of ROOTS) {
    for (const file of sources(join(process.cwd(), root))) {
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .forEach((line, i) => {
          for (const m of line.matchAll(pattern)) {
            found.push({ at: `${relative(process.cwd(), file)}:${i + 1}`, alpha: Number(m[1]), line });
          }
        });
    }
  }
  return found;
}

/** An icon's own class: the floor's ruling leaves these out. */
const onIcon = (line: string) => /<svg\b|<\w+Icon\b/.test(line);

const below = (ink: string, floor: number) =>
  tokens(ink)
    .filter((t) => t.alpha < floor && !onIcon(t.line))
    .map((t) => `${t.at} /${t.alpha}`);

describe("the contrast floor, in the teacher console", () => {
  it("draws no near-black words below 0.68", () => {
    expect(tokens("near-black").length).toBeGreaterThan(100);
    expect(below("near-black", 68)).toEqual([]);
  });

  it("draws no navy words below 0.79", () => {
    expect(below("navy", 79)).toEqual([]);
  });

  it("draws no cream words below 0.63", () => {
    expect(below("cream", 63)).toEqual([]);
  });
});

describe("High Contrast, over the floor's values", () => {
  it("strengthens every quiet near-black value the teacher console draws words in", () => {
    // High Contrast is an allowlist of exact class names: a value missing from
    // it is a value a teacher who turned High Contrast on no longer has lifted.
    // The floor moved words from listed values (/45-/66) to measured ones
    // (/68-/74); those must stay lifted. /75 and above were never listed.
    const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
    const listed = new Set(
      [...css.matchAll(/html\[data-contrast="high"\] \.text-nevo-near-black\\\/(\d+)/g)].map((m) => Number(m[1])),
    );
    const drawn = new Set(
      tokens("near-black")
        .filter((t) => !onIcon(t.line) && t.alpha < 75)
        .map((t) => t.alpha),
    );

    expect([...drawn].filter((a) => !listed.has(a)).sort()).toEqual([]);
  });
});
