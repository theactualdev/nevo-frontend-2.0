import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * THE CONTRAST FLOOR ON /me (Lydia, 6 Dec; the design handover, section 4).
 * Text on /me reads at or above:
 *
 *  - near-black 0.68, on cream and cream-elevated, the grounds /me sets its
 *    text on (on cream-inset it would be 0.72);
 *  - navy 0.79;
 *  - cream on navy 0.63;
 *  - Violet-Ink at full opacity only;
 *  - Soft Violet never, and Violet Light never, which is Soft Violet at an
 *    alpha. Behind any variant: a placeholder is text too.
 *
 * Raise the alpha only, never the hue. Icons and genuinely disabled controls
 * sit outside the floor, so a `disabled:` class is not read here, and nor is
 * the class of an element marked `aria-hidden`, which is how an icon is known:
 * by its marking, not by its file. Only that element's own class: what it
 * holds is read as usual, so an icon inside a hidden wrapper carries its own
 * mark.
 *
 * Ten near-black lines were under it when it was ruled, across four lanes'
 * screens. This reads every /me source file, so the next screen cannot ship
 * under it either. It reads the code, not its comments: every string in it,
 * which is where Tailwind finds classes too.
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

/**
 * `text-nevo-<colour>`, with any variants in front of it and its alpha if it
 * has one. The whole class: `text-nevo-violet` is not the start of
 * `text-nevo-violet-text`, nor `text-nevo-cream` of `text-nevo-cream-elevated`.
 */
const TEXT =
  /((?:[\w-]+:)*)text-nevo-(near-black|navy|cream|violet-text|violet)(?:\/(\d+|\[\d*\.?\d+\]))?(?![\w/-])/g;

/** `/60` or `/[0.6]`, in hundredths. */
function hundredths(alpha: string): number {
  const bracketed = /^\[(\d*\.?\d+)\]$/.exec(alpha);
  return bracketed ? Math.round(Number(bracketed[1]) * 100) : Number(alpha);
}

/** Why one class is under the floor, or null. */
function why(variants: string, colour: string, alpha: string | undefined): string | null {
  if (variants.split(":").includes("disabled")) return null;
  if (colour === "violet") {
    return alpha === undefined ? "Soft Violet is never text" : "Violet Light is never text";
  }
  if (alpha === undefined) return null;
  if (colour === "violet-text") return "Violet-Ink is full opacity only";
  return hundredths(alpha) < FLOOR[colour] ? `under ${FLOOR[colour]}` : null;
}

/** `aria-hidden`, `aria-hidden="true"` or `aria-hidden={true}`: an icon's mark. */
function marksHidden(attribute: ts.JsxAttributeLike): boolean {
  if (!ts.isJsxAttribute(attribute) || !ts.isIdentifier(attribute.name)) return false;
  if (attribute.name.text !== "aria-hidden") return false;
  const value = attribute.initializer;
  if (value === undefined) return true;
  if (ts.isStringLiteral(value)) return value.text === "true";
  const expression = ts.isJsxExpression(value) ? value.expression : undefined;
  if (expression === undefined) return false;
  return (
    expression.kind === ts.SyntaxKind.TrueKeyword ||
    (ts.isStringLiteral(expression) && expression.text === "true")
  );
}

/**
 * Whether `node` is in the attributes of an element marked `aria-hidden`:
 * that element's own class. In its children it is not.
 */
function onHiddenElement(node: ts.Node): boolean {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isJsxAttributes(at)) return at.properties.some(marksHidden);
    if (ts.isJsxElement(at) || ts.isJsxFragment(at)) return false;
  }
  return false;
}

/**
 * Every class in `source` under the floor, as `<where>:<line> <class>: <why>`.
 * Every string is read: a string literal, and each piece of a template.
 */
function scan(source: string, where: string): string[] {
  const kind = where.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.TSX;
  const file = ts.createSourceFile(where, source, ts.ScriptTarget.Latest, true, kind);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) && !onHiddenElement(node)) {
      for (const match of node.text.matchAll(TEXT)) {
        const [name, variants, colour, alpha] = match;
        const reason = why(variants, colour, alpha);
        if (reason === null) continue;
        // The string's text starts one past its opening quote, backtick or brace.
        const at = node.getStart(file) + 1 + (match.index ?? 0);
        const line = file.getLineAndCharacterOfPosition(at).line + 1;
        found.push(`${where}:${line} ${name}: ${reason}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("/me's text", () => {
  it("reads at or above the contrast floor", () => {
    const found = ROOTS.flatMap(sources).flatMap((file) =>
      scan(readFileSync(file, "utf8"), relative(process.cwd(), file).replaceAll("\\", "/")),
    );
    expect(found).toEqual([]);
  });

  it("reads a class the way Tailwind does", () => {
    const at = (source: string) => scan(source, "here");
    expect(at('a = "text-nevo-near-black/60"')).toEqual(["here:1 text-nevo-near-black/60: under 68"]);
    expect(at('a = "text-nevo-near-black/[0.6]"')).toHaveLength(1);
    expect(at('a = "hover:text-nevo-navy/70"')).toEqual(["here:1 hover:text-nevo-navy/70: under 79"]);
    expect(at('a = "text-nevo-cream/63 text-nevo-navy/79 text-nevo-near-black/68"')).toEqual([]);
    expect(at('a = "text-nevo-violet-text/80"')).toHaveLength(1);
    // A disabled control is outside the floor; a sibling surface colour is not text.
    expect(at('a = "disabled:text-nevo-near-black/40 text-nevo-cream-elevated/50"')).toEqual([]);
  });
});

describe("the floor's rules, one by one", () => {
  const at = (source: string) => scan(source, "here");

  it("fails Soft Violet as text, at full opacity", () => {
    expect(at('a = "text-nevo-violet"')).toEqual([
      "here:1 text-nevo-violet: Soft Violet is never text",
    ]);
  });

  it("fails Violet Light as text, which is Soft Violet at an alpha", () => {
    expect(at('a = "text-nevo-violet/60"')).toEqual([
      "here:1 text-nevo-violet/60: Violet Light is never text",
    ]);
    expect(at('a = "text-nevo-violet/[0.6]"')).toHaveLength(1);
  });

  it("fails it behind any variant, a placeholder's included", () => {
    for (const name of [
      "placeholder:text-nevo-violet/60",
      "placeholder:text-nevo-violet",
      "hover:text-nevo-violet",
      "md:text-nevo-violet",
      "md:hover:text-nevo-violet/80",
      "group-hover:text-nevo-violet",
    ]) {
      expect(at(`a = "${name}"`)).toEqual([expect.stringContaining(`here:1 ${name}: `)]);
    }
  });

  it("leaves Violet-Ink at full opacity, and Soft Violet that is not text", () => {
    expect(
      at('a = "text-nevo-violet-text border-nevo-violet bg-nevo-violet/16 decoration-nevo-violet"'),
    ).toEqual([]);
  });

  it("leaves a disabled control's Soft Violet, as it leaves its near-black", () => {
    expect(at('a = "disabled:text-nevo-violet/40 disabled:text-nevo-near-black/40"')).toEqual([]);
  });

  it("leaves an element marked aria-hidden, whatever colour it takes", () => {
    expect(at('x = <span aria-hidden="true" className="pb-2 text-nevo-violet" />')).toEqual([]);
    expect(at('x = <span aria-hidden className={cn("pb-2", "text-nevo-violet/60")} />')).toEqual([]);
    expect(at('x = <svg\n  className="text-nevo-near-black/40"\n  aria-hidden={true}\n/>')).toEqual([]);
  });

  it("reads an element not marked, one marked false, and what a marked one holds", () => {
    expect(at('x = <span className="text-nevo-violet" />')).toHaveLength(1);
    expect(at('x = <span aria-hidden="false" className="text-nevo-violet" />')).toHaveLength(1);
    expect(at('x = <span aria-hidden={false} className="text-nevo-violet" />')).toHaveLength(1);
    expect(at('x = <span aria-hidden><b className="text-nevo-violet">Hi</b></span>')).toEqual([
      "here:1 text-nevo-violet: Soft Violet is never text",
    ]);
  });

  it("reads the code, not its comments, and names the line a class is on", () => {
    expect(at("// text-nevo-violet\n/* text-nevo-near-black/10 */ a = 1")).toEqual([]);
    expect(at('a = 1\nb = cn(\n  "p-2",\n  "text-nevo-violet",\n)')).toEqual([
      "here:4 text-nevo-violet: Soft Violet is never text",
    ]);
  });
});
