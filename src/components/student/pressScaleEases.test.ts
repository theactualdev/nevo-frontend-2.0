import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A PRESS THAT SCALES EASES (the Hub, 9 Dec, a sweep the /me lane found).
 *
 * In Tailwind 4 `active:scale-*`, and every other `scale-*`, sets the CSS
 * `scale` property, not `transform`. An arbitrary list such as
 * `transition-[filter,transform]` does not name it, so the press snapped
 * while the brightness beside it eased. `transition` and
 * `transition-transform` already name it (4.3.2: "transform, translate,
 * scale, rotate"), and so does a list with `scale` in it.
 *
 * This reads every class list in the student lane, multi-line `cn(...)`
 * calls and named constants included, and fails on one that changes `scale`
 * and names a transition that does not ease it. A list with no transition at
 * all is not this bug: it is a set of press classes composed into a list
 * that carries its own.
 */

const ROOTS = ["src/components/student", "src/app/student"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

/** Each `className=` value, braces balanced, and each constant's string. */
function classLists(src: string): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  const attr = /className=/g;
  let m: RegExpExecArray | null;
  while ((m = attr.exec(src))) {
    let i = m.index + m[0].length;
    const start = i;
    if (src[i] === '"') {
      i = src.indexOf('"', i + 1);
    } else if (src[i] === "{") {
      for (let depth = 0; i < src.length; i++) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}" && --depth === 0) break;
      }
    } else continue;
    out.push({ at: start, text: src.slice(start, i + 1) });
  }
  const constant = /const\s+[A-Za-z_]\w*\s*=\s*("[^"]*"|`[^`]*`)/g;
  while ((m = constant.exec(src))) out.push({ at: m.index, text: m[1] });
  return out;
}

const SCALES = /(?:^|[\s"'`:])-?scale-(?:\[[^\]]+\]|\d+)/;
const TRANSITION = /(?:^|[\s"'`])(?:[a-z-]+:)*transition(?:-\[([^\]]+)\]|-([a-z]+))?(?=[\s"'`]|$)/g;

function easesScale(list: string): boolean | null {
  const named = [...list.matchAll(TRANSITION)];
  if (named.length === 0) return null;
  return named.some(
    ([, props, word]) =>
      (!props && !word) ||
      word === "transform" ||
      word === "all" ||
      (props !== undefined && /(^|,)(scale|all)(,|$)/.test(props)),
  );
}

describe("a press or a state that scales eases, in the student lane", () => {
  it("names `scale` in every transition list beside a `scale-*`", () => {
    const snaps: string[] = [];
    for (const root of ROOTS) {
      for (const file of sources(join(process.cwd(), root))) {
        const src = readFileSync(file, "utf8");
        for (const { at, text } of classLists(src)) {
          if (!SCALES.test(text) || easesScale(text) !== false) continue;
          const line = src.slice(0, at).split("\n").length;
          snaps.push(`${relative(process.cwd(), file).split(sep).join("/")}:${line}`);
        }
      }
    }
    expect(snaps).toEqual([]);
  });
});
