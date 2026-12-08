"use client";

import Link from "next/link";
import { PublishAskNevoRecord } from "@/components/teacher/Shell/PublishAskNevoRecord";
import type { Assignment } from "@/lib/api/assignments";
import { AssignmentSchedule } from "./AssignmentSchedule";
import type {
  LessonClass,
  LessonClassProgress,
  LessonContentType,
  LessonDetailResponse,
  LessonModule,
  LessonSegment,
  SegmentProgress,
} from "@/lib/api/lessons";
import { activityWithheld, WITHHELD_ROW } from "@/lib/lessons/activityWithheld";
import { cn } from "@/lib/utils";
import { LessonDetailActions } from "./LessonDetailActions";
import { checksStepHrefFor } from "@/lib/lessons/signOff";
import { SplitSourceNotice } from "./SplitSourceNotice";
import { useSystemMessages } from "@/components/shared/SystemMessages";
import { useLessonReview } from "@/hooks/useLessonReview";
import { useSegmentReview } from "@/hooks/useSegmentReview";
import { TryAgain } from "@/components/teacher/shared/ReadFailed";
import { hasOpened, openedLabel } from "@/lib/lessons/openedAt";
import {
  ClassPracticalControl,
  ClassPracticalTag,
  hasActivity,
  useClassPractical,
} from "./ClassPractical";

/**
 * Lesson detail for a real lesson (C06b), built from what
 * `GET /api/content/lessons/{id}` actually returns.
 *
 * WHAT IS REAL. The segments: their order, their kind, their titles, the
 * modalities Nevo can offer each one in, and - the useful part - which of them
 * the parser wants a human to confirm, with its reasons.
 *
 * WHAT IS NOT HERE, and why. C06b's assigned layout leads with three stat
 * cards (assigned to, finished, opened) and two written notes about where the
 * class slowed. None of that has a source: the lesson carries no progress, and
 * no endpoint reports per-segment completion. Rather than draw empty bars, the
 * screen reports what it knows - who the lesson is assigned to, from the
 * assignments list - and leaves the rest out. The frame's principle for a
 * quiet week applies: the section simply is not there.
 *
 * Segments are grouped into the parser's modules when it made any, with each
 * module's preview and recap. That grouping only exists on the v1 lesson
 * alias, whose own segments drop the review flags - so the screen asks both
 * routes and joins them here rather than trading one for the other.
 *
 * PER-SEGMENT PROGRESS is live where the lesson was assigned to a class
 * (`GET /api/v1/lessons/{id}/class-progress`), which restores C06b's progress
 * rows and its "where the class slowed" note - the note is written
 * server-side, so it is quoted rather than composed here. A lesson assigned
 * only to individuals has no class to report on and simply has no progress.
 * Design drew C06b's needs-review treatment on 31 Aug and it is built: the
 * eye badge beside the title, the violet reason line above the meta, and the
 * inline chip on the flagged section. The reason line names the SECTION and
 * not the parser’s codes - `reviewReasons` is enumerated now, but its six
 * values are engine vocabulary (`deterministic_parse_used`,
 * `fewer_than_two_modalities`, ...) and none is a sentence for a teacher.
 */

const SECTION_H =
  "text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase xl:text-sm";

/** C06b's stat cards: 14/16 padding and 12px labels on a tablet, 18/20 and 13px at desktop. */
const STAT_CARD =
  "min-w-0 rounded-[12px] bg-nevo-cream-elevated px-4 py-3.5 shadow-elevation-1 xl:px-5 xl:py-[18px]";
const STAT_LABEL = "text-[12px] text-nevo-near-black/68 xl:text-[13px]";
const STAT_VALUE = "mt-1 text-[14.5px] font-semibold text-nevo-near-black xl:mt-[5px] xl:text-[16px]";

/** The spec's content types, in the frame's own vocabulary. */
const TYPE_LABEL: Record<LessonContentType, string> = {
  explanatory_text: "Explanatory",
  worked_example: "Worked example",
  practice_question: "Practice",
  visual_diagram: "Diagram",
  definition: "Definition",
  summary: "Summary",
  calculation: "Calculation",
};

function typeLabel(t: string): string {
  return TYPE_LABEL[t as LessonContentType] ?? t.replace(/_/g, " ");
}

/** `needs_media_review` -> "needs media review". */
function TypeTag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full bg-nevo-navy/9 px-[9px] py-0.5 text-[11px] font-semibold whitespace-nowrap text-nevo-near-black/70",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * THE ENTRY INTO VARIANT REVIEW, which did not exist until 14 Sep.
 *
 * `/teacher/lessons/{id}/variants?section=N` was built, tested and live, and
 * nothing in the product linked to it - a finished screen reachable only by
 * typing a URL. C16d's breadcrumb ("Lesson Library · Variant review",
 * "Photosynthesis · Segment 2") says it is entered per segment from the lesson,
 * which is what this is.
 *
 * SHOWN ON EVERY SEGMENT, including ones with no variants yet. The screen says
 * plainly which of the four Nevo has not generated, and that is worth reaching;
 * hiding the link on those segments would make the control appear and disappear
 * for reasons a teacher cannot see.
 *
 * TWO THINGS RAISED WITH DESIGN AND BACKEND, not resolved here:
 *  - C07b draws this as ONE screen with segment PILLS, not a URL per section,
 *    and its own back link reads "← My Lessons". The built screen takes
 *    `?section=N`. Both reach the same place; the shapes differ.
 *  - C07b's stated purpose is that "the teacher reviews each segment's variants
 *    and APPROVES them for the class. Approval is manual and deliberate."
 *    There is no approval transport: `approve` appears in none of the 183 paths
 *    and nowhere in the document. The only sign-off field on the contract is
 *    `VisualVariant.reviewedBy`, which is a read. So what is built is review
 *    WITHOUT approval, and the approval half is a backend ask nobody had made.
 */
function SegmentRow({
  segment,
  index,
  lessonId,
  progress,
  slowest,
  outstanding,
  classNames,
}: {
  segment: LessonSegment;
  index: number;
  lessonId: string;
  /** The classes the lesson is open to, for C26's "Saved to" line. */
  classNames: readonly string[];
  progress?: SegmentProgress;
  slowest?: boolean;
  /**
   * STILL WAITING FOR A TEACHER - not "was flagged".
   *
   * This row read `segment.needsReview`, and that flag never clears. It is the
   * parser's verdict on the section, and approving it sets `approved` and
   * leaves `needsReview` exactly where it was. So the first real end-to-end
   * run, 25 Sep, ended on a lesson that had been reviewed, approved in full
   * and sent to seven children with every section on this page still marked
   * "Worth a look".
   *
   * The row does not decide this for itself, and that is the point. The review
   * hook already holds the one correct answer - flagged AND not approved,
   * counting what was approved in this session - and the siblings that wrote
   * their own version of it are how this drifted.
   */
  outstanding: boolean;
}) {
  const practical = useClassPractical(lessonId, segment);
  /*
   * C26: only a section with an activity can be a class practical - the
   * server refuses the rest - so only those carry the control, in both of
   * C06b's states.
   */
  const activity = hasActivity(segment);
  return (
    <div
      className={cn(
        // C06b tablet: one line - number, title, how many finished - at
        // 13/18 padding. It was a column below 1280px, so on a tablet the
        // number sat on a line of its own above every section.
        "flex items-start gap-3 px-[18px] py-[13px] xl:gap-3.5 xl:px-5 xl:py-[15px]",
        outstanding && "border-l-[3px] border-nevo-violet",
      )}
    >
      <span className="w-[22px] shrink-0 text-[12.5px] font-semibold text-nevo-near-black/68 tabular-nums xl:w-[26px] xl:text-[13px]">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5 xl:gap-2">
          <span className="text-sm font-semibold text-nevo-near-black xl:text-[15px]">
            {segment.title ?? `Segment ${index + 1}`}
          </span>
          {/* The tablet row draws no type tag. */}
          <TypeTag className="hidden xl:inline">{typeLabel(segment.contentType)}</TypeTag>
          {activity && practical.marked && <ClassPracticalTag popped={practical.justMarked} />}
          <Link
            href={`/teacher/lessons/${lessonId}/variants?section=${index + 1}`}
            className="cursor-pointer text-[12.5px] font-medium text-nevo-navy underline-offset-2 transition-[filter] hover:underline"
          >
            Variant review
          </Link>
        </div>
        {segment.body && (
          <p className="mt-1.5 line-clamp-2 max-w-[62ch] text-[13.5px] leading-[1.5] text-nevo-near-black/68">
            {segment.body}
          </p>
        )}
        {/* SCRUM-290: only what the server sent, calm, and gone once the
            activity is reachable again. Otherwise a teacher plans a class
            around an activity no child can open. */}
        {activityWithheld(segment) && (
          <p className="mt-1.5 max-w-[62ch] text-[13px] leading-[1.5] text-nevo-near-black/68">
            {WITHHELD_ROW}
          </p>
        )}
        {/* The engine's own words about how the class moved through this
            section, when it has any - C06b's per-row note. Quoted, never
            built: "several students slowed here" from `slowdownCount` would
            be the console choosing how many is several (rule 3). */}
        {progress?.note && (
          <p className="mt-1.5 max-w-[62ch] text-[13.5px] leading-[1.5] text-nevo-navy xl:mt-[5px]">
            {progress.note}
          </p>
        )}
        {outstanding && (
          /*
           * "Worth a look", and NOT the reasons.
           *
           * Both this row and the upload result used to append
           * `reviewReasons.map(r => r.replace(/_/g, " ").toLowerCase())` - which
           * is, word for word, the thing `SegmentReviewReason`'s own contract
           * description exists to prevent: "Enumerated so the console can render
           * its own copy per reason instead of printing the raw token with
           * underscores swapped for spaces." A teacher was reading
           * "audio generation failed".
           *
           * The console DOES have that copy, in `LiveVariantReview`, written per
           * reason and in sentences. It is too long for an inline chip, and
           * inventing a second short register for the same six reasons is how
           * two wordings drift. So the row says the one true thing and the
           * variant review link beside it - added the same day - goes to the
           * screen that explains which. Flagged to design.
           */
          <p className="mt-2 text-[13px] leading-[1.5] text-nevo-navy">
            Worth a look
          </p>
        )}
        {activity && <ClassPracticalControl practical={practical} classNames={classNames} />}
      </div>
      {progress ? (
        <div className="flex shrink-0 items-center gap-3.5 xl:gap-3">
          {/* The tablet row carries the count without the bar. */}
          <div className="hidden h-1.5 w-[120px] overflow-hidden rounded-full bg-nevo-navy/14 xl:block">
            <span
              /* Violet where the class slowed - C06b's rule is that a dip is
                 never red, and never reads as a scoreboard. */
              className={cn(
                "block h-full rounded-full",
                slowest ? "bg-nevo-violet" : "bg-nevo-navy",
              )}
              style={{
                width: `${Math.round(Math.max(0, Math.min(1, progress.completionRate)) * 100)}%`,
              }}
            />
          </div>
          <span className="text-right text-[13px] text-nevo-near-black/68 xl:w-[120px] xl:text-[13.5px]">
            {`${progress.completionCount} of ${progress.assignedStudentCount} done`}
          </span>
        </div>
      ) : (
        segment.availableModalities.length > 0 && (
          <span className="shrink-0 text-[12.5px] text-nevo-near-black/68">
            {segment.availableModalities.join(" · ")}
          </span>
        )
      )}
    </div>
  );
}

export function LiveLessonDetail({
  lesson,
  modules,
  assignments,
  assignmentsFailed = false,
  progress,
  /**
   * The classes this lesson went to, named.
   *
   * WAS A COUNT, derived by listing every assignment the teacher can see and
   * filtering client-side - which yielded ids and no names, so this screen
   * could say "one of several" and never which. `lesson.classes` is one query
   * and carries the names.
   */
  classes = [],
}: {
  lesson: LessonDetailResponse;
  modules: LessonModule[];
  assignments: Assignment[];
  /** The assignments could not be read, so an empty list is not "none". */
  assignmentsFailed?: boolean;
  progress?: LessonClassProgress | null;
  classes?: LessonClass[];
  /** How many classes hold this lesson; >1 means the rows name one of them. */

}) {
  const bySegment = new Map(
    (progress?.segments ?? []).map((p) => [p.segmentId, p]),
  );
  /** The class the progress read is for, by name, where it is one of the lesson's. */
  const progressClass = progress ? (classes.find((c) => c.id === progress.classId)?.name ?? null) : null;
  const classNames = classes.map((c) => c.name);
  const segments = [...lesson.segments].sort(
    (a, b) => a.sequenceOrder - b.sequenceOrder,
  );
  /*
   * THE SECTIONS A TEACHER HAS TO SETTLE, and the review they do on them.
   *
   * `needsReview` is the parser's own flag and never changes; `approved` is
   * what a teacher has done about it. Both matter: a section that wanted a
   * look and has been checked still belongs in this list, showing as
   * checked, or a teacher who accepts one watches it vanish and wonders
   * what they just did.
   */
  /*
   * TWO THINGS CAN HOLD A LESSON BACK, and backend's ruling of 21 Sep names
   * both: a segment Nevo flagged that nobody approved, OR a key point it
   * could not ground in the text. `readyToAssign` accounts for both; the
   * review payload carries only the second, so both reviews live here.
   *
   * `needsReview` is the parser's own flag and never changes; `approved` is
   * what a teacher has done about it. Both matter: a section that wanted a
   * look and has been checked still belongs in the list, showing as checked,
   * or a teacher who accepts one watches it vanish and wonders what they
   * just did.
   */
  const sections = useSegmentReview(lesson.id, segments);
  const say = useSystemMessages();
  /*
   * LR-05: "quiet state change plus the SCRUM-152 system message". The state
   * change on the page is deliberately undramatic - the lesson simply becomes
   * ready - and this is the line that tells a teacher the moment happened
   * without the page having to shout it.
   *
   * Past tense, names the thing, no exclamation mark, no "successfully". It
   * leaves on its own and carries no action, per SM-01: Assign is already on
   * the screen behind it, and a confirmation with somewhere to go is a
   * confirmation asking for something.
   */
  const review = useLessonReview(lesson.id, () =>
    say.show({ kind: "confirm", message: `${lesson.title} is ready to assign.` }),
  );
  /*
   * A LESSON THE SERVER HAS SIGNED OFF HAS NOTHING WAITING (Hub's live assign
   * test, 9 Nov). Heat Transfer read "Needs review - a few sections need a
   * quick check before you assign" over a review the server called complete:
   * `reviewComplete`, `readyToAssign`, no `outstandingReviewSteps`.
   *
   * The count was the parser's per-segment flags (`needsReview` and not
   * `approved`), and since 19 Oct nothing on this page approves a segment:
   * the review happens once, in C07k, and signs off the whole lesson. So the
   * flags never cleared, and the page contradicted the server.
   *
   * Once the server has answered that the lesson is signed off AND ready, no
   * segment is counted or marked as waiting. When it could not be read, or on
   * a deployment that does not say, the flags count as they always did.
   *
   * NOR WHILE THE ANSWER IS ON ITS WAY (Hub's demo dry run, 12 Nov). The
   * review read starts only after the lesson read lands, so for its first five
   * or six seconds this page counted the flags and said "Needs review - A few
   * segments need a check before you assign." over Heat Transfer, which the
   * server had signed off, and then dropped it without a word. An untrue
   * state on screen is worse than a moment of saying nothing (Lydia, 4 Nov),
   * so until the server answers, nothing is counted or marked either way.
   */
  const signedOffAndReady =
    !review.loading && !review.failed && review.signedOff === true && review.ready;
  const countFlags = !review.loading && !signedOffAndReady;
  const outstandingSections = countFlags ? sections.remaining : 0;
  /* The rows below mark only what is STILL waiting, from the hook's own list. */
  const waitingIds = new Set(countFlags ? sections.outstanding.map((s) => s.id) : []);
  const outstandingPoints = review.outstanding;
  /** Anything at all still waiting, from either half. */
  const waiting = outstandingPoints + outstandingSections;
  /*
   * C07K IS WHERE A LESSON IS REVIEWED NOW (Lydia, 19 Oct). The per-item key
   * point list and the per-section approvals that stood on this page are
   * retired - "C06b's per-item key point list is retired and routes into
   * C07k" - and in their place is one card and one way in. It appears when
   * the server says the lesson's sign-off is not complete, and only then: a
   * deployment without the redesign answers neither way, and this page has
   * nothing to route that lesson into.
   */
  const toReview = review.signedOff === false;
  /** C06b's "Two things need a quick look", said without "quick": what the flow will stop on. */
  const needLook = outstandingPoints + review.missingKeyPoints;
  /*
   * WHETHER THERE IS A LESSON HERE TO SEND AT ALL.
   *
   * A failed parse, or one still running, reached the ready state below -
   * "Ready when you are. Nevo has prepared this lesson into 0 sections.
   * Assign it" - directly above "Nevo couldn't read this file", with a
   * pressable Assign, because nothing here asked the lesson's own status.
   * The library has never let either be opened as a normal lesson and the
   * assign wizard leaves both out; this page is reachable by URL, so it
   * asks too. The library's own test, word for word: `completed` or
   * `completed_with_review`, and something to send.
   */
  const assignable =
    (lesson.status === "completed" ||
      lesson.status === "completed_with_review") &&
    segments.length > 0;
  /*
   * "READY" IS AN ANSWER, AND IT HAS NOT ARRIVED YET.
   *
   * The review hook reports ready while its read is in flight - unknown does
   * not block, which is right for a FAILED read and wrong for one still on
   * its way. So for that window the page said "Ready when you are" and then
   * swapped it for "2 key points waiting", with Assign pressable in between
   * and a 409 behind it.
   */
  const settled = !review.loading;
  /**
   * C06b's reason line names the SECTION, not the parser's reason codes.
   * `reviewReasons` has no vocabulary in the contract - we would be printing
   * backend tokens at a teacher - so the line says which section and leaves
   * the why to the callout below it.
   */
  /**
   * "Total: 12 min", the lesson's pre-summed figure.
   *
   * It carried a per-segment breakdown - "(Segment 1: 4 min, Segment 2: 3
   * min)", design's 1 Sep shape - which on a 40-section upload was a line of
   * forty figures. Lydia, 19 Oct: "No per-segment minutes anywhere in the
   * flow." The total stays; it is one number a teacher plans a lesson by.
   */
  const durationLine = lesson.estimatedMinutes
    ? `Total: ${lesson.estimatedMinutes} min`
    : "";

  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;

  /**
   * C06b's sub-line, verbatim.
   *
   * What stood here named a SECTION and how cleanly it scanned - the old unit
   * and the old complaint, written before a key point could carry anything.
   * The frame names what is actually waiting and what it holds up.
   */
  const reviewLine =
    outstandingPoints > 0
      ? "A few key points need a check before you assign."
      : outstandingSections > 0
        ? "A few segments need a check before you assign."
        : "";

  // Group by module where the parser made any. A segment the modules do not
  // claim still has to appear - a lesson that silently hid a section would be
  // worse than an ungrouped one - so leftovers land in a trailing group.
  const claimed = new Set(modules.flatMap((m) => m.segmentIds));
  const grouped =
    modules.length === 0
      ? []
      : [
          ...modules.map((m) => ({
            module: m as LessonModule | null,
            segments: segments.filter((s) => m.segmentIds.includes(s.id)),
          })),
          ...(segments.some((s) => !claimed.has(s.id))
            ? [
                {
                  module: null,
                  segments: segments.filter((s) => !claimed.has(s.id)),
                },
              ]
            : []),
        ].filter((g) => g.segments.length > 0);

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[820px]">
        {/* Ask Nevo names this lesson, from this page's own read (item 32). */}
        <PublishAskNevoRecord kind="lesson" id={lesson.id} name={lesson.title} />
        <Link
          href="/teacher/lessons"
          className="inline-flex cursor-pointer items-center gap-[7px] text-sm text-nevo-near-black/68 transition-transform active:scale-[0.99]"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 6l-6 6 6 6" />
          </svg>
          Lesson Library
        </Link>

        {/* C06b's header actions were mounted ONLY by the fixture component,
            so a signed-in teacher had no way into the assign flow from a real
            lesson - the console's best-wired write had no entry point. */}
        {/* C06b: `display:flex; align-items:flex-start; justify-content:
            space-between; gap:24px; flex-wrap:wrap`. Every part of that was
            here except the wrap, so at a narrow width the title and the
            actions squeezed against each other instead of stacking - which
            is the likeliest thing behind QA's "Assign is off-centre",
            reported twice and not reproducible at desktop width. */}
        {/* And at tablet width C06b stacks them outright: the actions sit
            16px under the meta, not beside the title. */}
        <div className="mt-3.5 flex flex-col gap-4 xl:mt-4 xl:flex-row xl:flex-wrap xl:items-start xl:justify-between xl:gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[27px]">
                {lesson.title}
              </h1>
              {(waiting > 0 || toReview) && (
                <span className="inline-flex shrink-0 items-center gap-[5px] rounded-full bg-nevo-violet/34 py-[3px] pr-[11px] pl-2 text-[11.5px] font-semibold whitespace-nowrap text-nevo-navy">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                    <circle cx="12" cy="12" r="2.6" />
                  </svg>
                  Needs review
                </span>
              )}
              {/* C06b's "Ready · not yet assigned": a quiet pill beside the
                  title, in the frame's own neutral. Only once the review has
                  answered and found nothing, on a lesson with something to
                  send that nobody has yet. Never beside "Needs review": a
                  lesson waiting on its sign-off is not ready, however little
                  is left to look at. */}
              {assignable &&
                settled &&
                // `ready` defaults to true over a review that never came,
                // which is right for the gate and wrong for a pill.
                !review.failed &&
                waiting === 0 &&
                review.ready &&
                !toReview &&
                assignments.length === 0 &&
                !assignmentsFailed && (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-nevo-navy/10 px-2.5 py-[3px] text-[11.5px] font-semibold whitespace-nowrap text-nevo-near-black/71">
                    Ready
                  </span>
                )}
            </div>
            {/* C06b's violet reason line sits ABOVE the grey meta, so the
                reason is read before the statistics. The section number comes
                from the flagged segment itself - never a parser token. */}
            {/* Not under C07k's card, which says it in its own title. */}
            {waiting > 0 && !toReview && reviewLine && (
              <p className="mt-[7px] text-[14px] font-medium text-nevo-navy xl:mt-2 xl:text-[14.5px]">
                {reviewLine}
              </p>
            )}
            {/* C06b's duration line: the pre-summed total, then the
                per-segment breakdown design annotated on 1 Sep. Only segments
                that actually carry an estimate are listed - a 0 is the
                schema's default, not a measurement. */}
            {durationLine && (
              <p className="mt-1.5 text-sm text-nevo-near-black/68 xl:text-[14.5px]">
                {durationLine}
              </p>
            )}
            <span className="mt-[5px] block text-[14px] text-nevo-near-black/68 xl:mt-1.5 xl:text-[14.5px]">
              {/* C06b counts KEY POINTS while a review is open and segments
                  otherwise - the meta line describes the thing the screen is
                  currently about. C06b draws "sections", but the number is
                  `segmentCount` (Hub, 9 Nov: say segments). */}
              {/* C06b's header leads with the subject, as the card does. */}
              {/* C06b's meta, as drawn: "Mathematics · This term · 6
                  sections" - the subject and the count. "This term" has no
                  field. "Assigned to N students" and "Due ..." went (audit
                  30 Nov, tl-c06b-01): ours since 30 Aug, and the frame puts
                  who it is assigned to on the Assigned to card, not here. */}
              {lesson.subject && `${lesson.subject} · `}
              {waiting > 0 && review.keyPoints.length > 0
                ? plural(review.keyPoints.length, "key point", "key points")
                : plural(lesson.segmentCount, "segment", "segments")}
            </span>
          </div>
          {assignable && (
          <LessonDetailActions
            lessonId={lesson.id}
            /* C06c: a live picture or recording on any section. */
            mediaHref={
              segments.some((s) => s.visualVariant?.imageUrl || s.audioVariant?.audioUrl)
                ? `/teacher/lessons/${lesson.id}/media`
                : undefined
            }
            /* C06b's "Edit the lesson" (backlog item 15): the committed
               lesson's structure page, which renames and reorders it. */
            editHref={`/teacher/lessons/${lesson.id}/structure`}
            /* C06b's "Checks and levels", on every state (7 Nov). */
            checksHref={checksStepHrefFor(lesson.id)}
            /* THE GATE IS `readyToAssign`, and the count is only what the
               line says. Backend asked for the split by name: a client that
               decides "ready" for itself is how this ticket started. */
            /*
             * THE SERVER'S VERDICT, AND NOTHING ELSE. QA, 22 Sep: "assign
             * still blocked after approving everything."
             *
             * This read `review.ready && outstandingSections === 0`, and
             * that second clause is the exact thing backend asked for by
             * name not to do - "enable Assign on `readyToAssign`, not by
             * counting the list yourself". `LessonDetailActions` has a test
             * proving IT gates on `ready`; the count was ANDed in here, one
             * line before it was passed, where that test cannot see.
             *
             * What made it bite: the count was of EVERY unapproved segment,
             * while only FLAGGED ones are drawn. A lesson with one flagged
             * section among six left five "outstanding" after the teacher
             * had settled everything on screen - blocked, with nothing left
             * to click.
             */
            ready={review.ready}
            /* And the lesson-wide sign-off (Lydia, 25 Oct): Assign waits
               for it, inside the component beside `ready`. */
            signedOff={review.signedOff}
            checking={!settled}
            outstandingKeyPoints={outstandingPoints}
            outstandingSections={outstandingSections}
            outstandingSteps={review.outstandingSteps}
          />
          )}
        </div>

        {/*
          * C06b'S THREE CARDS: Assigned to, Finished so far, Opened.
          *
          * Assigned to shipped ALONE (Lydia, 19 Nov, L18; backlog 14): "Two
          * empty cards teach a teacher the product is broken." The other two
          * waited for the server, and S1 (b9142de) sends both on the class
          * progress read, so each is drawn where its field says something:
          *  - Finished so far: the server's count of verified finishes, out of
          *    the children it counted, and the class it is for - "18 of 28 ·
          *    JSS 2A". The tablet frame says "Finished" and "18 of 28", for
          *    one class; with more, the class stays on at tablet too.
          *  - Opened: desktop only, as drawn - the tablet frame has two cards.
          *    Not for a lesson whose opening time is still to come.
          * On C06b's own grid, so each card keeps the frame's size. No
          * classes, no cards: absence, not "nowhere".
          */}
        {classes.length > 0 ? (
          <div className="mt-[18px] grid grid-cols-2 gap-2.5 xl:mt-6 xl:grid-cols-3 xl:gap-3.5">
            <div
              data-assigned-to
              className={STAT_CARD}
            >
              <span className={STAT_LABEL}>Assigned to</span>
              <div className={STAT_VALUE}>
                {classes.map((c) => c.name).join(" · ")}
              </div>
            </div>
            {progress && progress.assignedStudentCount > 0 && typeof progress.finishedStudentCount === "number" && (
              <div data-finished className={STAT_CARD}>
                <span className={STAT_LABEL}>
                  <span className="xl:hidden">Finished</span>
                  <span className="hidden xl:inline">Finished so far</span>
                </span>
                <div className={STAT_VALUE}>
                  {`${progress.finishedStudentCount} of ${progress.assignedStudentCount}`}
                  {/* The tablet frame's bare "18 of 28" is for one class. Under
                      "JSS 2A · JSS 2B" it would read as both, so with more
                      than one the class goes on at every width, in the
                      desktop frame's shape (Hub, 2 Dec). */}
                  {progressClass && (
                    <span className={classes.length > 1 ? undefined : "hidden xl:inline"}>
                      {` · ${progressClass}`}
                    </span>
                  )}
                </div>
              </div>
            )}
            {progress && hasOpened(progress.openedAt) && (
              <div data-opened className={cn(STAT_CARD, "hidden xl:block")}>
                <span className={STAT_LABEL}>Opened</span>
                <div className={STAT_VALUE}>{openedLabel(progress.openedAt!)}</div>
              </div>
            )}
          </div>
        ) : null}

        {/* BEFORE the review, because it changes what the review IS. A
            teacher checking key points drawn from their own pasted text is
            doing something different from checking Nevo's reading of it. */}
        <SplitSourceNotice segments={segments} />

        {toReview && assignable && settled ? (
          /*
           * C06b's needs-review state, as ported to C07k (design 534ba31): one
           * card, the count of what the flow will stop on, and the way in.
           * The per-item key point list and the per-section approvals that
           * stood here are retired; reviewing happens once, in five steps since
           * the checks got their own (SCRUM-291).
           */
          <div className="mt-[26px] max-w-[600px] rounded-[12px] bg-nevo-cream-elevated px-7 py-[26px] shadow-elevation-1">
            <h3 className="text-[18px] font-semibold text-nevo-near-black">
              {needLook > 0 ? (
                <>
                  {/* No "quick" (Lydia, 9 Nov, item 15): it undercuts the
                      rule that nothing reaches a class unreviewed. */}
                  {`${needLook} ${needLook === 1 ? "thing needs" : "things need"} a look`}
                  <span className="hidden xl:inline"> before this is ready</span>
                </>
              ) : (
                "Nothing needs a look, just your approval"
              )}
            </h3>
            <p className="mt-[9px] text-[14.5px] leading-[1.55] text-pretty text-nevo-near-black/68">
              <span className="hidden xl:inline">
                Nevo will walk you through it in five calm steps: what it made,
                the key points, the checks, the rewrites, then live. It only stops you on
                the few things it is genuinely unsure about, and each carries
                the action that resolves it.
              </span>
              <span className="xl:hidden">
                Nevo walks you through it in five calm steps: what it made, the
                key points, the checks, the rewrites, then live. It only stops you on the
                few things it is unsure about.
              </span>
            </p>
            <Link
              href={`/teacher/lessons/${lesson.id}/review`}
              className="mt-5 inline-flex h-[46px] cursor-pointer items-center gap-2 rounded-[10px] bg-nevo-navy px-[22px] text-[14.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-93"
            >
              Review in five steps
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 6l6 6-6 6" />
              </svg>
            </Link>
          </div>
        ) : (
          !toReview &&
          waiting === 0 &&
          assignable &&
          settled &&
          // "Ready when you are" is the server's yes, never our guess over a
          // review that failed (4 Nov sweep) or one that said no.
          !review.failed &&
          review.ready &&
          assignments.length === 0 &&
          // Not "never assigned" - we could not find out. Said below.
          !assignmentsFailed && (
            /*
             * LR-05, and C06b draws it as a STATE rather than a sentence: a
             * lesson with nothing outstanding simply IS the ready state, and
             * it says what a teacher can do next rather than what they just
             * did. SCRUM-152's system message is the other half of this beat;
             * `useLessonReview` raises it.
             */
            <div className="mt-5 flex items-start gap-[13px] rounded-[12px] bg-nevo-cream-elevated px-5 py-[18px] shadow-elevation-1 xl:mt-[26px] xl:gap-3.5 xl:px-6 xl:py-[22px]">
              <span className="mt-px shrink-0 text-nevo-navy">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-5">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
              <div>
                <p className="text-[15.5px] font-semibold text-nevo-near-black xl:text-base">
                  Ready when you are
                </p>
                <p className="mt-[5px] text-sm leading-[1.55] text-nevo-near-black/68 xl:mt-1.5 xl:text-[14.5px]">
                  {`Nevo has prepared this lesson into ${plural(lesson.segmentCount, "segment", "segments")}. Assign it to a class and it'll open for students at the time you choose.`}
                </p>
              </div>
            </div>
          )
        )}

        {review.failed && (
          /* Not "nothing to review" - we could not find out. Assign stays
             open, because refusing a teacher over our own outage is worse
             than letting the server refuse with a reason. */
          /* Without "Nothing is wrong with the lesson": the review is how we
             would know, and it is the read that failed. */
          <p className="mt-4 max-w-[660px] text-[14.5px] leading-[1.55] text-nevo-near-black/68">
            We couldn&rsquo;t load the review just now. Try again in a moment.{" "}
            {/* Backlog item 34, its other half: the line said to try again
                and gave nothing to press. The same reload as the line about
                who has the lesson. */}
            <TryAgain />
          </p>
        )}

        {/* NO "Parsed {n} lesson segments for teacher review." (Lydia, 10 Nov:
          "the parsed-segments line is dropped"). It was `confirmationSummary`, one
          fixed server template printed as sent since 30 Aug, under our own count
          line: the same number again, in the parser's words. The field stays on
          the type, unread. */}

        {progress?.slowdownNote && (
          <p className="mt-5 max-w-[68ch] rounded-[12px] bg-nevo-violet/14 px-[18px] py-4 text-[14.5px] leading-[1.6] text-nevo-near-black/82 xl:leading-[1.55]">
            {progress.slowdownNote}
          </p>
        )}

        {/* Sits ABOVE the lesson's contents, because a teacher who has come
            here to undo a mis-assignment is not looking for the segment list -
            they are looking for the class they got wrong. */}
        {assignmentsFailed ? (
          /* The key points' own failure line, for the other read. The schedule
             is where a teacher cancels or re-dates, so its absence is said
             rather than left to look like a lesson nobody has. */
          <p className="mt-6 max-w-[660px] text-[14.5px] leading-[1.55] text-nevo-near-black/68">
            We couldn&rsquo;t load who has this lesson just now. Nothing is
            wrong with the lesson - try again in a moment.{" "}
            {/* Backlog item 34. */}
            <TryAgain />
          </p>
        ) : (
          <AssignmentSchedule assignments={assignments} classes={classes} />
        )}

        {/*
          "Where this lesson went" stood here: every class again, as a list,
          straight after the "Assigned to" card above. Lydia, 25 Nov (L85):
          "The same fact twice, back to back, is the thing to remove rather
          than reconcile." Dropped; "Assigned to" stays.
        */}

        <h3 className={cn(SECTION_H, "mt-8")}>
          {/* C06b's two headings: what is in the lesson before anyone has
              worked through it, and how the class moved through it once
              there is progress to show. */}
          {progress ? "How the class moved through it" : "What’s inside"}
          {progress && classes.length > 1 && (
            /*
             * THE PROGRESS IS STILL ONE CLASS'S, and now it can say whose.
             * `class-progress` takes a single `classId`, so the numbers below
             * describe one class however many appear above - and "progress
             * shown for one class" left a teacher to guess which.
             */
            <span className="ml-2 font-normal tracking-normal text-nevo-near-black/68 normal-case">
              {classes.find((c) => c.id === progress.classId)
                ? `progress for ${classes.find((c) => c.id === progress.classId)!.name}`
                : "progress shown for one class"}
            </span>
          )}
        </h3>
        {segments.length > 0 && grouped.length > 0 ? (
          <div className="mt-3.5 flex flex-col gap-4 xl:mt-4">
            {grouped.map((g) => (
              <div key={g.module?.id ?? "ungrouped"}>
                <h4 className="text-[14.5px] font-semibold text-nevo-near-black">
                  {g.module?.title ?? "Also in this lesson"}
                </h4>
                {g.module?.preview && (
                  <p className="mt-1 max-w-[64ch] text-[13.5px] leading-[1.5] text-nevo-near-black/68">
                    {g.module.preview}
                  </p>
                )}
                <div className="mt-2.5 divide-y divide-nevo-near-black/7 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1">
                  {g.segments.map((s) => (
                    <SegmentRow
                      key={s.id}
                      segment={s}
                      index={segments.indexOf(s)}
                      lessonId={lesson.id}
                      progress={bySegment.get(s.id)}
                      slowest={progress?.slowestSegmentId === s.id}
                      outstanding={waitingIds.has(s.id)}
                      classNames={classNames}
                    />
                  ))}
                </div>
                {g.module?.recap && (
                  <p className="mt-2 max-w-[64ch] text-[13px] leading-[1.5] text-nevo-near-black/68 italic">
                    {g.module.recap}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : segments.length > 0 ? (
          <div className="mt-3.5 divide-y divide-nevo-near-black/7 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1 xl:mt-4">
            {segments.map((s, i) => (
              <SegmentRow
                key={s.id}
                segment={s}
                index={i}
                lessonId={lesson.id}
                progress={bySegment.get(s.id)}
                slowest={progress?.slowestSegmentId === s.id}
                outstanding={waitingIds.has(s.id)}
                classNames={classNames}
              />
            ))}
          </div>
        ) : (
          <div className="mt-3.5 rounded-[12px] bg-nevo-cream-elevated px-[22px] py-6 shadow-elevation-1">
            <p className="text-[14.5px] leading-[1.55] text-nevo-near-black/68">
              {lesson.status === "failed"
                ? "Nevo couldn’t read this file, so there are no segments to show."
                : "Nevo is still reading this lesson. Segments will appear here once it’s done."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
