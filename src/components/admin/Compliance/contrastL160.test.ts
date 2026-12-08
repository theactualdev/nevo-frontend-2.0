import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * L160 (Lydia, 8 Dec), carried to D22: the "Not verified here" chip on
 * Compliance is Violet-Ink at full opacity on Cream Panel, as C07k's review
 * chips are. On the violet tint it had (violet at 22% over the cream-elevated
 * card) Violet-Ink measured 4.28:1, under the 4.5:1 small text needs.
 *
 * Read from the source, as the teacher's contrastL160 test does, so a restyle
 * cannot put the old pair back unseen; and the new pair measured.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const CSS = read("src/app/globals.css");

/** The value `--color-nevo-<name>` is declared as, read from the stylesheet. */
function token(name: string): string {
  const m = new RegExp(`--color-nevo-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS);
  if (!m) throw new Error(`--color-nevo-${name} is not declared`);
  return m[1];
}

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function ratio(text: [number, number, number], ground: [number, number, number]): number {
  const [a, b] = [luminance(text), luminance(ground)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** `top` at `alpha` laid over `under`, as the browser composites a /NN tint. */
function over(top: string, alpha: number, under: string): [number, number, number] {
  const [t, u] = [channels(top), channels(under)];
  return [0, 1, 2].map((i) => t[i] * alpha + u[i] * (1 - alpha)) as [number, number, number];
}

describe("L160 on Compliance: the Not verified here chip", () => {
  it("draws Violet-Ink on Cream Panel, never on a violet tint", () => {
    const source = read("src/components/admin/Compliance/ComplianceView.tsx");

    expect(source).toContain('"bg-nevo-cream-inset text-nevo-violet-text"');
    expect(source).not.toMatch(/bg-nevo-violet\/\d+ text-nevo-violet-text/);
  });

  it("measures the new pair at 4.5:1 or more, and the one it replaces under", () => {
    const ink = channels(token("violet-text"));

    expect(ratio(ink, channels(token("cream-inset")))).toBeGreaterThanOrEqual(4.5);
    // The pair it replaces, so this measures what it says it does.
    expect(ratio(ink, over(token("violet"), 0.22, token("cream-elevated")))).toBeLessThan(4.5);
  });
});
