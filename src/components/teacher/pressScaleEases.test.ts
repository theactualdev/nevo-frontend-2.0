import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A PRESS THAT SCALES EASES (the Hub, 9 Dec, a sweep the /me lane found).
 *
 * In Tailwind 4 `active:scale-*`, and every other `scale-*`, sets the CSS
 * `scale` property, not `transform`. An arbitrary list such as
 * `transition-[transform,background-color]` does not name it, so the press
 * snapped while the colour beside it eased. `transition` and
 * `transition-transform` already name it (4.3.2: "transform, translate,
 * scale, rotate"), and so does a list with `scale` in it.
 *
 * This reads every class list in the teacher console and in the teacher
 * lane's /me screens (library, upload, tiers, the limit panel, progress, the
 * guardian page, the forms) - multi-line `cn(...)` calls included, and a
 * file's own string constants read in where a list names them, so a press
 * kept in `PRESS` is seen beside the transition it is spliced into. It fails
 * on a list that changes `scale` and names a transition that does not ease
 * it. A list with no transition at all is not this bug: it is a set of press
 * classes composed into a list that carries its own.
 */

const ROOTS = [
  "src/components/teacher",
  "src/app/teacher",
  "src/app/auth/teacher",
  "src/components/me/library",
  "src/components/me/progress",
  "src/components/me/guardian-page",
  "src/components/me/forms",
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

/** A file's string constants, by name. */
function constants(src: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of src.matchAll(/const\s+([A-Za-z_]\w*)\s*=\s*("[^"]*"|`[^`]*`)/g)) out.set(m[1], m[2]);
  return out;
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

/** A list with the file's constants it names read in. */
function readIn(text: string, named: Map<string, string>): string {
  return text.replace(/\b[A-Za-z_]\w*\b/g, (word) => (named.has(word) ? ` ${named.get(word)} ` : word));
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

function snapping(src: string): number[] {
  const named = constants(src);
  const lines: number[] = [];
  for (const { at, text } of classLists(src)) {
    const list = readIn(text, named);
    if (!SCALES.test(list) || easesScale(list) !== false) continue;
    lines.push(src.slice(0, at).split("\n").length);
  }
  return lines;
}

describe("a press that scales eases, in the teacher console and the teacher lane's /me screens", () => {
  it("names `scale` in every transition list beside a `scale-*`", () => {
    const snaps: string[] = [];
    for (const root of ROOTS) {
      for (const file of sources(join(process.cwd(), root))) {
        for (const line of snapping(readFileSync(file, "utf8"))) {
          snaps.push(`${relative(process.cwd(), file).split(sep).join("/")}:${line}`);
        }
      }
    }
    expect(snaps).toEqual([]);
  });

  it("sees a press kept in a constant beside the list it is spliced into", () => {
    const src = [
      'const PRESS = "active:scale-[0.98]";',
      'const a = <button className={cn("transition-[border-color,transform]", PRESS)} />;',
      'const b = <button className={cn("transition-[border-color,transform,scale]", PRESS)} />;',
      'const c = <button className={cn("transition", PRESS)} />;',
    ].join("\n");
    expect(snapping(src)).toEqual([2]);
  });

  it("sees a multi-line list, and leaves a list with no transition alone", () => {
    const src = [
      "const a = <button",
      '  className={cn(',
      '    "rounded-full transition-[background-color,transform]",',
      '    on && "active:scale-[0.97]",',
      "  )}",
      "/>;",
      'const b = <span className="active:scale-95" />;',
    ].join("\n");
    expect(snapping(src)).toEqual([2]);
  });
});
