/**
 * A count in words, as Lydia's approved lines write one: "three", "twelve",
 * "twenty five" - two words, no hyphen, the frames' own spelling (54, 60).
 *
 * WHY: those lines state a number the server owns and says it will change
 * (M16, 8 Dec: "every number filled from what the server sends"). Spelling
 * the server's number keeps the frames' wording and stays true when it moves.
 *
 * Whole numbers from 0 to 99 only. Anything else has no reading here, so it
 * gives null, and a sentence that needs it is not drawn (rule 5) - never a
 * digit dropped into a sentence that spells its numbers.
 *
 * `spellCount` (SystemMessage) is the school's, capitalised and to twenty,
 * falling back to digits; this one never falls back.
 */

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function countWords(n: unknown): string | null {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 99) return null;
  if (n < 20) return ONES[n];
  const tens = TENS[Math.floor(n / 10)];
  const ones = n % 10;
  return ones ? `${tens} ${ONES[ones]}` : tens;
}

/** The same, opening a sentence: "Twenty five". */
export function countWordsOpening(n: unknown): string | null {
  const words = countWords(n);
  return words && words.charAt(0).toUpperCase() + words.slice(1);
}
