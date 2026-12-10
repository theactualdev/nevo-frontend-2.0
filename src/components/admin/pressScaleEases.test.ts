import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A PRESS THAT SCALES EASES (Hub, 9 Dec). Tailwind 4's `active:scale-*` sets
 * the CSS `scale` property, not `transform`. `transition`, `transition-all`
 * and `transition-transform` name it (4.3: "transform, translate, scale,
 * rotate"); an arbitrary `transition-[filter,transform]` does not, so the
 * press snaps in and out. Every class list in the admin and parent consoles
 * that scales on a press carries a transition that names `scale`.
 *
 * A class list is a string literal, or every literal inside the `cn(...)` it
 * sits in, so a multi-line list is read whole.
 */

const ROOTS = ["src/components/admin", "src/components/parent", "src/app/admin", "src/app/parent"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const LITERAL = /"[^"\n]*"|'[^'\n]*'|`[^`]*`/g;

/** The span of the innermost call around `at`, or the literal alone. */
function enclosingCall(text: string, at: number, end: number): string {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const c = text[i];
    if (c === ")") depth++;
    else if (c === "(") {
      if (depth === 0) {
        let d = 0;
        for (let j = i; j < text.length; j++) {
          if (text[j] === "(") d++;
          else if (text[j] === ")" && --d === 0) return text.slice(i, j + 1);
        }
        return text.slice(at, end);
      }
      depth--;
    } else if (c === ";" || c === "{" || c === "}") break;
  }
  return text.slice(at, end);
}

const transitions = (list: string) =>
  list
    .split(/[\s"'`()]+/)
    .map((t) => t.split(":").pop() ?? t)
    .filter((t) => /^transition(-|$)/.test(t) && !/^transition-(duration|delay|timing)/.test(t));

const coversScale = (t: string) =>
  t === "transition" ||
  t === "transition-all" ||
  t === "transition-transform" ||
  (/^transition-\[/.test(t) && /\b(scale|all)\b/.test(t));

describe("a press that scales eases, in admin and parent", () => {
  const presses = ROOTS.flatMap((root) =>
    sources(root).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return Array.from(text.matchAll(LITERAL))
        .filter((m) => /(^|[\s:])active:scale/.test(m[0]))
        .map((m) => {
          const own = transitions(m[0]);
          const list = own.length ? own : transitions(enclosingCall(text, m.index!, m.index! + m[0].length));
          const line = text.slice(0, m.index).split("\n").length;
          return { where: `${relative(".", file).replaceAll("\\", "/")}:${line}`, list };
        });
    }),
  );

  it("finds the presses it guards", () => {
    expect(presses.length).toBeGreaterThan(0);
  });

  it("gives every one a transition that names scale", () => {
    const snapping = presses
      .filter((p) => p.list.length === 0 || !p.list.some(coversScale))
      .map((p) => `${p.where} ${p.list.join(" ") || "(no transition)"}`);
    expect(snapping).toEqual([]);
  });
});
