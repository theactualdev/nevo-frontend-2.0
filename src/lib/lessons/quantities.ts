/**
 * THE NUMERICAL ACCOMMODATION'S QUANTITIES (Lydia, 8 Dec, L135 a): dots drawn
 * just before each small number, "a quantity before the numeral", wherever it
 * appears - a section's text, a check's question, a calculation step's prompt.
 *
 * THE NUMBERS ARE THE SERVER'S (S47, backend 934d0c7, live since 1 Dec). Each
 * of those texts arrives with its `numerals`: the value, the text as written,
 * where it sits (offsets, end exclusive), and `quantifiable`, the server's
 * line for small enough to draw (a whole number from 1 to 20). Nothing here
 * finds a number in a text or sets a limit of its own (rules 3 and 5): a
 * number the server did not mark, or marked as too large, gets no dots.
 *
 * A TEXT ON SCREEN IS NOT ALWAYS THE TEXT THE SERVER MARKED. A section's body
 * is drawn as its chunks, its groups or its paragraphs, each a piece of it;
 * a rewrite (Simplify, Expand) is another text the server marked nothing in.
 * So a mark is placed in a text on screen only where that text is the marked
 * one, or sits in it exactly once, and the mark's own text is found where it
 * says. Anything that does not line up draws no dots, never dots in the
 * wrong place.
 */

/** A number the server marked as small enough to draw, where it sits. */
export interface QuantityMark {
  value: number;
  /** As written, e.g. "12". */
  text: string;
  /** Offsets in the text it was marked in, end exclusive. */
  start: number;
  end: number;
}

/** Where dots go in a text on screen: before `at`, `count` of them. */
export interface QuantityPlace {
  at: number;
  end: number;
  count: number;
}

interface NumeralPayload {
  value?: unknown;
  text?: unknown;
  start?: unknown;
  end?: unknown;
  quantifiable?: unknown;
}

const wholeAndPositive = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n > 0;

/**
 * The server's numerals as marks: those it calls `quantifiable` alone, and
 * only a whole count of things (dots cannot draw 2.5 of anything, whatever
 * a mark claims). Absent where none are left.
 */
export function quantityMarks(numerals: unknown): QuantityMark[] | undefined {
  if (!Array.isArray(numerals)) return undefined;
  const marks = (numerals as NumeralPayload[])
    .filter(
      (n) =>
        n?.quantifiable === true &&
        wholeAndPositive(n.value) &&
        typeof n.text === "string" &&
        typeof n.start === "number" &&
        typeof n.end === "number",
    )
    .map((n) => ({
      value: n.value as number,
      text: n.text as string,
      start: n.start as number,
      end: n.end as number,
    }));
  return marks.length > 0 ? marks : undefined;
}

/**
 * Where the dots go in `shown`, a text on screen, given `source`, the text
 * the server marked, and its marks. `shown` is the source itself, or a piece
 * that sits in it exactly once; otherwise nothing is placed.
 */
export function placeQuantities(
  shown: string,
  source: string,
  marks: readonly QuantityMark[],
): QuantityPlace[] {
  if (!shown) return [];
  let offset = 0;
  if (shown !== source) {
    offset = source.indexOf(shown);
    if (offset < 0 || source.indexOf(shown, offset + 1) >= 0) return [];
  }
  const ends = offset + shown.length;
  return marks
    .filter(
      (m) =>
        m.start >= offset &&
        m.end <= ends &&
        source.slice(m.start, m.end) === m.text,
    )
    .sort((a, b) => a.start - b.start)
    .map((m) => ({ at: m.start - offset, end: m.end - offset, count: m.value }));
}
