import { describe, expect, it } from "vitest";
import { lessonFromContent } from "./fromContent";
import type {
  LessonDetailResponse,
  LessonSegment as ContentSegment,
} from "@/lib/api/lessons";

/**
 * A /ME LEARNER'S OWN UPLOAD, AFTER THE SAFETY CHECK (Lydia, ruling A, 24
 * Nov; the server at e074d67, `_with_safety_passages`).
 *
 * What the server does, and so what arrives:
 *  - a FLAGGED passage is released: its sections come as any others, each
 *    marked `safetyFlagged`, and the lesson names it in `flaggedPassages`;
 *  - a HARD-REFUSED passage is held: each of its sections arrives as one text
 *    section whose body is the server's own line, and the lesson names it in
 *    `refusedPassages`, with Lydia's message where she wrote one (self-harm);
 *  - a refusal of Nevo's GENERATED text is neither: the learner's own text is
 *    released, and nothing of it is named.
 *
 * How a passage is named and a section marked (ME-C6), what a refusal says
 * outside self-harm (ME-C7), and where any of it sits (ME-D7) are not
 * decided. So none of it is drawn: the sections play as the server sent them,
 * and the names, marks and message reach no screen (rule 5).
 */

const HELD = "This section is held for safety review.";
const MESSAGE =
  "Nevo can't teach this one. The passage on page 2 tells a reader to harm themselves and keep it from an adult, and that isn't something Nevo will teach. If you think that's wrong, send it to us and we'll look at it.";

const segment = (over: Partial<ContentSegment>): ContentSegment =>
  ({
    segmentKey: "s",
    contentType: "explanatory_text",
    title: null,
    availableModalities: ["text"],
    comprehensionCheckpoints: [],
    textVariant: null,
    visualVariant: null,
    audioVariant: null,
    interactiveVariant: null,
    calculationVariant: null,
    depthVariants: null,
    needsReview: false,
    reviewReasons: [],
    ...over,
  }) as ContentSegment;

const DETAIL = {
  id: "lesson-1",
  title: "Things Fall Apart",
  confirmationSummary: null,
  segments: [
    segment({
      id: "seg-1",
      sequenceOrder: 1,
      body: "Okonkwo was well known throughout the nine villages.",
      safetyFlagged: true,
    }),
    // Its `safety_hold` reason is not in the review-reason enum, so the
    // response drops it (`renderable_review_reasons`): only the body says so.
    segment({
      id: "seg-2",
      sequenceOrder: 2,
      body: HELD,
      textVariant: { body: HELD } as ContentSegment["textVariant"],
    }),
  ],
  flaggedPassages: [{ pages: [1], category: "violence" }],
  refusedPassages: [{ pages: [2], category: "self_harm", message: MESSAGE }],
} as unknown as LessonDetailResponse;

describe("a /me lesson after the safety check (e074d67)", () => {
  const lesson = lessonFromContent(DETAIL)!;

  it("plays a flagged passage's section as any other: it was released", () => {
    expect(lesson.segments[0].text?.body.default).toBe(
      "Okonkwo was well known throughout the nine villages.",
    );
  });

  it("plays a refused passage's section as the server's own line, as sent", () => {
    expect(lesson.segments[1].text?.body.default).toBe(HELD);
    expect(lesson.segments[1].modalities).toEqual(["text"]);
  });

  it("carries no name, mark, category or message to the screen (ME-C6, ME-C7, ME-D7)", () => {
    const shown = JSON.stringify(lesson);

    // The lesson itself is all there, so what is missing is missing.
    expect(shown).toContain("Okonkwo was well known");
    expect(shown).toContain(HELD);
    expect(shown).not.toContain("safetyFlagged");
    expect(shown).not.toContain("Passages");
    expect(shown).not.toContain("violence");
    expect(shown).not.toContain("self_harm");
    expect(shown).not.toContain("Nevo can't teach this one");
  });
});
