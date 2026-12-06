import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * THE CONTRAST FLOOR ON /me (Lydia, 6 Dec; the design handover, section 4).
 * Text on /me reads at or above:
 *
 *  - near-black 0.68, on cream and cream-elevated, the grounds /me sets its
 *    text on (on cream-inset it would be 0.72);
 *  - navy 0.79;
 *  - cream on navy 0.63;
 *  - Violet-Ink at full opacity only.
 *
 * Raise the alpha only, never the hue. Icons and genuinely disabled controls
 * sit outside the floor, so a `disabled:` class is not read here. No icon on
 * /me needs to sit under it: the frames draw every one at or above it.
 *
 * Ten near-black lines were under it when it was ruled, across four lanes'
 * screens. This reads every /me source file, comments set aside, so the next
 * screen cannot ship under it either.
 */
const ROOTS = [join(process.cwd(), "src", "components", "me"), join(process.cwd(), "src", "app", "me")];

/** The least alpha each colour may carry as text, in hundredths. */
const FLOOR: Record<string, number> = { "near-black": 68, navy: 79, cream: 63 };

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The file with its comments blanked, line numbers kept. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (c, lead: string) => lead + " ".repeat(c.length - lead.length));
}

/** `text-nevo-<colour>/<alpha>`, with any variants in front of it. */
const WITH_ALPHA = /((?:[\w-]+:)*)text-nevo-(near-black|navy|cream|violet-text)\/(\d+|\[\d*\.?\d+\])/g;

/** `/60` or `/[0.6]`, in hundredths. */
function hundredths(alpha: string): number {
  const bracketed = /^\[(\d*\.?\d+)\]$/.exec(alpha);
  return bracketed ? Math.round(Number(bracketed[1]) * 100) : Number(alpha);
}

/** Every class on a line that is under the floor, with where it is. */
function under(line: string, where: string): string[] {
  return [...line.matchAll(WITH_ALPHA)].flatMap(([name, variants, colour, alpha]) => {
    if (variants.split(":").includes("disabled")) return [];
    if (colour === "violet-text") return [`${where} ${name}: Violet-Ink is full opacity only`];
    return hundredths(alpha) < FLOOR[colour] ? [`${where} ${name}: under ${FLOOR[colour]}`] : [];
  });
}

describe("/me's text", () => {
  it("reads at or above the contrast floor", () => {
    const found = ROOTS.flatMap(sources).flatMap((file) =>
      withoutComments(readFileSync(file, "utf8"))
        .split("\n")
        .flatMap((line, i) => under(line, `${relative(process.cwd(), file).replaceAll("\\", "/")}:${i + 1}`)),
    );
    expect(found).toEqual([]);
  });

  it("reads a class the way Tailwind does", () => {
    expect(under('"text-nevo-near-black/60"', "here")).toEqual(["here text-nevo-near-black/60: under 68"]);
    expect(under('"text-nevo-near-black/[0.6]"', "here")).toHaveLength(1);
    expect(under('"hover:text-nevo-navy/70"', "here")).toEqual(["here hover:text-nevo-navy/70: under 79"]);
    expect(under('"text-nevo-cream/63 text-nevo-navy/79 text-nevo-near-black/68"', "here")).toEqual([]);
    expect(under('"text-nevo-violet-text/80"', "here")).toHaveLength(1);
    // A disabled control is outside the floor; a sibling surface colour is not text.
    expect(under('"disabled:text-nevo-near-black/40 text-nevo-cream-elevated/50"', "here")).toEqual([]);
  });
});
