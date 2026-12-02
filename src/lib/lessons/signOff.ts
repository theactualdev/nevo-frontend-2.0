import { lessonsApi } from "@/lib/api/lessons";

/**
 * ASSIGN WAITS FOR THE LESSON-WIDE SIGN-OFF (Lydia, 25 Oct): "Assigning a
 * lesson whose media and checks have not been approved puts unreviewed content
 * in front of children, which is the thing all of this exists to prevent."
 *
 * The sign-off is the server's `reviewComplete` on `GET /lessons/{id}/review`,
 * and it is only there. The library list carries no such field, so the two
 * doors that pick a lesson from the list - the assign wizard and the
 * recommend sheet - ask the review of each lesson they are about to send,
 * and only those.
 *
 * Only a lesson the server says is NOT signed off is held. A review that could
 * not be read holds nothing: refusing a teacher over our own outage is worse
 * than letting the server refuse with a reason, the rule the lesson page
 * already keeps.
 */
export async function awaitingSignOff(lessonIds: string[]): Promise<Set<string>> {
  const answers = await Promise.all(
    lessonIds.map((id) =>
      Promise.resolve()
        .then(() => lessonsApi.review(id))
        .then((review) => (review.reviewComplete === false ? id : null))
        .catch(() => null),
    ),
  );
  return new Set(answers.filter((id): id is string => id !== null));
}

/**
 * Under a list that leaves out lessons nobody has signed off. Since Teslim's
 * 294584b the library says which they are (`reviewComplete`), so the doors
 * that send a lesson leave them off, as they do lessons still being read.
 */
export const UNREVIEWED_LEFT_OFF =
  "Lessons you haven’t finished reviewing aren’t listed here. Review them from your library first.";

/** Where a lesson is reviewed (C07k). */
export const reviewHrefFor = (lessonId: string) =>
  `/teacher/lessons/${lessonId}/review`;

/** The line under an Assign that waits on the review and nothing else. */
export const REVIEW_TO_ASSIGN = "Review this lesson to assign it.";

/**
 * THE REASONLESS REFUSAL (Lydia, 11 Nov, item 7): a 409 `lesson_not_approved`
 * that carries no sentence of the server's. It said "This lesson still has
 * sections waiting for you, so it cannot go to students yet." - but what waits
 * is review steps, not sections (raised 9 Nov).
 */
export const REVIEW_STEPS_LEFT =
  "This lesson still has review steps to finish, so it cannot go to your class yet.";

/**
 * THE SAME REFUSAL OVER SEVERAL LESSONS (Lydia, 16 Nov): "{n} of these lessons
 * still have review steps to finish, so they cannot go to your class yet." The
 * count is the server's - the 409 lists each lesson it held back (`lessons`,
 * `product_common.py`). One of several reads in the singular of her sentence.
 */
export function reviewStepsLeftOf(n: number): string {
  return (
    new Map([[1, "1 of these lessons still has review steps to finish, so it cannot go to your class yet."]]).get(n) ??
    `${n} of these lessons still have review steps to finish, so they cannot go to your class yet.`
  );
}

/**
 * Several lessons, where the 409 did not list them (an older deployment): no
 * count to give, so no number is made up. Ours, built from her singular; a
 * refusal means at least one is held, so "one of these" is true.
 */
export const REVIEW_STEPS_LEFT_SEVERAL =
  "One of these lessons still has review steps to finish, so it cannot go to your class yet. Open it from your Library and check it.";

/**
 * SCRUM-319: a refused Assign names the step that holds it, and goes back to
 * it. The words are the server's own (`REVIEW_STEP_NAMES`, backend b74b5e8),
 * so the console and the 409's message call each step the same thing; the
 * numbers are C07k's five steps.
 */
const STEP_WORDS: Record<string, string> = {
  media: "pictures",
  key_points: "key points",
  checks: "checks",
  guided_steps: "guided steps",
  calculation_parts: "calculation parts",
  rewrites: "rewrites",
};
const STEP_NUMBER: Record<string, number> = {
  media: 1,
  key_points: 2,
  checks: 3,
  guided_steps: 3,
  calculation_parts: 3,
  rewrites: 4,
};

/**
 * C06b's "Checks and levels" (7 Nov, 928cf30): the review's checks step,
 * where each check's answer and its level are read (audit 30 Nov,
 * tl-c06b-03). The step C24 draws as its own screen.
 */
export const checksStepHrefFor = (lessonId: string) =>
  `${reviewHrefFor(lessonId)}?step=${STEP_NUMBER.checks}`;

const listed = (parts: string[]) =>
  parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

export interface AssignRefusal {
  /** What holds it, by step - or null where the server named no step. */
  line: string | null;
  /** Back to the first step that holds it, in review order. */
  href: string;
  /** "Go to the checks", or the review itself when no step is named. */
  label: string;
  /**
   * C06b's own notice (7 Nov), where it is true: see `assignRefusal`. Null
   * everywhere else, and `line` stands.
   */
  notice: { heading: string; line: string } | null;
}

/**
 * C06b's three refused states, one per step the frame draws: the pictures,
 * the checks and the rewrites.
 */
const NOTICE_STEPS: Record<string, string> = {
  media: "pictures",
  checks: "checks",
  rewrites: "rewrites",
};

/** C06b's line under the notice's heading, word for word. */
export const LAST_STEP_LEFT =
  "That is the last step left before this can go to a class. Nothing reaches your students until you have been through it.";

/**
 * WHEN C06b'S NOTICE IS TRUE. Its line says the named step "is the last step
 * left", and the server's `outstandingReviewSteps` is EVERY step still
 * holding the lesson (backend product_common.py) - so the notice is drawn
 * only where that list has exactly one entry, and it is one of the three the
 * frame draws. The RAW list is counted, before anything this client cannot
 * name is set aside: a lesson held for the checks AND a safety review
 * (`safety_hold`) has two steps left, not one.
 */
export function assignRefusal(lessonId: string, steps: string[] | null | undefined): AssignRefusal {
  const all = [...new Set(steps ?? [])];
  const known = all.filter((s) => STEP_WORDS[s]).sort((a, b) => STEP_NUMBER[a] - STEP_NUMBER[b]);
  if (known.length === 0) {
    return { line: null, href: reviewHrefFor(lessonId), label: "Review in five steps", notice: null };
  }
  const first = known[0];
  const only = all.length === 1 ? NOTICE_STEPS[all[0]] : undefined;
  return {
    line: `It can${"’"}t be assigned until its review is done: ${listed(known.map((s) => STEP_WORDS[s]))} still to sign off.`,
    href: `${reviewHrefFor(lessonId)}?step=${STEP_NUMBER[first]}`,
    label: `Go to the ${STEP_WORDS[first]}`,
    notice: only ? { heading: `The ${only} are still waiting for you`, line: LAST_STEP_LEFT } : null,
  };
}

/**
 * The rest of the wizard's sentence after the lessons' names: "Photosynthesis
 * isn’t reviewed yet...", "Photosynthesis and Osmosis aren’t...".
 */
export function notReviewedTail(count: number): string {
  return count === 1
    ? " isn’t reviewed yet, so it can’t be assigned. Review it first, or untick it."
    : " aren’t reviewed yet, so they can’t be assigned. Review them first, or untick them.";
}
