import { describe, expect, it } from "vitest";
import { countWords, countWordsOpening } from "./countWords";

describe("countWords", () => {
  it("spells the frames' own numbers the frames' way", () => {
    expect(countWords(3)).toBe("three");
    expect(countWords(12)).toBe("twelve");
    expect(countWords(25)).toBe("twenty five");
  });

  it("spells every whole number to 99, with no hyphen", () => {
    expect(countWords(0)).toBe("zero");
    expect(countWords(19)).toBe("nineteen");
    expect(countWords(20)).toBe("twenty");
    expect(countWords(21)).toBe("twenty one");
    expect(countWords(40)).toBe("forty");
    expect(countWords(90)).toBe("ninety");
    expect(countWords(99)).toBe("ninety nine");
    for (let n = 0; n <= 99; n++) expect(countWords(n)).not.toMatch(/-|\d|undefined/);
  });

  it("has no reading for anything else, never a digit", () => {
    expect(countWords(100)).toBeNull();
    expect(countWords(-1)).toBeNull();
    expect(countWords(2.5)).toBeNull();
    expect(countWords(Number.NaN)).toBeNull();
    expect(countWords("25")).toBeNull();
    expect(countWords(null)).toBeNull();
    expect(countWords(undefined)).toBeNull();
  });
});

describe("countWordsOpening", () => {
  it("opens a sentence", () => {
    expect(countWordsOpening(25)).toBe("Twenty five");
    expect(countWordsOpening(3)).toBe("Three");
  });

  it("is null where countWords is", () => {
    expect(countWordsOpening(100)).toBeNull();
    expect(countWordsOpening(undefined)).toBeNull();
  });
});
