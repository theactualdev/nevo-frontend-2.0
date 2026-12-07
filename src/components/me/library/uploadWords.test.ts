import { describe, expect, it } from "vitest";
import { ME_UPLOAD_WORDS, said, uploadIsRuled, type MeUploadWords } from "./uploadWords";

/**
 * THE HOLD (the Hub, 5 Dec): /me's upload says nothing until Lydia words it
 * (ME-D1, ME-C5). This file fails the day a word goes in - on purpose: whoever
 * fills a slot updates it with her ruling, and nobody fills one by accident.
 */

const NONE: MeUploadWords = {
  entry: null,
  heading: null,
  choose: null,
  types: null,
  subject: null,
  send: null,
  preparing: null,
  stages: {},
  ready: null,
  open: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

/** The five the flow cannot work without, and nothing else. */
const FLOW = { ...NONE, entry: "E", choose: "C", send: "S", preparing: "P", open: "O" };

describe("the upload's words", () => {
  it("are every one of them unruled today", () => {
    expect(ME_UPLOAD_WORDS).toEqual(NONE);
  });

  it("do not let the flow be reached as they stand", () => {
    expect(uploadIsRuled(ME_UPLOAD_WORDS)).toBe(false);
  });
});

describe("uploadIsRuled", () => {
  it("is true once the entry, the file control, Send, the preparing line and Open are worded", () => {
    expect(uploadIsRuled(FLOW)).toBe(true);
  });

  it.each(["entry", "choose", "send", "preparing", "open"] as const)(
    "is false while %s is unworded, or worded blank",
    (slot) => {
      expect(uploadIsRuled({ ...FLOW, [slot]: null })).toBe(false);
      expect(uploadIsRuled({ ...FLOW, [slot]: "  " })).toBe(false);
    },
  );

  it("does not wait on the slots a screen can go without", () => {
    expect(
      uploadIsRuled({ ...FLOW, heading: null, types: null, subject: null, ready: null }),
    ).toBe(true);
  });
});

describe("said", () => {
  it("is a word only when there is something in it", () => {
    expect(said("Upload")).toBe(true);
    expect(said(null)).toBe(false);
    expect(said(undefined)).toBe(false);
    expect(said("")).toBe(false);
    expect(said(" \n ")).toBe(false);
  });
});
