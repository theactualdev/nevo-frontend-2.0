import { describe, expect, it } from "vitest";
import {
  ME_UPLOAD_STAGES,
  ME_UPLOAD_WORDS,
  said,
  uploadIsRuled,
  type MeUploadWords,
} from "./uploadWords";

/**
 * LYDIA'S WORDS (8 Dec, M10, her rulings section 15), pinned: this file fails
 * the day a word changes, on purpose - whoever changes one updates it with
 * her ruling, and nobody changes one by accident.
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
  resumed: null,
  card: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

/** What the flow cannot work without, and nothing else. */
const FLOW: MeUploadWords = {
  ...NONE,
  entry: "E",
  choose: "C",
  send: "S",
  ready: "R",
  stages: Object.fromEntries(ME_UPLOAD_STAGES.map((stage) => [stage, stage.toUpperCase()])),
};

describe("the upload's words", () => {
  it("are Lydia's, verbatim", () => {
    expect(ME_UPLOAD_WORDS).toEqual({
      entry: "Add a lesson",
      heading: "Add a lesson",
      choose: "Choose a file",
      types: null,
      subject: "Subject (optional)",
      send: "Prepare this lesson",
      preparing: null,
      stages: {
        receiving_file: "Receiving your file.",
        reading_document: "Reading your lesson.",
        finding_sections: "Working out the parts.",
        preparing_adaptations: "Getting it ready for you.",
        ready_to_assign: "Your lesson is ready.",
      },
      ready: "Your lesson is ready.",
      resumed: "Still being prepared. You can leave this page.",
      card: "Being prepared",
      couldNotPrepare: null,
      unreachable: null,
      askAgain: "Try this file again",
      again: "Choose another file",
    });
  });

  it("let the flow be reached", () => {
    expect(uploadIsRuled(ME_UPLOAD_WORDS)).toBe(true);
  });

  it("never say the teacher's 'ready to assign' to a learner", () => {
    // The words, not the server's stage names they are keyed by.
    const { stages, ...slots } = ME_UPLOAD_WORDS;
    const words = [...Object.values(slots), ...Object.values(stages)].filter(Boolean);
    expect(words.length).toBeGreaterThan(10);
    expect(words.join(" ")).not.toMatch(/assign/i);
  });

  it("hold the could-not-prepare sentence until a way to reach us is open (M31)", () => {
    expect(ME_UPLOAD_WORDS.couldNotPrepare).toBeNull();
  });

  it("say no number", () => {
    expect(JSON.stringify(ME_UPLOAD_WORDS)).not.toMatch(/\d/);
  });
});

describe("uploadIsRuled", () => {
  it("is true once the entry, the file control, Send, the ready line and every stage are worded", () => {
    expect(uploadIsRuled(FLOW)).toBe(true);
  });

  it.each(["entry", "choose", "send", "ready"] as const)(
    "is false while %s is unworded, or worded blank",
    (slot) => {
      expect(uploadIsRuled({ ...FLOW, [slot]: null })).toBe(false);
      expect(uploadIsRuled({ ...FLOW, [slot]: "  " })).toBe(false);
    },
  );

  it.each(ME_UPLOAD_STAGES.map((stage) => [stage]))(
    "is false while the %s stage is unworded, or worded blank",
    (stage) => {
      expect(uploadIsRuled({ ...FLOW, stages: { ...FLOW.stages, [stage]: null } })).toBe(false);
      expect(uploadIsRuled({ ...FLOW, stages: { ...FLOW.stages, [stage]: " " } })).toBe(false);
    },
  );

  it("is false with nothing worded", () => {
    expect(uploadIsRuled(NONE)).toBe(false);
  });

  it("does not wait on the slots a screen can go without", () => {
    expect(uploadIsRuled({ ...FLOW, heading: null, types: null, subject: null, preparing: null })).toBe(true);
  });

  it("names the five stages the server sends, in its order", () => {
    expect(ME_UPLOAD_STAGES).toEqual([
      "receiving_file",
      "reading_document",
      "finding_sections",
      "preparing_adaptations",
      "ready_to_assign",
    ]);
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
