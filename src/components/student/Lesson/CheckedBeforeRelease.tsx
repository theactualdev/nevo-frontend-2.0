/**
 * A FLAGGED PASSAGE OF A /ME LEARNER'S OWN UPLOAD (Lydia, 8 Dec, M26, her
 * rulings §20). The safety check flagged it and the server released it
 * (ruling A, 24 Nov): the learner uploaded their own material, so it plays.
 *
 * Her words, verbatim: the mark on the section where it is, and the naming
 * line beneath the lesson. "No message, no interruption, and nothing that
 * invites the learner to guess which rule was involved" - so neither is an
 * alert or a status, neither can be pressed, and the category the server
 * sends is never read.
 *
 * No frame draws either line yet. Both take the quiet ink the teacher's note
 * signs with, at the 6 Dec floor on cream (0.68).
 */

export const CHECKED_SECTION = "Checked and released.";
export const CHECKED_LESSON =
  "One part of this lesson was checked before release.";

const QUIET = "text-[12.5px] leading-[1.5] text-nevo-near-black/68";

/** The mark on a released section, above its own words. */
export function CheckedSectionMark() {
  return <p className={`mb-4 ${QUIET}`}>{CHECKED_SECTION}</p>;
}

/**
 * The naming line beneath the lesson, for a lesson with ONE released
 * passage: "One part" is not true of two, and Lydia has no words for more
 * yet, so `parts` other than one names nothing (the marks still show).
 */
export function CheckedLessonLine({ parts }: { parts: number | undefined }) {
  if (parts !== 1) return null;
  return <p className={`mb-4 ${QUIET}`}>{CHECKED_LESSON}</p>;
}
