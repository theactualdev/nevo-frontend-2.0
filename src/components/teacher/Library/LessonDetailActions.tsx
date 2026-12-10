"use client";

import Link from "next/link";
import { useState } from "react";
import { assignRefusal, REVIEW_TO_ASSIGN } from "@/lib/lessons/signOff";

/**
 * The line under an Assign that cannot go yet: what is left, from the
 * server's counts, or the one true thing when it cannot be itemised. Shared
 * with the upload finish screen so the two places Assign waits cannot drift.
 *
 * `awaitingReview` is the server's sign-off saying no. With nothing counted
 * left, that is the one thing holding the lesson, and "Still being checked."
 * would be a sentence about Nevo when it is the teacher's review that waits.
 */
/**
 * What is still to check, in the units the counts are: key points, and
 * SEGMENTS - `useSegmentReview`'s outstanding list is flagged segments, and
 * it said "1 section still to check" over one (Hub, 8 Nov). "Segment" is the
 * teacher-facing word for that unit ("3 sections · 7 segments").
 */
export function stillToCheck(
  keyPoints: number,
  segments: number,
  awaitingReview = false,
): string {
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  const left = [
    ...(keyPoints > 0 ? [plural(keyPoints, "key point", "key points")] : []),
    ...(segments > 0 ? [plural(segments, "segment", "segments")] : []),
  ].join(" and ");
  if (left) return `${left} still to check`;
  return awaitingReview ? REVIEW_TO_ASSIGN : "Still being checked.";
}

/**
 * Lesson-detail header actions (C06b).
 *
 * "Assign to a class" opens the C07i assignment takeover with this lesson
 * preselected. "Review variants" (C16d) is the entry the frame never drew -
 * flagged.
 *
 * ASSIGN IS INACTIVE WHILE A REVIEW IS OUTSTANDING (SCRUM-153, LR-04), and
 * says what is left rather than simply refusing. The gate is real: the
 * backend answers 409 `lesson_not_approved` at both assignment doors, so a
 * pressable button here was an invitation to a failure the screen already
 * knew about. One line, no modal, no wizard.
 *
 * `ready` IS THE SERVER'S ANSWER AND THE COUNTS ARE ONLY THE SENTENCE.
 * Backend asked for that split by name - *"enable Assign on `readyToAssign`,
 * not by counting the list yourself; client and server disagreeing about
 * ready is how this started"* - so this takes the verdict and the numbers
 * separately, and a caller cannot accidentally make the numbers the gate.
 *
 * AND THE LESSON-WIDE SIGN-OFF (Lydia, 25 Oct): "Assign waits for the
 * lesson-wide sign-off." `readyToAssign` alone let a lesson go whose
 * pictures, narration and guiding questions nobody had approved, so the
 * server's `reviewComplete` is the second half of the verdict. It is taken
 * HERE, beside `ready`, for the reason above: a gate ANDed together by the
 * caller is one this component's tests cannot see.
 *
 * EDIT IS BACK, as C06b draws it beside Assign (backlog item 15), and goes to
 * the committed lesson's structure page (C07d, #899): its title, its sections'
 * names and their order. It was withdrawn because it routed into the upload
 * flow and asked the teacher for a different file (SCRUM-153 item 4); the
 * page it opens now edits this lesson. LR-06's "how Nevo should treat it"
 * still has no endpoint, and the key points are edited in the review.
 */
export function LessonDetailActions({
  lessonId,
  variantsHref,
  mediaHref,
  editHref,
  checksHref,
  compact = false,
  ready = true,
  signedOff = null,
  checking = false,
  outstandingKeyPoints = 0,
  outstandingSections = 0,
  outstandingSteps = [],
}: {
  lessonId: string;
  variantsHref?: string;
  /**
   * C06b's way to C06c Lesson Media (design 82c213b): "Pictures and
   * narration", after the lesson's other actions, as a quiet text link. Only
   * where the lesson has live media to look at.
   */
  mediaHref?: string;
  /** C06b's "Checks and levels": the review's checks step (tl-c06b-03). */
  checksHref?: string;
  /** C06b's "Edit the lesson": the lesson's structure page, where it has one. */
  editHref?: string;
  compact?: boolean;
  /**
   * The SERVER's verdict on whether this lesson can go to a class.
   *
   * Defaults to true, which is what every other caller of this component
   * wants: they draw the actions for a lesson that is not under review, and
   * a default of false would silently disable Assign across the console.
   */
  ready?: boolean;
  /**
   * The server's `reviewComplete`. Only FALSE holds Assign: null is a
   * review that could not be read, and refusing a teacher over our own
   * outage is worse than letting the server refuse with a reason.
   */
  signedOff?: boolean | null;
  /**
   * The verdict has not arrived. Assign waits, and says nothing - there is no
   * refusal to explain yet, and "Still being checked." is a sentence about
   * the lesson, not about our read of it.
   */
  checking?: boolean;
  /** Key points Nevo could not ground, still waiting. */
  outstandingKeyPoints?: number;
  /** Flagged sections nobody has approved. */
  outstandingSections?: number;
  /** SCRUM-307: the review steps still holding Assign, by the server's names. */
  outstandingSteps?: string[];
}) {
  // C06b's tablet draws 42px / 14px buttons; desktop 44px / 14.5px.
  const h = compact ? "h-[42px] text-sm" : "h-[42px] text-sm xl:h-11 xl:text-[14.5px]";
  const awaitingReview = signedOff === false;
  const blocked = !ready || awaitingReview || checking;
  /* SCRUM-319: pressed while held, it explains - never a disabled button. */
  const [explained, setExplained] = useState(false);
  const refusal = assignRefusal(lessonId, outstandingSteps);

  const said = blocked && !checking && explained;
  /*
   * While C06b's notice shows, ITS "Go to the {step}" is the screen's one navy
   * action and Assign goes outlined (Lydia, 1 Dec, departing from our call):
   * "the notice exists to move the teacher to the step."
   */
  const stepLeads = said && Boolean(refusal.notice);

  return (
    <>
    {/* Under the title on tablet, so it reads from the left; beside it on desktop. */}
    <div className="flex flex-col items-start gap-2 xl:items-end">
      <div className="flex items-center gap-2.5">
        {variantsHref && (
          <Link
            href={variantsHref}
            className={`inline-flex cursor-pointer items-center rounded-[10px] px-3.5 font-medium text-nevo-navy transition-[background-color,transform,scale] hover:bg-nevo-navy/6 active:scale-[0.99] ${h}`}
          >
            Review variants
          </Link>
        )}
        {blocked ? (
          /* SCRUM-319 (Lydia, 7 Nov): the control stays pressable and the
             refusal is explained after the tap, naming the step, with the
             way back to it. While the verdict is on its way there is nothing
             to explain yet, so the tap waits for it. */
          <button
            type="button"
            onClick={() => setExplained(true)}
            aria-expanded={explained}
            className={
              stepLeads
                ? `inline-flex cursor-pointer items-center rounded-[10px] border-[1.5px] border-nevo-navy/35 px-[18px] font-medium text-nevo-navy transition-[background-color,transform,scale] hover:bg-nevo-navy/6 active:scale-[0.99] xl:px-5 ${h}`
                : `inline-flex cursor-pointer items-center rounded-[10px] bg-nevo-navy px-[18px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-93 active:scale-[0.99] xl:px-5 ${h}`
            }
          >
            Assign to a class
          </button>
        ) : (
          <Link
            href={`/teacher/lessons/assign?lesson=${lessonId}`}
            className={`inline-flex cursor-pointer items-center rounded-[10px] bg-nevo-navy px-[18px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-93 active:scale-[0.99] xl:px-5 ${h}`}
          >
            Assign to a class
          </Link>
        )}
        {/* C06b's outlined pair to Assign. */}
        {editHref && (
          <Link
            href={editHref}
            className={`inline-flex cursor-pointer items-center rounded-[10px] border-[1.5px] border-nevo-navy/35 px-[18px] font-medium text-nevo-navy transition-[background-color,transform,scale] hover:bg-nevo-navy/6 active:scale-[0.99] ${h}`}
          >
            Edit the lesson
          </Link>
        )}
        {mediaHref && (
          <Link
            href={mediaHref}
            className={`inline-flex cursor-pointer items-center rounded-[10px] px-3.5 font-medium text-nevo-navy transition-[background-color,transform,scale] hover:bg-nevo-navy/6 active:scale-[0.99] ${h}`}
          >
            Pictures and narration
          </Link>
        )}
        {checksHref && (
          <Link
            href={checksHref}
            className={`inline-flex cursor-pointer items-center rounded-[10px] px-3.5 font-medium text-nevo-navy transition-[background-color,transform,scale] hover:bg-nevo-navy/6 active:scale-[0.99] ${h}`}
          >
            Checks and levels
          </Link>
        )}
      </div>
      {said && !refusal.notice && (
        <div role="status" className="flex max-w-[420px] flex-col items-start gap-1 xl:items-end xl:text-right">
          <span className="text-[12.5px] font-medium text-nevo-navy xl:text-right xl:text-[13px]">
            {/* The step, where the server names one (SCRUM-307); otherwise
                C06b's counts, or the one true thing when it can't be
                itemised. */}
            {refusal.line ?? stillToCheck(outstandingKeyPoints, outstandingSections, awaitingReview)}
          </span>
          {/* The route back to a NAMED step; with none named, the page's own
              way into the review stands. */}
          {refusal.line && (
            <Link
              href={refusal.href}
              className="text-[12.5px] font-semibold text-nevo-navy underline underline-offset-2 xl:text-[13px]"
            >
              {refusal.label}
            </Link>
          )}
        </div>
      )}
    </div>
    {/*
      C06b's assign-refused notice (7 Nov), where the server names ONE step
      and it is the pictures, the checks or the rewrites (see
      `assignRefusal`). Under the whole header, across it: the header row
      wraps at desktop and stacks on tablet, so this takes its own line.
      Violet, a dot, nothing red - a teacher told what is left, not an error
      they caused - and the way into that step one tap away, as the screen's
      one navy action while it shows (Assign steps down to outlined).
    */}
    {said && refusal.notice && (
      <div
        role="status"
        className="mt-0.5 box-border flex w-full items-start gap-3.5 rounded-[12px] bg-nevo-violet/16 px-[22px] py-5 xl:-mt-1.5 xl:basis-full"
      >
        <span aria-hidden className="mt-2 size-[9px] shrink-0 rounded-full bg-nevo-violet" />
        <div className="min-w-0 flex-auto">
          <h2 className="m-0 text-[16px] font-semibold text-nevo-near-black">{refusal.notice.heading}</h2>
          <p className="mt-1.5 text-[14.5px] leading-[1.55] text-pretty text-nevo-near-black/72">
            {refusal.notice.line}
          </p>
          {/* NAVY, as C06b draws it (Lydia, 1 Dec): while the notice shows it
              is the one navy action, and Assign is outlined above. */}
          <Link
            href={refusal.href}
            className="mt-3.5 inline-flex h-11 cursor-pointer items-center rounded-[10px] bg-nevo-navy px-[18px] text-[14.5px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-93 active:scale-[0.99]"
          >
            {refusal.label}
          </Link>
        </div>
      </div>
    )}
    </>
  );
}