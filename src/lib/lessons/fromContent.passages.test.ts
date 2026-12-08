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
 * A FLAGGED PASSAGE IS NOW MARKED AND NAMED (Lydia, 8 Dec, M26, her rulings
 * §20): each marked section carries `checkedBeforeRelease` to the player,
 * which says "Checked and released." on it, and the lesson carries how many
 * passages were released, `checkedParts`, for the naming line. The category
 * never comes with them: nothing invites a learner to guess which rule it was.
 *
 * A REFUSED PASSAGE STILL PLAYS AS THE SERVER'S LINE ONLY (M27 a). Lydia
 * placed the self-harm message, and her words for the other refusals, where
 * the section would have been (M27 b, c). But nothing on a section says which
 * passage it holds: the held sections carry no mark, and the passages carry
 * pages, which no section does. Matching the two by order would be the app
 * working out what the server never said, so the message reaches no screen
 * until the server marks its section (raised to the Hub, 8 Dec).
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

  it("marks the flagged passage's section, and no other, for the player (M26)", () => {
    expect(lesson.segments[0].checkedBeforeRelease).toBe(true);
    expect(lesson.segments[1]).not.toHaveProperty("checkedBeforeRelease");
  });

  it("says how many passages were released, for the naming line (M26)", () => {
    expect(lesson.checkedParts).toBe(1);

    const two = lessonFromContent({
      ...DETAIL,
      flaggedPassages: [
        { pages: [1], category: "violence" },
        { pages: [4], category: "violence" },
      ],
    } as LessonDetailResponse)!;
    expect(two.checkedParts).toBe(2);
  });

  it("names nothing for a lesson the check released whole", () => {
    const clean = lessonFromContent({
      ...DETAIL,
      segments: [segment({ id: "seg-1", sequenceOrder: 1, body: "Okonkwo." })],
      flaggedPassages: undefined,
      refusedPassages: undefined,
    } as unknown as LessonDetailResponse)!;

    expect(clean).not.toHaveProperty("checkedParts");
    expect(clean.segments[0]).not.toHaveProperty("checkedBeforeRelease");
  });

  it("carries no category, and no refused passage's message, to the screen", () => {
    const shown = JSON.stringify(lesson);

    // The lesson itself is all there, so what is missing is missing.
    expect(shown).toContain("Okonkwo was well known");
    expect(shown).toContain(HELD);
    expect(shown).not.toContain("safetyFlagged");
    expect(shown).not.toContain("refusedPassages");
    expect(shown).not.toContain("violence");
    expect(shown).not.toContain("self_harm");
    expect(shown).not.toContain("Nevo can't teach this one");
  });
});
