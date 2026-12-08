import { describe, expect, it } from "vitest";
import { placeQuantities, quantityMarks } from "./quantities";

/**
 * THE NUMERICAL ACCOMMODATION'S DOTS, PLACED FROM THE SERVER'S NUMBERS
 * (Lydia, 8 Dec, L135 a; backend S47, 934d0c7). The server marks every
 * number in a section's text and in check and step prompts: its value, its
 * text as written, where it sits, and whether it is small enough to draw as
 * a quantity (`quantifiable`, a whole number from 1 to 20). The app finds no
 * number itself and sets no limit of its own: it places dots where the
 * server's marks sit in the text on screen, and draws nothing where the text
 * on screen does not line up with the text the server marked.
 */

const SOURCE = "Ada has 3 apples and buys 12 more, then 1,500 grams at 2.5 kg.";
const NUMERALS = [
  { value: 3, text: "3", start: 8, end: 9, quantifiable: true },
  { value: 12, text: "12", start: 26, end: 28, quantifiable: true },
  { value: 1500, text: "1,500", start: 40, end: 45, quantifiable: false },
  { value: 2.5, text: "2.5", start: 55, end: 58, quantifiable: false },
];

describe("the server's numbers, as marks", () => {
  it("keeps the ones the server says can be drawn, and no others", () => {
    expect(quantityMarks(NUMERALS)).toEqual([
      { value: 3, text: "3", start: 8, end: 9 },
      { value: 12, text: "12", start: 26, end: 28 },
    ]);
  });

  it("is nothing where the server sent none, or none that can be drawn", () => {
    expect(quantityMarks(undefined)).toBeUndefined();
    expect(quantityMarks([])).toBeUndefined();
    expect(quantityMarks([NUMERALS[2]])).toBeUndefined();
  });

  it("drops a mark that is not a whole count, whatever it claims", () => {
    expect(
      quantityMarks([{ value: 2.5, text: "2.5", start: 0, end: 3, quantifiable: true }]),
    ).toBeUndefined();
  });
});

describe("placing them in the text on screen", () => {
  const marks = quantityMarks(NUMERALS)!;

  it("places each where it sits, in the text the server marked", () => {
    expect(placeQuantities(SOURCE, SOURCE, marks)).toEqual([
      { at: 8, end: 9, count: 3 },
      { at: 26, end: 28, count: 12 },
    ]);
  });

  it("places them in a piece of that text, a chunk or a paragraph, where it sits", () => {
    const piece = "buys 12 more, then";
    expect(placeQuantities(piece, SOURCE, marks)).toEqual([{ at: 5, end: 7, count: 12 }]);
  });

  it("places nothing in a text the server did not mark, such as a rewrite", () => {
    expect(placeQuantities("Ada buys 12 more apples.", SOURCE, marks)).toEqual([]);
  });

  it("places nothing in a piece that sits in the text twice: which one is unknown", () => {
    const twice = "Take 3 away. Take 3 away.";
    const both = quantityMarks([
      { value: 3, text: "3", start: 5, end: 6, quantifiable: true },
      { value: 3, text: "3", start: 18, end: 19, quantifiable: true },
    ])!;
    expect(placeQuantities("Take 3 away.", twice, both)).toEqual([]);
  });

  it("places nothing for a mark whose text is not where it says", () => {
    const off = [{ value: 3, text: "3", start: 9, end: 10 }];
    expect(placeQuantities(SOURCE, SOURCE, off)).toEqual([]);
  });
});
