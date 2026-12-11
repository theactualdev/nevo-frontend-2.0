"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  AdaptiveToggleBar,
  preloadSettlingCharacter,
  ProgressBar,
  type ToggleSegment,
} from "@/components/shared";
import {
  BREAK_TYPES,
  BUSY_PHASE,
  BUSY_REASON,
  DENSITY,
  MODALITY,
  SIGNAL_EVENT_TYPES,
  type BreakType,
  type BusyPhase,
  type BusyReason,
  type Density,
  type Modality,
  type ScaffoldLevel,
  type SignalEventType,
} from "@/lib/constants";
import { useLesson, useSignals } from "@/hooks";
import {
  formFactor,
  type SessionOutcome,
  type TrackEvent,
} from "@/hooks/useSignals";
import {
  useRuntimeAdaptation,
  type AppliedAdaptations,
} from "@/hooks/useRuntimeAdaptation";
import { useLessonExit } from "./LessonExit";
import { useLearnerRoute } from "../learnerRoute";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";
import { useScaffoldLevel } from "@/hooks/useScaffoldLevel";
import { intelligenceApi, type AdaptSegment } from "@/lib/api/intelligence";
import type {
  AdaptationPlan,
  ChosenVersion,
  DensityLevel,
  Lesson,
  LessonSegment,
  QuickCheck,
  SegmentAdaptation,
} from "@/lib/types";
import { cn, randomId } from "@/lib/utils";
import {
  lessonModules,
  modulePositionFor,
  opensLaterModule,
  positionLine,
} from "@/lib/utils/modules";
import {
  secondaryDim,
  HintOverlay,
  SocraticPanel,
  type GuidedAnswerOutcome,
  type GuidedMarking,
  type GuidedReply,
  type PanelPrompt,
} from "./AffectiveLayer";
import { AfterLessonAssessment } from "./AfterLessonAssessment";
import { ADJUSTMENT_ACTIONS } from "@/lib/constants/affect";
import { densityForAction } from "@/lib/lessons/densityForAction";
import { densitySpacing } from "@/lib/lessons/densitySpacing";
import { depthShown, type DepthShown } from "@/lib/lessons/depthShown";
import { atLowerDepth, NOTHING_SIMPLIFIED } from "@/lib/lessons/lowerDepth";
import { asSourceText } from "@/lib/lessons/fromContent";
import { reportCalculationFallback } from "@/lib/api/clientErrors";
import { toQuickCheck } from "@/lib/api/checkpoints";
import { useAssignmentNote } from "@/hooks/useAssignmentNote";
import { isChunkable } from "@/lib/lessons/chunk";
import {
  LESSON_STATUS,
  isCompletedSessionUnavailable,
  isPrerequisiteWorkRequired,
  lessonsApi,
  lessonWithdrawnFrom,
  type ComprehensionGate,
  type LessonWithdrawal,
  type LessonQuestionAttempt,
  type SocraticHandoffPrompt,
  type LessonQuestionAttemptWrite,
  type ReteachingResponse,
  type SegmentChoiceWrite,
} from "@/lib/api/lessons";
import { paperWorkApi } from "@/lib/api/paperWork";
import { WAY_IN_PRESSES, waysInFor, type WayIn } from "@/lib/lessons/waysIn";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { msUntilServerTime } from "@/lib/api/serverClock";
import {
  lessonMoreSupport,
  lessonPace,
  moreSupportOf,
  paceOf,
  paceWrite,
  withSessionChoices,
} from "@/lib/lessons/segmentChoice";
import { schedulerApi, type ReviewOutcome } from "@/lib/api/scheduler";
import { answerFor, calculationAttemptFor } from "@/lib/lessons/attempts";
import {
  keyMark,
  onVerdict,
  verdictOf,
  type PendingVerdict,
  type Verdict,
  type VerdictReply,
} from "@/lib/lessons/verdict";
import { asOfflineMarked } from "@/lib/lessons/offlineMark";
import { holdAnswer, retryable } from "@/lib/lessons/pendingProgress";
import {
  answersBefore,
  checkResumeAt,
  type CheckLeft,
} from "@/lib/lessons/checkResume";
import {
  checkOutcomeFrom,
  rerouteFrom,
  resultStateFrom,
} from "@/lib/lessons/checkOutcome";
import {
  REVIEW_COPY,
  reviewCompletionCopy,
  reviewOutcome,
  type RecallEvidence,
  type ReviewRecord,
} from "@/lib/lessons/reviewOutcome";
import { getSession, getToken } from "@/lib/auth/session";
import { openBusyWindow } from "@/lib/signals/busy";
import { useAttentionReports } from "@/hooks/useAttentionReports";
import { useLessonProgress } from "@/hooks/useLessonProgress";
import { AudioSegment } from "./AudioSegment";
import { BreakOfferCard } from "./BreakOfferCard";
import { BreakScreen, InPlaceBreak, breakTakenInPlace } from "./BreakScreen";
import {
  CalculationBreakCard,
  CalculationBreakPill,
} from "./CalculationBreak";
import { CalculationBoundary } from "./CalculationBoundary";
import { CalculationSolver, type StepGiven } from "./CalculationSolver";
import { FeedbackStrip } from "./FeedbackStrip";
import { FormatGroup } from "./FormatGroup";
import { InteractiveSegment } from "./InteractiveSegment";
import { LeaveLessonDialog } from "./LeaveLessonDialog";
import { LessonComplete } from "./LessonComplete";
import { LessonMessage } from "./LessonMessage";
import { LessonNotOpened } from "./LessonNotOpened";
import { ModuleBoundaryScreen } from "./ModuleBoundaryScreen";
import { OfflineBanner } from "./OfflineBanner";
import { ONE_MORE_BIT, PressedLine } from "./PressedLine";
import { ScaffoldIndicator } from "./ScaffoldIndicator";
import { QuickCheckSheet } from "./QuickCheckSheet";
import { ReviewEntryScreen } from "./ReviewEntryScreen";
import { WaysInCard } from "./WaysInCard";
import {
  type ReviewAnswer,
  saveCheckOutcome,
  saveReviewAnswers,
} from "./reviewStore";
import { TeacherNote } from "./TeacherNote";
import { CheckedLessonLine, CheckedSectionMark } from "./CheckedBeforeRelease";
import { HeldPartsHere } from "./HeldPart";
import {
  TextSegment,
  readingShape,
  rechunkParts,
  type OnChunkSeen,
} from "./TextSegment";
import { ReadingPauseScreen } from "./ReadingPauseScreen";
import { EndedState, RestState, ResumeState, ReviewDoneState } from "./PlayerStates";
import { VisualSegment } from "./VisualSegment";
import { QuantitiesOn } from "./Quantities";
import type { MediaFailReason } from "./useMediaSource";

// Finishing a lesson goes back to the lessons (frame: "Back to lessons");
// leaving one part way goes Home (IA: "Leave for now" -> Home Dashboard). A
// review's own entry and ending go back to where it was opened from, when
// that was said - see `reviewBack`.

const DENSITIES: { id: Density; label: string }[] = [
  { id: DENSITY.SIMPLIFY, label: "Simplify" },
  { id: DENSITY.EXPAND, label: "Expand" },
  { id: DENSITY.SLOWER, label: "Slower" },
];

/**
 * The pace chips a segment's text can deliver: Simplify and Expand where an
 * authored reshape exists, Slower where one does or the server's reading
 * chunks break the body - see `textChips`.
 */
const densitiesFor = (segment: LessonSegment) =>
  DENSITIES.filter(({ id }) =>
    id === DENSITY.SLOWER
      ? segment.text?.body[id] !== undefined ||
        isChunkable(segment.text?.body.default, segment.text?.readingChunks)
      : segment.text?.body[id] !== undefined,
  );

// Each density is its own event type in the backend ingest contract.
const DENSITY_TRIGGER: Record<Density, SignalEventType> = {
  [DENSITY.SIMPLIFY]: SIGNAL_EVENT_TYPES.SIMPLIFY_TRIGGER,
  [DENSITY.EXPAND]: SIGNAL_EVENT_TYPES.EXPAND_TRIGGER,
  [DENSITY.SLOWER]: SIGNAL_EVENT_TYPES.SLOWER_TRIGGER,
};

/**
 * Scroll-depth marks (%) that each emit one `scroll` signal per segment. Sent
 * as the catalogue's `depthRatio`, a ratio: 50 goes up as 0.5.
 */
const SCROLL_MILESTONES = [25, 50, 75, 100];

/** How long the transient post-answer feedback note lingers before fading. */
const FEEDBACK_MS = 3500;

/** One object, so the signal session is not told the same ending twice. */
const COMPLETED: SessionOutcome = { completionStatus: "completed" };

/**
 * Every sitting's declined modalities now there is no offer to decline. One
 * array, so the engine's request is not rebuilt for a new empty one.
 */
const NONE_DECLINED: string[] = [];

/**
 * How long a format switch waits on the server before it goes on screen
 * anyway. The client has no request timeout, and a child held on "One
 * moment" by a request that never answers is worse than a choice that only
 * lasts this visit. A wait on the network, not a reading of the child.
 */
const SWITCH_WAIT_MS = 4000;

/**
 * Which refusal a choice write met: the server's 409 code, or null for
 * anything else - a closed sitting included, which is honoured on screen.
 */
function refusalOf(cause: unknown): string | null {
  return cause instanceof ApiError && cause.status === 409
    ? apiErrorCode(cause.detail)
    : null;
}

/**
 * SCRUM-181's nothing-landed screen (design D35), verbatim. ONE ACTION, AND
 * IT GOES FORWARD (Lydia, D155, 13 Oct): "Start again" read as though the
 * work just done had been thrown away, when the child is going into a
 * different explanation. No second action: a way back would be back to the
 * version that just failed them.
 */
const REROUTED = {
  title: "That version didn't work.",
  body: "Nevo is taking you through this lesson again, a simpler way.",
  action: "Let's try it another way",
} as const;

/**
 * A SAVED LESSON WITHDRAWN FOR SAFETY WHILE OPEN (Lydia, 19 Nov, L14): the
 * child finishes the part they are in, and the lesson closes after it - "not
 * mid-segment, and not run to the end". Her words, settled. School-route
 * copy: it names the teacher, so it does not travel to a route with none.
 */
/** S52: a sitting the server refused ends as left - nothing was completed. */
const REFUSED_EXIT = { completionStatus: "exited" } as const;

/** /me's completion button, from its frame 18 - see the completion. */
const ME_SEE_HOW_IT_WENT = "See how this one went";

const WITHDRAWN_ENDING = {
  heading: "That's the end of this one for now.",
  note: {
    school: "Your teacher is having another look at it.",
    // /me has no teacher: Lydia's /me ending, 1 Dec (plan, "Already settled").
    me: "Nevo is having another look at it.",
  },
} as const;

/** Design's ending for a partial offline copy (D142, 8 Oct), verbatim. */
const PARTIAL_ENDING = {
  heading: "That's as far as this one goes for now.",
  note: "We'll pick up the rest when you're back online.",
} as const;

/** Why a calculation whose solver threw is its text - see `failedCalcs`. */
const SOLVER_FAILED = "the solver failed on the device";

/**
 * A section's checks, in order: every one where it has several
 * (`quickChecks`), else its one. Each gates on its own (Lydia, 23 Oct #1).
 */
function checksOf(segment: LessonSegment): QuickCheck[] {
  if (segment.quickChecks?.length) return segment.quickChecks;
  return segment.quickCheck ? [segment.quickCheck] : [];
}

/** What a check's evidence and answers are kept under: its id, else its place. */
const checkKey = (segmentId: string, check: QuickCheck, at: number) =>
  check.id ?? `${segmentId}:${at}`;

/** A calculation segment whose Interactive modality routes to the solver (§8). */
function isCalculation(segment: LessonSegment): boolean {
  return Boolean(segment.calculationVariant) && Boolean(segment.calculation);
}

/**
 * Whether we can actually render `modality` for this segment. A segment may list
 * a modality it has no content for. The Interactive modality renders the standard
 * interactive content, or — when the segment carries a `calculationVariant` — the
 * co-construction calculation solver instead (17b §8, the one place a toggle
 * option renders a different component).
 */
function hasContent(segment: LessonSegment, modality: Modality): boolean {
  /*
   * A CALCULATION IS THE SOLVER AND NOTHING ELSE - opened in it, and never
   * offered as its text or a picture (Lydia, 17 Oct #5; Teslim, 19 Oct: "A
   * valid one advertises interactive only"). Every segment carries its text,
   * so this read `true` for Text on a calculation: a plan row naming Text
   * opened it as plain text, and an offer of Text - the engine's or a
   * lesson's own - put "Want to read this one instead?" over the solver.
   * One this app cannot draw is no calculation by now (`asSourceText`).
   */
  if (isCalculation(segment)) return modality === MODALITY.INTERACTIVE;
  switch (modality) {
    case MODALITY.TEXT:
      return Boolean(segment.text);
    case MODALITY.VISUAL:
      return Boolean(segment.visual);
    case MODALITY.AUDIO:
      return Boolean(segment.audio);
    case MODALITY.INTERACTIVE:
      return Boolean(segment.interactive) || isCalculation(segment);
  }
}

/**
 * The modality a segment opens in: the child's own choice for it, else the
 * plan's, else the first renderable one.
 *
 * THE CHILD'S CHOICE OUTRANKS THE ENGINE FOR THAT SEGMENT (Lydia, 21 Oct): a
 * plan row naming another format - at load or mid-lesson - does not move a
 * child off the one they picked. Only for that segment: the next opens as
 * the plan says. And with no pick the opening is exactly what it was before
 * the format group - "don't change format selection logic yet, the cold
 * start is a decision I am making separately" (same message).
 */
function openingModality(
  segment: LessonSegment,
  planned: Modality | undefined,
  chosen?: Modality,
): Modality {
  if (chosen && hasContent(segment, chosen)) return chosen;
  if (planned && hasContent(segment, planned) && opensUnpicked(segment, planned))
    return planned;
  return (
    segment.modalities.find((m) => hasContent(segment, m)) ?? MODALITY.TEXT
  );
}

/**
 * Whether a section may open in `modality` with nothing picked: as before the
 * activity reached the player, which is everything but an activity outside the
 * section's `modalities`. A live activity is drawn and offered since 21 Oct
 * (SCRUM-268) but kept out of that list, so a plan naming it opens the
 * section as it always did - the opening is Lydia's to change, not this.
 */
function opensUnpicked(segment: LessonSegment, modality: Modality): boolean {
  return (
    modality !== MODALITY.INTERACTIVE ||
    isCalculation(segment) ||
    segment.modalities.includes(modality)
  );
}

/**
 * The format group's pills for a segment (SCRUM-272), in the server's order:
 * its freshest `availableFormats` - an engine answer's over the lesson's own
 * read - and, for a payload with none and for the authored walkthrough, the
 * segment's `modalities` as before. Only what can be drawn here: a
 * calculation is the solver alone, and a picture that failed its own review
 * is not offered whatever a list says.
 */
function formatsOf(
  segment: LessonSegment,
  row: SegmentAdaptation | undefined,
): Modality[] {
  const listed = row?.formats ?? segment.formats ?? segment.modalities;
  return [...new Set(listed)].filter((m) => hasContent(segment, m));
}

/**
 * The format the server recommends for a segment, from the same read the
 * pills came from - or none. NEVER WORKED OUT HERE (Lydia, 21 Oct: "do not
 * derive it in the player"), and none at all where the pills are the
 * segment's own `modalities`: a payload with no formats list carries no
 * recommendation to go with it.
 */
function recommendationOf(
  segment: LessonSegment,
  row: SegmentAdaptation | undefined,
): Modality | null {
  if (row?.formats) return row.recommendedFormat ?? null;
  if (segment.formats) return segment.recommendedFormat ?? null;
  return null;
}

/**
 * Lesson Player (screen 17) — the immersive reading/learning shell. Slices 1–4:
 * the spine, all four modalities, reading density, the format group, the
 * inline Quick Check, the after-lesson assessment, completion, the leave dialog,
 * and system states. Slice 5 wires signal collection (`useSignals`) across every
 * interaction and publishes the session into `LessonContext`.
 */
/**
 * THE NUMERICAL ACCOMMODATION, ON BEFORE THE FIRST SCREEN (rule 6; Lydia,
 * 8 Dec, L135): the plan's `accommodations.numerical` turns on the dots
 * before each small number the server marked, for everything the player
 * draws. Engine-owned: nothing in the player turns it on or off. See
 * `Quantities`.
 */
export function LessonPlayer(props: Parameters<typeof LessonPlayerBody>[0]) {
  return (
    <QuantitiesOn.Provider value={Boolean(props.plan?.accommodations?.numerical)}>
      <LessonPlayerBody {...props} />
    </QuantitiesOn.Provider>
  );
}

function LessonPlayerBody({
  lesson: given,
  plan,
  review = false,
  reviewConceptId,
  reviewBack,
  live = false,
  finished: finishedOnOpen = false,
  partial = false,
  withdrawn = false,
  assignmentId,
  startAt = 0,
  placeUnknown = false,
  resumed = false,
  progressRow = null,
  lastWorkedAt = null,
  adaptSegments,
  depth,
  onStartAgain,
}: {
  lesson: Lesson;
  plan: AdaptationPlan | null;
  /**
   * The assignment this lesson was opened from, carried onto every progress
   * write. Absent for a lesson opened from the library - see
   * `useLessonProgress`, which omits rather than nulls it.
   */
  assignmentId?: string;
  /**
   * The lesson in the adaptation engine's vocabulary, for the mid-lesson
   * `in_lesson` read. Undefined for a mock, whose authored plan is richer than
   * anything the engine returns for ids it has never seen.
   */
  adaptSegments?: AdaptSegment[];
  /**
   * The lesson came from the backend, so its id is real and progress can be
   * written against it. False for the two authored mock lessons - writing
   * their invented ids would 404 and blame the network for our own fixture.
   */
  live?: boolean;
  /**
   * The child already finished this lesson, and is opening it again to look
   * back over it (design D22, 1 Oct). Writes no `in_progress` or `exited`, for
   * the same reason a review writes neither: a finished lesson reopened is
   * never marked unfinished. Finishing it again still reports completion.
   *
   * What the dashboard said before the first frame. A review sitting
   * (`reviewMode` on `POST /session`) is the same case - see `finished`.
   */
  finished?: boolean;
  /**
   * A saved copy missing its modules, closing recap or after-lesson check -
   * see `isPartialCopy`. Reaching its end is never written `completed` - see
   * `markComplete`. A package copy carrying all three is not partial.
   */
  partial?: boolean;
  /**
   * The saved copy this lesson is open from was withdrawn for safety since it
   * opened (L14) - see `useWithdrawnForSafety`. The child finishes the part
   * they are in; any move off it closes the lesson.
   */
  withdrawn?: boolean;
  /**
   * Segment to open on, from saved progress. Clamped by the caller; a review
   * session always opens at the top regardless.
   */
  startAt?: number;
  /**
   * Where the child got to could not be read, so `startAt` is a default and
   * not their place. The opening segment is then not written until they move.
   */
  placeUnknown?: boolean;
  /**
   * `startAt` IS THE CHILD'S OWN SAVED PLACE (17h; Lydia, 1 Dec, L112 c): the
   * route's word, false for a start again after a reroute. Part way in, the
   * lesson opens on "Welcome back" first - see `resumedPartWay`.
   */
  resumed?: boolean;
  /**
   * The child's newest progress row for this lesson, from the dashboard read
   * before the first frame: where the after-lesson check was left, and until
   * when (B82). Null when there is none or it could not be read.
   */
  progressRow?: CheckLeft | null;
  /** Passed to the review entry screen so its recency line is a fact. */
  lastWorkedAt?: string | null;
  /**
   * Review session (37d): the same player as a spaced-retrieval variant. Adds
   * only an entry screen, the REVIEW pill during, and its own completion
   * message (D40); the after-lesson assessment is skipped (the quick checks
   * are the recall).
   */
  review?: boolean;
  /** The concept a review session is for; absent on an ordinary lesson. */
  reviewConceptId?: string;
  /**
   * The Subject Detail page a review session was opened from, already checked
   * by `readReviewBack`. Leaving the review's entry screen and its "Done" go
   * back there (Olayinka, 14 Oct: back returns to where you came from - and
   * no frame names where a review ends). Absent, they go Home as before.
   *
   * Only those two. The in-session "Leave for now" keeps IA 31's Home, as it
   * does in every lesson, and an ordinary lesson never reads this.
   */
  reviewBack?: string;
  /**
   * The depth this session runs at, where it is known before it opens: the
   * server's reroute that "Let's try it another way" follows. Otherwise the
   * session says so itself when it opens - see `lowerDepth`.
   */
  depth?: "standard" | "lower";
  /**
   * SCRUM-181's "Let's try it another way": open the lesson afresh from this
   * zero-based segment, the server's reroute's place, at the reroute's
   * depth. Absent, the screen is not offered.
   */
  onStartAgain?: (
    segmentPosition: number,
    depth: "standard" | "lower",
  ) => void;
}) {
  /*
   * SCRUM-178: A LOWER-DEPTH SESSION READS EACH SEGMENT'S SIMPLER VERSION, and
   * the normal body where there is none (backend, 9 Oct) - see `atLowerDepth`.
   * From the first frame when the reroute already said so (SCRUM-181).
   * When it is the session's own answer, it lands after the first segment is
   * on screen, so it applies from the next segment entered - rewording the
   * text a child has started reading is the snap rule 7 forbids (the same
   * rule as `entryDensity`). Lower stays lower for the rest of the session.
   */
  const [lowerDepth, setLowerDepth] = useState(depth === "lower");
  const { lesson, simplified } = useMemo(
    () =>
      lowerDepth
        ? atLowerDepth(given)
        : { lesson: given, simplified: NOTHING_SIMPLIFIED },
    [given, lowerDepth],
  );
  /*
   * CALCULATIONS WHOSE SOLVER FAILED ON THIS DEVICE, and what it threw. Each
   * is its source text from then on, for the rest of the visit (Teslim, 19
   * Oct: "A renderer failure on the device should use the source body and
   * report the failure") - see `CalculationBoundary`. The segment itself is
   * swapped as it is entered, rather than special-cased on screen, so the
   * held forward chevron, the support dots, the pace chips and what the
   * engine is told the segment offers all follow from the one fact. Not the
   * lesson: a new lesson would rewrite the child's position for nothing.
   */
  const [failedCalcs, setFailedCalcs] = useState<ReadonlyMap<string, unknown>>(
    () => new Map(),
  );
  const asEntered = (s: LessonSegment) =>
    failedCalcs.has(s.id) ? asSourceText(s, SOLVER_FAILED) : s;
  // Every exit from the lesson - see `useLessonExit`.
  const exitTo = useLessonExit();
  // Whose route this is: an ending that names a teacher has a /me twin.
  const learnerRoute = useLearnerRoute();
  const hrefs = learnerHrefs(learnerRoute);
  // Where a review's entry and ending go - see `reviewBack`.
  const reviewDoneHref = reviewBack || hrefs.home;
  const total = lesson.segments.length;

  const planFor = (segmentId: string) =>
    plan?.segments.find((s) => s.segmentId === segmentId);

  // A LOCAL correlation id for the in-app lesson context (Ask Nevo reads it).
  // It is NOT the signal session any more: the ingest contract wants a UUID,
  // this is not one, and passing it here is what had every batch rejected 422.
  // Signals ride the backend's issued id - see `useSignals`.
  const [sessionId] = useState(
    () => `${review ? "review" : "lesson"}-${lesson.id}-${randomId()}`,
  );
  // ── Persisted progress ────────────────────────────────────────────────────
  // Nothing wrote a child's position down before this: closing the tab
  // returned a lesson to unstarted. `useLessonProgress` opens the session and
  // reports position; the two authored mocks opt out (`live`), because their
  // ids are invented and a 404 would be ours, not the network's.
  const progress = useLessonProgress(lesson.id, live, assignmentId);
  const { report: reportProgress } = progress;
  /*
   * A REVIEW SITTING IS A FINISHED LESSON REOPENED (Teslim's review mode,
   * 21 Oct; SCRUM-275 #3 with SCRUM-146). On a completed lesson `POST
   * /session` hands back the COMPLETED sitting with `reviewMode: true`, to
   * be opened "for review, not as a new adaptive sitting", and the lesson
   * stays completed. That is D22's "Look again" - `finished` - and not
   * `review`, which is 37d's spaced retrieval on one concept: its entry
   * screen, REVIEW marker, skipped check and scheduler outcome belong to a
   * due review, and no frame draws them on a finished lesson looked at again.
   *
   * The dashboard normally said so before the first frame - the server
   * decides a review from the same row (`isFinishedRow`) - so the opening
   * is already the top, and the opening is never moved once drawn. The
   * session's word covers what follows it: no in-lesson asks against the
   * ended sitting, nothing written that could demote it, no choices held.
   */
  const finished = finishedOnOpen || progress.opened?.reviewMode === true;
  /*
   * The server's reroute (SCRUM-178), off the completion write's answer: it
   * only ever comes back on a completed row, so the session it closes ended
   * completed - and says so even if the child starts again from the result,
   * before Continue would have said it. See the SCRUM-181 screen below.
   */
  const reroute = live ? rerouteFrom(progress.saved) : null;

  // Signals ride the BACKEND's session id, not the local one above - see
  // `useSignals`. Null until `POST /session` answers, which the hook holds for.
  // How the session ended travels on its envelope; set where it ends.
  const [ending, setEnding] = useState<SessionOutcome | null>(null);
  /*
   * WHAT THE CHILD SAW APPLIED (B42), counted where it reaches the screen:
   * the system's reshape of the text, a hint, and since B74 (8 Oct) a
   * Socratic panel rendered and a density spacing changed mid-session - not
   * the one the lesson opened on. Not offers, not instructions the screen
   * could not show, and not the child's own picks - which since 21 Oct is
   * every change of format: the engine's offer a modality change came from
   * is gone, and its recommendation is only a marker in the format group.
   * The count rides the session envelope and the moment feeds the engine's
   * cooldown - see `AppliedAdaptations`.
   */
  const applied = useRef<AppliedAdaptations>({ count: 0, lastAt: null });
  const noteApplied = useCallback(() => {
    applied.current.count += 1;
    applied.current.lastAt = performance.now();
  }, []);
  /*
   * S52: an answer refused because the lesson was taken off the child's list
   * (see `takenBack`, below). With the session's own refusal, the sitting
   * ends as left - `exited`, nothing completed - and the signal stream says
   * so (`refusedAs`).
   */
  const [answerRefused, setAnswerRefused] = useState<LessonWithdrawal | null>(null);
  const refusedAs = progress.withdrawn ?? answerRefused;
  const { trackEvent, lessonWithdrawn: batchWithdrawn } = useSignals(
    progress.sessionId,
    lesson.id,
    "lesson",
    ending ?? (refusedAs ? REFUSED_EXIT : null) ?? (reroute ? COMPLETED : null),
    applied,
  );
  const { setActiveLesson } = useLesson();

  // Assessment picks, captured for the Review Answers screen (a separate route).
  const reviewAnswers = useRef<ReviewAnswer[]>([]);

  // Publish the active session so surfaces outside the player (e.g. Ask Nevo)
  // can see what's being learned; cleared on unmount.
  useEffect(() => {
    setActiveLesson({ lessonId: lesson.id, sessionId, adaptationPlan: plan });
    return () => setActiveLesson(null);
  }, [lesson.id, sessionId, plan, setActiveLesson]);

  // Resuming opens on the saved segment; a review session replays the whole
  // thing, so it ignores the saved position - and so does a finished lesson
  // reopened (D22, D100 "Look again"), which opens at the top.
  const opening =
    !review && !finishedOnOpen && startAt > 0 && startAt < lesson.segments.length
      ? startAt
      : 0;
  const [index, setIndex] = useState(opening);

  /*
   * B82: A CHECK LEFT PART WAY OPENS STRAIGHT BACK INTO IT, on the question it
   * was left at, while the server still says it can be picked up. Read off the
   * dashboard's row, which is in hand before this first frame - so the child
   * is never shown the last segment first, or moved under. Past the server's
   * deadline this is null and the check starts fresh when they reach it. Not
   * for a review, a finished lesson or the walkthrough, which resume no check.
   */
  const [checkOpensAt] = useState<number | null>(() => {
    const count = lesson.assessment?.questions.length ?? 0;
    return live && !review && !finished && count > 0
      ? checkResumeAt(progressRow, count)
      : null;
  });

  const first = lesson.segments[opening];
  const firstPlan = planFor(first.id);

  /*
   * THE ENGINE'S DENSITY LEVEL, READ ON THE WAY INTO A SEGMENT (D25), and held
   * for that visit.
   *
   * Rendered only as spacing - see `densitySpacing`. Read at the boundary
   * rather than live because the mid-lesson read is asked as a child arrives,
   * so its answer lands a moment after the segment has drawn: applied live,
   * the gaps would visibly shift under a child who had just started reading,
   * which is the snap rule 7 forbids. A newer answer reaches the next segment
   * entered. Keyed by segment, like `chunkRead`, so it cannot outlive one.
   */
  const [entryDensity, setEntryDensity] = useState<{
    segmentId: string;
    level: DensityLevel | null;
  }>(() => ({ segmentId: first.id, level: firstPlan?.densityLevel ?? null }));
  /*
   * WHAT THE CHILD CHOSE, this sitting (SCRUM-272, K4): each segment's
   * format, and the pace of the text for the whole lesson.
   *
   * TWO SCOPES (Lydia, 22 Oct: "depth holds for the lesson, format is per
   * section"; the server since 741685e). Never about the child (rule 1): a
   * format is about one section of one lesson, and a pace about this one
   * lesson. Lydia, 21 Oct: "A reload keeps the child's chosen version ...
   * held server-side rather than in browser storage." So both are held on
   * the server (`saveSegmentChoice`) and read back from there: from the
   * lesson read, which is in hand BEFORE THIS FIRST FRAME, so a reload opens
   * in them with nothing changing on screen (rules 6 and 7) - and then from
   * the sitting itself, below. Never from the device.
   *
   * Only for a live lesson the child is working through. A review, or a
   * finished lesson opened again, is a new sitting on work that ended - the
   * choices read belong to that ending (Lydia, 19 Oct: it "resets when the
   * lesson ends") - and the signed-out walkthrough has no sitting at all.
   * Nor is the lesson read's taken for "Let's try it another way" (`depth`),
   * which opens a new, rerouted sitting: the lesson was read under the old
   * one, and that sitting's own word arrives with it, below.
   */
  const choicesHeld = live && !review && !finished;
  const readHeld = choicesHeld && depth === undefined;
  /*
   * THE CHILD'S PACE (the navy chip), FOR THE LESSON: Simplify, Expand or
   * Slower, "holds for the current lesson and resets after" (design 18 Sep;
   * Lydia, 17 and 22 Oct). Separate from the system's density - the engine's
   * instruction or the segment plan's, and NOTHING when neither gave one
   * (D23, below) - which renders as the violet chip and supplies the view
   * until the child overrides. Both can show at once.
   *
   * The sitting's one value (`LessonChoice`), as the read shows it on its
   * sections - see `lessonPace`: a section showing the standard text only
   * because it has no approved rewrite does not clear it.
   */
  const [density, setDensity] = useState<Density | null>(() =>
    readHeld ? lessonPace(given.segments.map((s) => s.chosen)) : null,
  );
  /*
   * MORE SUPPORT ON A CALCULATION, the sitting's one value (`LessonChoice`,
   * 8c67353) as the read shows it on its sections, like the pace above. The
   * child's own, held on the server - see `pickMoreSupport`.
   */
  const [moreSupport, setMoreSupport] = useState(() =>
    readHeld ? lessonMoreSupport(given.segments.map((s) => s.chosen)) : false,
  );
  // Picked since the lesson opened: newer than either read.
  const [supportPicked, setSupportPicked] = useState(false);
  // Each segment's FORMAT. The read's pace is the lesson's, above, so none
  // is kept per segment here.
  const [chosen, setChosen] = useState<ReadonlyMap<string, ChosenVersion>>(
    () =>
      new Map(
        readHeld
          ? given.segments.flatMap((s) =>
              s.chosen?.modality
                ? [[s.id, { modality: s.chosen.modality }] as const]
                : [],
            )
          : [],
      ),
  );
  // Segments the child picked on this visit: newer than either read.
  const [pickedOn, setPickedOn] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [modality, setModality] = useState<Modality>(() =>
    openingModality(
      first,
      firstPlan?.startModality,
      chosen.get(first.id)?.modality,
    ),
  );

  // Segments whose Quick Check has been answered correctly — only a correct
  // answer spends the check (a miss offers Try again).
  /*
   * FIRST answers in a review session, kept only to tell the scheduler how
   * recall went. Cleared with the session; never rendered to the child.
   *
   * First and not final, because a missed inline check re-opens until it is
   * passed - so "passed" is true of everyone by the end and would report
   * perfect recall for a child who got it wrong twice.
   */
  const firstAnswers = useRef<Map<number, boolean>>(new Map());
  /*
   * The inline checks, by segment: how many picks it took and whether a hint
   * was showing first - what B28's `outcome` reports. A review skips the
   * after-lesson questions, so these are the only answers it ever has.
   */
  const checkRecall = useRef<Map<string, RecallEvidence & { picks: number }>>(
    new Map(),
  );
  // Segments whose hint - or guided questions - were on screen, for
  // `after_hint`.
  const hintedSegments = useRef<Set<string>>(new Set());
  const [passedChecks, setPassedChecks] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /*
   * AND THE ONES PASSED BEFORE THIS PAGE LOADED (24 Oct production run, item
   * 4: The Periodic Table's section 4 was asked again after a reload, though
   * the server had marked it right). Passed is the SERVER'S MARK - a stored
   * quick-check answer to this section's own question with `correct: true` -
   * read back once the sitting opens, and nothing counted or decided here
   * (rule 3). The whole lesson's answers, not one sitting's, because that is
   * how the server's own comprehension gate counts a pass
   * (`gate_for_position`); its `GET .../comprehension` names no passes while
   * the gate is off, which it is in production, so it cannot be the source.
   * Unread, every check is asked as it was before (rule 5).
   *
   * Only for a live lesson the child is working through, as `choicesHeld`:
   * a finished lesson opened again is a sitting on work that ended.
   */
  /*
   * HOW MANY OF A SECTION'S CHECKS ARE BEHIND THE CHILD, in order (Lydia, 23
   * Oct #1: asked one after another, each gating on its own). A section is
   * passed - `passedChecks` - once every one is. A check is passed by a right
   * answer alone, the server's mark read back or the sheet's own, and nothing
   * is counted here beyond which of them that is (rule 3).
   */
  const [checksDone, setChecksDone] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  );
  /*
   * THE SERVER'S OWN GATE, WHERE IT HAS SPOKEN (`comprehensionGate`): while it
   * is on (`required`), whether the section can be left (`canAdvance`) is its
   * word, followed over anything decided here. By section, from each check
   * answer's reply and the sitting's read as it opens. Where it is off or
   * unsaid, the check's own `holds` decides (Lydia, 26 Oct).
   */
  const [serverGates, setServerGates] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const noteServerGate = (fallbackSegment: string, gate?: ComprehensionGate | null) => {
    if (gate?.required !== true) return;
    const segmentId = gate.segmentId ?? fallbackSegment;
    setServerGates((prev) => new Map(prev).set(segmentId, gate.canAdvance));
  };
  /**
   * The checks put to the child on this page, by `checkKey`. One that does not
   * hold is behind them once it has been asked.
   */
  const askedChecks = useRef<Set<string>>(new Set());
  /*
   * The section whose check was just answered right, its way on not yet
   * taken: the sheet stays on that check, with "Next check" or "Finish",
   * until it is - see `checkShown`.
   */
  const [rightOn, setRightOn] = useState<string | null>(null);
  // Once a lesson: the read is the server's word as the sitting opened, and a
  // pass made after it is added where the answer lands.
  const passesAsked = useRef<string | null>(null);
  const sittingOpen = Boolean(progress.opened);
  useEffect(() => {
    if (!choicesHeld || !sittingOpen || passesAsked.current === lesson.id) {
      return;
    }
    passesAsked.current = lesson.id;
    lessonsApi
      .attempts(lesson.id)
      .then((rows) => {
        const right = new Set(
          rows.flatMap((r) =>
            r.source === "checkpoint" && r.correct === true ? [r.questionId] : [],
          ),
        );
        /*
         * A SECTION'S CHECKS ARE ASKED IN ORDER, so what it has behind it is
         * the run of them from the first that the server marked right: a
         * section with every one is passed, and one part way opens on the
         * first it has not.
         */
        const done = new Map<string, number>();
        const passed: string[] = [];
        for (const s of lesson.segments) {
          const checks = checksOf(s);
          let n = 0;
          while (n < checks.length && checks[n].id && right.has(checks[n].id!)) n++;
          if (n === 0) continue;
          done.set(s.id, n);
          if (n === checks.length) passed.push(s.id);
        }
        if (done.size === 0) return;
        setChecksDone((prev) => {
          const next = new Map(prev);
          for (const [id, n] of done) next.set(id, Math.max(n, prev.get(id) ?? 0));
          return next;
        });
        if (passed.length === 0) return;
        setPassedChecks((prev) => new Set([...prev, ...passed]));
      })
      .catch(() => {});
  }, [choicesHeld, sittingOpen, lesson]);
  const [checkOpen, setCheckOpen] = useState(false);
  /*
   * S75, L112 (f): BOREDOM'S STEP-UP, by section: the harder item the engine
   * chose, as a check, and the part its answer is marked under - the item's
   * own, which can be an earlier one. See the step-up's effect below.
   */
  const [stepUps, setStepUps] = useState<
    ReadonlyMap<string, { check: QuickCheck; segmentId: string }>
  >(() => new Map());
  /*
   * ONCE A SECTION, AND THIS IS A DE-DUPLICATION, NOT A THRESHOLD (the Hub,
   * 10 Dec). The engine says `stepUp` on every reply while it judges the
   * child under-challenged, and the server does not refuse a second ask: it
   * would return the same item until it is passed (step_up.py, e820f78). Filed
   * as S129; if the server comes to answer a repeat `available: false`, this
   * goes.
   */
  const stepUpAsked = useRef<Set<string>>(new Set());
  /** Sections whose check sheet has opened this visit - see the step-up. */
  const sheetOpenedOn = useRef<Set<string>>(new Set());
  /** Sections whose step-up was reported offered (`step_up_offered`). */
  const stepUpOffered = useRef<Set<string>>(new Set());
  /*
   * B94 / SCRUM-241: THE SERVER HANDING A CHILD OFF FROM A QUICK CHECK to the
   * Socratic panel (38a), with the prompts it sent. `run` remounts the panel
   * for each hand-off, so a second one arrives open as the first did.
   * `answeredRight` is read where the reply lands, which state is not: a
   * hand-off for an earlier miss arriving after a right answer is moot.
   *
   * A HAND-OFF MOVES NO ONE PAST THE CHECK (Lydia's gate, 23 Oct: no advance
   * on a wrong check, and the break is the only valve). It used to: taking
   * it marked the check moved past, and the panel's Keep going - or Next
   * under it - went on into the next part with the check still failed (the
   * hub, 14 Nov, as Chidi on Osmosis). The panel now ends back at the check,
   * asked afresh (`backToCheckAfterHandoff`).
   */
  const [handoff, setHandoff] = useState<{
    segmentId: string;
    run: number;
    prompts: PanelPrompt[];
  } | null>(null);
  /**
   * Bumped to ask the check on screen afresh: its sheet remounts with nothing
   * picked, as Next opens a check after a tap out.
   */
  const [askedAfresh, setAskedAfresh] = useState(0);
  /**
   * A HAND-OFF ON OFFER, NOT OPENED (Lydia, 7 Nov, her 12: "The box offers,
   * the child takes it"). The server's hand-off at the third miss is kept
   * here, and the check shows "Talk it through"; only the child's tap opens
   * the panel (`takeHandoff`). A right answer since withdraws it.
   */
  const [offeredHandoff, setOfferedHandoff] = useState<{
    segmentId: string;
    prompts: PanelPrompt[];
  } | null>(null);
  const answeredRight = useRef<Set<string>>(new Set());
  // Segments whose hand-off panel has been counted as applied (B74).
  const handoffsApplied = useRef<Set<string>>(new Set());
  // Segments are the lesson itself; the assessment takes over the screen once
  // the last segment is done (growth framing — never a score), then completion.
  // Review sessions open on their entry screen first (37d).
  /*
   * A LESSON STOPPED PART WAY OPENS ON "WELCOME BACK" (17h; Lydia, 1 Dec,
   * L112 c): reopened at the child's own saved place (`resumed`, never a
   * default `placeUnknown` gave), past its first section. Not a review or a
   * finished lesson, which open at the top (`opening` is 0), and not a check
   * left part way, which opens straight back into its question (B82). The
   * lesson starts on "Carry on from here": until then no section is on
   * screen, so its clock, its focus events and the engagement signals - all
   * kept to the segments phase - count nothing (rule 4's clock included).
   */
  const resumedPartWay = resumed && !placeUnknown && opening > 0;
  const [phase, setPhase] = useState<
    "review-entry" | "resume-entry" | "segments" | "assessment" | "complete"
  >(
    review
      ? "review-entry"
      : checkOpensAt !== null
        ? "assessment"
        : resumedPartWay
          ? "resume-entry"
          : "segments",
  );
  // Exiting mid-lesson goes through the leave dialog, not straight out.
  const [leaveOpen, setLeaveOpen] = useState(false);
  /** 17h's "Start this lesson again" is on its way to the server (S48). */
  const [startingAgain, setStartingAgain] = useState(false);
  /**
   * The start again's open was refused for good, as the first open can be:
   * the lesson's nothing-state (the Hub, 10 Dec).
   */
  const [startAgainRefused, setStartAgainRefused] = useState(false);
  /*
   * THE ENDING'S PICTURE, FETCHED WHILE THERE IS A CONNECTION. The completion
   * screen and the offline ending both draw it, and either can come after the
   * connection has dropped. Held for the life of the player, which is what
   * keeps it to hand.
   */
  const endingPicture = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    endingPicture.current ??= preloadSettlingCharacter();
  }, []);

  // Position, on every move - including the ones that go through a module
  // boundary or a break, which is why this watches `index` rather than
  // hooking each call site.
  /*
   * A REVIEW SESSION MUST NOT DEMOTE THE LESSON IT IS REVIEWING.
   *
   * This wrote `in_progress` at the current segment on every move, with no
   * regard for whether it was a review. A review is spaced retrieval on a
   * lesson the child has already FINISHED (37d) - so opening one rewrote a
   * completed lesson as `in_progress, segment 0` on the very first frame.
   *
   * Finishing the review put the completion back. Leaving it partway did not:
   * the lesson stayed demoted, came back on Home as unfinished work to pick
   * up, and the child was invited to redo work they had done. The record of
   * having completed it was simply gone.
   *
   * The review's own outcome belongs to the scheduler
   * (`POST /api/scheduler/record-review`, sent at the end - see below), not to
   * the lesson's progress, so a review leaves that progress alone rather than
   * overwrite it with something false.
   */
  // An unknown place opens at the top, and the top is not a position: it is
  // written once the child moves, never over the place they really reached.
  const unplacedAt = useRef<number | null>(placeUnknown ? opening : null);
  useEffect(() => {
    // A finished lesson reopened is the same case - see `finished`.
    if (review || finished) return;
    if (unplacedAt.current === index) return;
    unplacedAt.current = null;
    const pos = modulePositionFor(lesson, index);
    reportProgress(LESSON_STATUS.IN_PROGRESS, {
      segment: index,
      ...(pos ? { module: pos.moduleIndex } : {}),
    });
  }, [lesson, index, review, finished, reportProgress]);

  // Completion. Reported once, however the child leaves the finished lesson.
  //
  // This was keyed on `phase === "complete"` alone, which quietly missed a
  // whole exit: from the assessment result a child can tap "Review answers"
  // instead of "Done", which routes them away WITHOUT the phase ever reaching
  // "complete". They had played every segment and answered every question, and
  // the lesson stayed `in_progress` forever - while the review screen they
  // landed on told them "Your progress is saved".
  //
  // So completion is a function both exits call, not a side effect of one of
  // them. The ref keeps it idempotent.
  /*
   * A PARTIAL COPY IS NEVER COMPLETED (Lydia, 6 Oct): "A lesson played
   * offline without its modules, recap and after-lesson check is not
   * recorded as completed, and it comes back when the child is next online."
   * Booked complete, the engine would teach this child from a check that
   * never happened. Since B85 a package copy carries all three and completes
   * as usual; one that does not, or one saved before 8 Oct, is partial. Its
   * end is written `exited` at the last segment instead -
   * the furthest place, and how they left - so it comes back on Home and
   * opens there online, with its check. The signal session ends the same way
   * (`finishedAs`). A review or a finished lesson reopened writes nothing,
   * as neither ever writes `exited`.
   */
  const completionReported = useRef(false);
  const markComplete = useCallback(() => {
    if (completionReported.current) return;
    completionReported.current = true;
    const last = Math.max(0, lesson.segments.length - 1);
    if (partial) {
      if (review || finished) return;
      const pos = modulePositionFor(lesson, last);
      reportProgress(LESSON_STATUS.EXITED, {
        segment: last,
        ...(pos ? { module: pos.moduleIndex } : {}),
      });
      return;
    }
    reportProgress(LESSON_STATUS.COMPLETED, { segment: last });
  }, [lesson, reportProgress, partial, review, finished]);
  // How the signal session ends when the child reaches the end: completed,
  // or - for a partial copy, above - exited at the last segment.
  const finishedAs = useMemo<SessionOutcome>(
    () =>
      partial
        ? {
            completionStatus: "exited",
            exitPosition: lesson.segments[lesson.segments.length - 1].id,
          }
        : COMPLETED,
    [partial, lesson],
  );

  useEffect(() => {
    if (phase !== "complete") return;
    markComplete();
  }, [phase, markComplete]);

  /*
   * B49: A CHECK LEFT PART WAY REOPENS WHERE IT WAS LEFT, the same day.
   * Decided once: as the lesson opens (B82, `checkOpensAt`), or as the child
   * moves into the check - see `beginCheck`. Nothing about what landed before
   * rides with it: how the check went is the server's `resultState` (B98).
   */
  const [checkResume, setCheckResume] = useState<{ at: number } | null>(() =>
    checkOpensAt === null ? null : { at: checkOpensAt },
  );
  // The answers still on their way, which the completion waits for.
  const attemptWrites = useRef<Promise<unknown>[]>([]);

  /*
   * B26: THE CHECK-IN'S OUTCOME comes back on the completion write, so it is
   * kept here for the summary, which is its own route and reads this copy
   * before the dashboard row's (B84).
   */
  const savedRow = progress.saved;
  useEffect(() => {
    if (!live) return;
    const outcome = checkOutcomeFrom(savedRow);
    if (outcome) saveCheckOutcome(lesson.id, outcome);
  }, [live, lesson.id, savedRow]);

  /*
   * TELL THE SCHEDULER HOW THE REVIEW WENT. Once, at the end, and only when
   * there is something true to say.
   *
   * `POST /api/scheduler/record-review` was deliberately unwired on the
   * grounds that `recallSuccessful` needs a question and there was none to
   * ask. Lessons now carry checkpoints and a four-question assessment, so a
   * review asks and the answers are marked - and the concept it was opened for
   * arrives on the URL from the due-review chip.
   *
   * ONLY THE QUESTIONS ABOUT THE CONCEPT UNDER REVIEW COUNT. A review is
   * spaced retrieval on ONE concept; crediting it with a right answer about a
   * different one is inventing a signal in a smaller shape. If none of the
   * questions was tagged with it - or the child was never asked - nothing is
   * sent at all, because there is no evidence either way and a cheerful
   * outcome for reaching the end is exactly what Zero-Tag exists to stop.
   *
   * What is sent is B28's `outcome` - what happened, not a mark - and the
   * server decides whether it counts as recall. Since d461b60 it decides
   * that for a student from the answers it marked in the named sitting, and
   * answers `recallSuccessful: null` - and the screen says one line whatever
   * it answers (Lydia, 26 Oct #8): see `reviewCompletionCopy`.
   *
   * A failure is not announced. The scheduler missing one outcome costs a
   * slightly wrong interval; telling a child their review did not count would
   * be worse and is not true - they did the work. The completion screen simply
   * claims nothing the scheduler did not confirm.
   */
  /*
   * 37a's indicator, sourced from the scaffolds engine where a concept exists.
   * Null on an ordinary lesson, and null on a read that did not answer.
   */
  const conceptScaffold = useScaffoldLevel(reviewConceptId);

  /*
   * What a teacher wrote when they set this lesson. Null for a lesson opened
   * from the library, which has no assignment to carry one.
   */
  const teacherNote = useAssignmentNote(assignmentId);

  /*
   * DECIDED BY THE MOVE THAT FINISHES THE REVIEW, not by an effect on the
   * phase, because the completion screen waits on the answer (D40): what it
   * may claim is what the scheduler said back. See `reviewCompletionCopy`.
   *
   * SENT ONCE THAT SITTING'S COMPLETION HAS LANDED, AND NAMING IT (Teslim's
   * 19 Oct contract, `RecordReviewRequest.sessionId`). For a student the
   * server reads the answers it marked in a COMPLETED session; sent with no
   * id beside the completion write, it took the latest completed sitting on
   * the concept - an older one - or answered 409 `review_evidence_required`.
   * So it waits for `completionSaved` and sends this sitting's own id. A
   * review that is never written completed - an authored mock, which opens
   * no session, or a partial offline copy (`markComplete`) - has no sitting
   * to name, and sends nothing.
   */
  const reviewRecorded = useRef(false);
  const [reviewRecord, setReviewRecord] = useState<ReviewRecord>({
    state: "unsent",
  });
  /** What the finishing move found to say, until its sitting's completion lands. */
  const [reviewOwed, setReviewOwed] = useState<{
    studentId: string;
    conceptId: string;
    outcome: ReviewOutcome;
  } | null>(null);
  const reviewSent = useRef(false);
  const reviewSitting = progress.sessionId;
  const reviewSittingSaved = progress.completionSaved;
  useEffect(() => {
    if (!reviewOwed || reviewSent.current) return;
    if (!reviewSittingSaved || !reviewSitting) return;
    reviewSent.current = true;
    schedulerApi
      .recordReview({ ...reviewOwed, sessionId: reviewSitting })
      .then((response) => setReviewRecord({ state: "recorded", response }))
      .catch(() => setReviewRecord({ state: "failed" }));
  }, [reviewOwed, reviewSitting, reviewSittingSaved]);
  /*
   * A completion that did not land leaves nothing for the scheduler to read,
   * so the heading is not held for it: it says what is true of everyone who
   * got here. Sent all the same if the completion lands later.
   */
  const reviewShown: ReviewRecord =
    reviewRecord.state === "pending" && progress.completionFailed
      ? { state: "failed" }
      : reviewRecord;
  const recordReview = () => {
    if (!review || !reviewConceptId) return;
    if (!live || partial) return;
    if (reviewRecorded.current) return;
    const studentId = getSession()?.userId;
    if (!studentId) return;

    const questions = lesson.assessment?.questions ?? [];
    /*
     * THE INLINE CHECKS COUNT TOO, and in a review they are all there is.
     * This read only the after-lesson questions - which a review skips by
     * design - so `onThisConcept` was always empty and the outcome was never
     * sent, however the child did.
     *
     * An after-lesson question has no second try - a miss moves on - so its
     * first answer is the whole of the evidence.
     */
    const onThisConcept: RecallEvidence[] = [
      ...questions.map((q, i) => {
        const first = firstAnswers.current.get(i);
        return {
          conceptId: q.conceptId,
          evidence:
            first === undefined
              ? undefined
              : { rightOnPick: first ? 1 : null, hinted: false },
        };
      }),
      ...lesson.segments.flatMap((s) =>
        checksOf(s).map((check, at) => ({
          conceptId: check.conceptId,
          evidence: checkRecall.current.get(checkKey(s.id, check, at)),
        })),
      ),
    ].flatMap((q) =>
      q.conceptId === reviewConceptId && q.evidence ? [q.evidence] : [],
    );
    const outcome = reviewOutcome(onThisConcept);
    if (!outcome) return;

    reviewRecorded.current = true;
    setReviewRecord({ state: "pending" });
    setReviewOwed({ studentId, conceptId: reviewConceptId, outcome });
  };
  // SCRUM-101: the segment index the player is about to enter across a module
  // boundary. Non-null takes over the screen with the boundary landing; the
  // student's continue completes the move.
  const [boundaryTo, setBoundaryTo] = useState<number | null>(null);
  /*
   * ARRIVING AT A BOUNDARY IS ARRIVING IN THE NEXT MODULE.
   *
   * The position effect above watches `index`, which does not move until the
   * child leaves this screen - so a child who closed the app here resumed on
   * the last segment of the module they had just finished, and met the same
   * boundary again. The place written is the one the boundary opens onto.
   */
  useEffect(() => {
    if (review || finished || boundaryTo === null) return;
    const pos = modulePositionFor(lesson, boundaryTo);
    reportProgress(LESSON_STATUS.IN_PROGRESS, {
      segment: boundaryTo,
      ...(pos ? { module: pos.moduleIndex } : {}),
    });
  }, [lesson, boundaryTo, review, finished, reportProgress]);
  // Break module (frame 18): a plan-delivered break takes over the screen on
  // the way out of its segment; finishing it resumes the interrupted advance.
  // One break per segment - taken breaks never re-trigger on a back-and-forth.
  const [breakActive, setBreakActive] = useState<BreakType | null>(null);
  const breaksTaken = useRef<Set<string>>(new Set());
  // Where the active break came from: "advance" resumes the interrupted move,
  // "offer" returns to the same segment. A module boundary offers none (D91).
  // Trigger travels into `break_start`.
  const breakOrigin = useRef<
    | "advance"
    | "offer"
    | "check"
    | "assessment"
    | "leave"
    | "reading"
    | "readingEnd"
  >("advance");
  /**
   * 17e's pause, up as its own screen (`ReadingPauseScreen`): on the part it
   * belongs to, the group to come back on, and whether it is the one after
   * the reading's last group, on Next, or one between groups.
   */
  const [readingPause, setReadingPause] = useState<{
    segmentId: string;
    at: number;
    end: boolean;
  } | null>(null);
  /** Parts whose end-of-reading pause has been answered, this sitting. */
  const [endPausedOn, setEndPausedOn] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /**
   * Where a break taken from the reading's pause card (L7) comes back to: the
   * group after the pause, on the part it was taken on. The break screen takes
   * the lesson's place, so the reading would otherwise start again at its
   * first group. Let go of with any move to another part.
   */
  const [readingResume, setReadingResume] = useState<{
    segmentId: string;
    at: number;
  } | null>(null);
  /**
   * 37c: the attention accommodation's rest between parts, as a state of the
   * player (the Lesson Player Frame's `rest`) - the part it was taken on, and
   * the part to come back at. Let go of with any move to another part.
   */
  const [readingRest, setReadingRest] = useState<{
    segmentId: string;
    at: number;
  } | null>(null);
  /**
   * Where the child tapped out of the end-of-lesson check (Lydia, 16 Nov):
   * the next question to ask, for when they move on into it again this visit.
   */
  const tappedOutOfCheckAt = useRef<number | null>(null);
  const breakTrigger = useRef<string>("adaptation_plan");
  /**
   * The child's own break on a calculation, taken in place (see
   * `CalculationBreak`): the section it was taken on, for the card, and in
   * the ref what ending it owes - the sitting's return, or our own
   * `break_end`, and since when.
   */
  const [calcBreakOn, setCalcBreakOn] = useState<string | null>(null);
  const calcBreak = useRef<{
    segmentId: string;
    asked: { sitting: string; started: Promise<boolean> } | null;
    since: number;
  } | null>(null);
  // Break OFFERS (B.7/§4): spent per segment, whoever made them. Declining
  // spends; the same segment never re-asks.
  /*
   * THERE IS NO CLIENT TIMER ANY MORE. A 20-minute clock here offered breaks
   * the engine had not decided - when it said no, when the read failed, and
   * in reviews - and frontend §5b is plain that the timing is never ours. It
   * was also spent once per lesson, so after one offer every break the ENGINE
   * suggested was dropped for the rest of it. Absent an engine offer, nothing
   * is offered (rule 5).
   */
  const [spentBreakOffers, setSpentBreakOffers] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Hints the child closed, by segment and hint - see `hintHere`.
  const [closedHints, setClosedHints] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Hint cards that have come into view, keyed the same way (B131).
  const [seenHints, setSeenHints] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /*
   * WHAT THE ENGINE IS TOLD THE CHILD DID, as counts - see `RuntimeState`.
   * State rather than refs because the request is built from what renders.
   */
  /*
   * NO OFFER IS COUNTED ANY MORE. The declines, the offer shown on this
   * segment and the segments since one was described the engine's separate
   * suggestion pill, which is gone (SCRUM-271 amended, 21 Oct) - so they go up
   * as what is now true of every sitting: nothing declined, nothing shown,
   * none since. A pick in the format group is the child's own and is not a
   * decline of anything, whatever the marker sits on.
   */
  const [observed, setObserved] = useState({
    replays: 0,
    consecutiveErrors: 0,
    breaksTaken: 0,
  });
  const noteAnswer = (correct: boolean) =>
    setObserved((o) => ({
      ...o,
      consecutiveErrors: correct ? 0 : o.consecutiveErrors + 1,
    }));
  // Transient post-answer note that greets the next segment, then fades.
  const [feedback, setFeedback] = useState<string | null>(null);
  // Calculation segments the student has co-constructed to completion — the
  // forward chevron stays gated until the answer assembles (17b §11).
  const [solvedCalcs, setSolvedCalcs] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const segment = asEntered(lesson.segments[index]);
  /*
   * /me: the parts the safety check held just before this section (ME-K27),
   * marked at its top, where they would have been. The first section takes
   * those held at the start.
   */
  const heldHere = (lesson.heldParts ?? []).filter(
    (part) => part.after === (index === 0 ? null : lesson.segments[index - 1]?.id),
  );
  /*
   * THE CHECK THE SHEET ASKS on this section: the first not yet behind the
   * child, or - while a right answer's way on is still to be taken - the one
   * just answered, so "Next check" or "Finish" stays with it. A section's last
   * check stays the one shown once it is passed. Null with no check at all.
   */
  const ownChecks = checksOf(segment);
  const stepUpHere = stepUps.get(segment.id);
  const checksHere = stepUpHere ? [...ownChecks, stepUpHere.check] : ownChecks;
  const checkShown = (() => {
    if (checksHere.length === 0) return null;
    const done = checksDone.get(segment.id) ?? 0;
    const at = Math.min(
      rightOn === segment.id ? done - 1 : done,
      checksHere.length - 1,
    );
    return { check: checksHere[Math.max(0, at)], at: Math.max(0, at) };
  })();
  /*
   * WHETHER THE CHECK ON SHOW HOLDS THE CHILD (Lydia, 26 Oct; Olayinka's go,
   * 30 Oct): the server's gate where it is on, and otherwise only a check
   * whose key a person wrote or a teacher reviewed (`holds`). A generated,
   * unreviewed key never gates - 424 checks across 30 older lessons, until
   * each lesson's checks are signed off.
   */
  const shownHolds = !checkShown
    ? false
    : serverGates.has(segment.id)
      ? serverGates.get(segment.id) === false
      : checkShown.check.holds;
  // `checkKey`'s key, as a string made here: handing the check itself on
  // during render reads to the compiler as the lesson's data being changed.
  const shownKey = checkShown
    ? `${checkShown.check.id ?? `${segment.id}:${checkShown.at}`}`
    : null;
  // A check is asked once the sheet has opened on it.
  useEffect(() => {
    if (checkOpen && shownKey) askedChecks.current.add(shownKey);
  }, [checkOpen, shownKey]);

  /*
   * THE PACE HELD ON THE SECTION ON SCREEN as the sitting's word lands with a
   * different one (rule 7, below) - for this visit to it and no longer: it
   * goes as the child moves on, or picks a pace of their own.
   */
  const [paceHeld, setPaceHeld] = useState<{
    segmentId: string;
    density: Density | null;
  } | null>(null);
  // A pace the child picked since the lesson opened: newer than either read.
  const [pacePicked, setPacePicked] = useState(false);
  /*
   * THE PACE ON THIS SEGMENT: the lesson's (above), unless the sitting's
   * word landed with another while this segment was on screen - then the one
   * it was showing, until the child leaves it.
   */
  const manualDensity: Density | null =
    paceHeld?.segmentId === segment.id ? paceHeld.density : density;

  /*
   * THE SITTING'S OWN WORD ON WHAT WAS CHOSEN (K4): `POST /session`'s
   * `deliveryState`, which answers a moment after the first frame - each
   * section's format in `segmentChoices`, and the lesson's pace in
   * `lessonPreferences` (741685e). Where it differs from the lesson read, it
   * wins - but not on the section already on screen, which is never flipped
   * under the child (rule 7), and not where the child has picked since.
   * Taken once per answer, as it lands, rather than in an effect, so no
   * frame shows the older read.
   *
   * `segmentChoices` carry the format and nothing else now, so they never
   * touch the pace. A sitting that says nothing about pace (a server from
   * before `lessonPreferences`) leaves the read's.
   */
  const sittingState = choicesHeld ? progress.opened?.deliveryState : undefined;
  const [sittingTaken, setSittingTaken] = useState<object | null>(null);
  if (sittingState && sittingTaken !== sittingState) {
    setSittingTaken(sittingState);
    const formats = sittingState.segmentChoices;
    if (formats) {
      setChosen((prev) =>
        withSessionChoices(
          prev,
          formats,
          lesson.segments.map((s) => s.id),
          (id) => id === segment.id || pickedOn.has(id),
        ),
      );
    }
    const pace = sittingState.lessonPreferences
      ? paceOf(sittingState.lessonPreferences)
      : undefined;
    if (pace !== undefined && !pacePicked && pace !== density) {
      if (paceHeld?.segmentId !== segment.id) {
        setPaceHeld({ segmentId: segment.id, density: manualDensity });
      }
      setDensity(pace);
    }
    // More support, the same way: the sitting's word, unless picked since.
    const support = moreSupportOf(sittingState.lessonPreferences);
    if (support !== undefined && !supportPicked && support !== moreSupport) {
      setMoreSupport(support);
    }
  }

  /*
   * A CALCULATION THE CHILD IS GIVEN AS TEXT IS REPORTED, as they meet it:
   * one the engine chose as co-construction that this app refused
   * (`calculationFor`), or one whose solver failed here - with the engine's
   * mechanism named (S35). Once per segment a page - `clientErrors`.
   */
  const fellBack = segment.calculationRefused;
  const failure = failedCalcs.get(segment.id);
  const meant = segment.mechanism;
  useEffect(() => {
    if (fellBack === undefined) return;
    reportCalculationFallback({
      lessonId: lesson.id,
      segmentId: segment.id,
      reason: fellBack,
      ...(meant === undefined ? {} : { mechanism: meant }),
      ...(failure === undefined ? {} : { error: failure }),
    });
  }, [lesson.id, segment.id, fellBack, meant, failure]);

  /**
   * The engine's mid-lesson read, asked at each segment boundary and when the
   * child does something it reports.
   *
   * The engine decides whether a break is warranted and WHICH; nothing on
   * this side primes or times one.
   *
   * Only observed facts are sent. Engagement and comprehension scores would
   * unlock more of the engine and would have to be invented, so they are not
   * sent at all - see `RuntimeSignals`.
   */
  const runtime = useRuntimeAdaptation(
    lesson.id,
    adaptSegments,
    // Not for a visit that opened in the check (B82): the child never sees a
    // segment, and the engine must not be told they arrived on one. Nor for a
    // finished lesson reopened, whose sitting has ended (Teslim, 21 Oct: "use
    // review mode rather than sending in-lesson adaptation calls against that
    // ended sitting") - see `finished`. Nor on /me, where the route answers
    // 403 until ME-K1 opens it: no plan arrives, and absence is the answer.
    live &&
      !review &&
      !finished &&
      checkOpensAt === null &&
      learnerRoute !== "me",
    // The BACKEND's sitting, not the local correlation id above: the engine
    // refuses an `in_lesson` read without it - see `useRuntimeAdaptation`.
    progress.sessionId,
    {
      currentSegmentId: segment.id,
      currentModality: modality,
      availableModalities: segment.modalities,
      midpointReached: index >= Math.floor(lesson.segments.length / 2),
      replayCountOnSegment: observed.replays,
      consecutiveErrors: observed.consecutiveErrors,
      // No suggestion pill, so nothing offered or declined - see `observed`.
      declinedModalities: NONE_DECLINED,
      sessionDeclineCount: 0,
      sameSegmentSuggestionShown: false,
      segmentsSinceLastSuggestion: null,
      breaksTaken: observed.breaksTaken,
    },
    lesson,
    applied,
    // An ask after an answer goes once that answer's write has landed, so
    // the engine's count of stored answers includes it (SCRUM-275).
    attemptWrites,
  );

  /*
   * S75, L112 (f): THE STEP-UP, WHERE THE ENGINE SAYS SO. Its adapt reply's
   * `stepUp` names this part (`stepUpFor`), so the sitting's step-up route
   * is asked for the harder item, and the item joins this part's checks at
   * their end: a plain check card, put and marked like any other (the Hub,
   * 10 Dec). Nothing here judges a child ready for it.
   *
   * ONLY BEFORE THE PART'S CHECK SHEET HAS OPENED. The sheet says where a
   * child is among a part's checks in words - "Last quick check for this
   * part.", "Finish" (Lydia, 7 Nov) - so an item joining once those are on
   * screen would make them untrue, and a step-up must not move anything
   * back (the Hub, 10 Dec). An item that lands after the sheet opened is
   * dropped; the next part's reply can bring one.
   *
   * ONLY ON A PART WITH CHECKS OF ITS OWN to join: one with none has no sheet
   * to put it in. School only: /me's adapt route is off (ME-K1).
   *
   * `available: false`, a failed ask, or an item this app cannot ask
   * (`toQuickCheck`) is no step-up, and the screen draws nothing (rule 5).
   * Its `level` is never read: nothing on a child's screen names one.
   */
  const stepUpFor = runtime.stepUpFor ?? null;
  const ownCheckCount = ownChecks.length;
  const sittingId = progress.sessionId;
  const sectionPassed = passedChecks.has(segment.id);
  useEffect(() => {
    if (checkOpen) sheetOpenedOn.current.add(segment.id);
  }, [checkOpen, segment.id]);
  useEffect(() => {
    const here = segment.id;
    if (!live || learnerRoute === "me" || !sittingId) return;
    if (stepUpFor !== here || ownCheckCount === 0 || sectionPassed) return;
    if (stepUpAsked.current.has(here) || sheetOpenedOn.current.has(here)) return;
    stepUpAsked.current.add(here);
    lessonsApi
      .stepUp(lesson.id, sittingId, here)
      .then((res) => {
        if (!res.available || !res.question) return;
        if (sheetOpenedOn.current.has(here)) return;
        const question = res.question;
        let asked: QuickCheck | null = null;
        try {
          asked = toQuickCheck(question, { serverMarks: true });
        } catch {
          asked = null;
        }
        if (!asked) return;
        const check: QuickCheck = {
          ...asked,
          ...(question.conceptId ? { conceptId: question.conceptId } : {}),
          /*
           * L168 (Lydia's, open): THE ONE LINE THAT DECIDES WHETHER A MISSED
           * STEP-UP HOLDS THE CHILD. As built (ruling (A), the Hub, 10 Dec)
           * it holds as any check does, by its own key's review. To let a
           * child move on after missing it, make this `false`: a check that
           * does not hold is asked, and then Next takes the child on
           * (`shownHolds`).
           */
          holds: asked.holds,
        };
        setStepUps((prev) =>
          new Map(prev).set(here, { check, segmentId: res.segmentId ?? here }),
        );
      })
      .catch(() => {});
  }, [live, learnerRoute, sittingId, stepUpFor, segment.id, ownCheckCount, sectionPassed, lesson.id]);
  /*
   * `step_up_offered`, ONCE, WHEN THE ITEM IS SHOWN - the signal step_up.py's
   * docstring says the player records, with the one key its catalogue entry
   * declares: the part it was offered on. Never `step_up_accepted` or
   * `step_up_declined`: a check is not offered to be taken or refused.
   */
  const stepUpShown =
    checkOpen && !!stepUpHere && checkShown?.check === stepUpHere.check;
  useEffect(() => {
    if (!stepUpShown) return;
    if (stepUpOffered.current.has(segment.id)) return;
    stepUpOffered.current.add(segment.id);
    trackEvent(SIGNAL_EVENT_TYPES.STEP_UP_OFFERED, { segmentId: segment.id });
  }, [stepUpShown, segment.id, trackEvent]);

  /*
   * THE ENGINE'S NEWEST WORD ON A SEGMENT, over what it said at load.
   *
   * Merged rather than replaced: an in-lesson row carries the segment's
   * modality, scaffold, formats and recommendation, and nothing about
   * breaks - so the load-time plan's planned and offered breaks survive the
   * engine reconsidering the rest.
   */
  const livePlanFor = (segmentId: string) => {
    const base = planFor(segmentId);
    const fresh = runtime.plan?.segments.find((s) => s.segmentId === segmentId);
    return fresh ? { ...base, ...fresh } : base;
  };

  // ── Signal helpers ──────────────────────────────────────────────────────
  // Which scroll milestones have fired, reset per segment.
  const scrollMarks = useRef<Set<number>>(new Set());
  /** The reading column, measured for `scroll` - see `handleScroll`. */
  const columnRef = useRef<HTMLDivElement | null>(null);
  /** The foot of the screen, under the arrows, where the solver docks its pad. */
  const [padDock, setPadDock] = useState<HTMLDivElement | null>(null);
  /** The row above the arrows, where the Socratic panel opens (SCRUM-275). */
  const [panelDock, setPanelDock] = useState<HTMLDivElement | null>(null);
  /**
   * The segment whose body is CHUNKED, reported by the body itself.
   *
   * The attention accommodation and the child's own Slower deliberately hold
   * most of the body back, so the column's scroll describes one part, not the
   * segment - see `handleScroll`. The body is the only thing that knows it is
   * in parts, so it says.
   *
   * STAMPED WITH THE SEGMENT ID RATHER THAN CLEARED ON SEGMENT CHANGE, and
   * that is deliberate. React runs child effects before parent ones, so a new
   * segment's body reports BEFORE any reset here could run, and a reset would
   * wipe the fresh value rather than the stale one. Comparing ids cannot lose
   * that race because it does not race: a report either belongs to the
   * segment being asked about or it does not.
   */
  const chunkRead = useRef<{ segmentId: string } | null>(null);
  /**
   * HOW FAR DOWN THE SEGMENT THE CHILD SAW, 0 to 1, for `time_on_segment`'s
   * `depthRatio` (B90, 8 Oct). The furthest it has been, never where it is
   * now: scrolling back up unreads nothing. Measured where the column is -
   * see `columnReach` - so a segment that fits on one screen is 1, and a
   * chunked body by the parts it has shown. Stamped like `chunkRead`.
   */
  const deepest = useRef<{ segmentId: string; ratio: number } | null>(null);
  const noteDepth = useCallback((segmentId: string, ratio: number) => {
    const before =
      deepest.current?.segmentId === segmentId ? deepest.current.ratio : 0;
    deepest.current = {
      segmentId,
      ratio: Math.min(1, Math.max(before, ratio)),
    };
  }, []);
  /** The text version on screen, for `time_on_segment` - see `depthShown`. */
  const textShown = useRef<{ segmentId: string; depth: DepthShown } | null>(
    null,
  );
  /*
   * The segment whose chunked body still has parts to show, for the chevrons
   * (37c, below). State rather than the ref above because the screen changes
   * with it; stamped with the id for the same reason the ref is.
   */
  const [partsLeftOn, setPartsLeftOn] = useState<string | null>(null);
  /**
   * Which of a re-chunked segment's parts is on screen (17d S4), stamped with
   * the segment, so a part never outlives it. See `rechunk` below.
   */
  const [rechunkAt, setRechunkAt] = useState<{
    segmentId: string;
    at: number;
  } | null>(null);
  const noteReadProgress = useCallback(
    (pct: number) => {
      chunkRead.current = { segmentId: lesson.segments[index].id };
      setPartsLeftOn(pct < 100 ? lesson.segments[index].id : null);
      // The parts shown so far are how far down it the child has seen.
      noteDepth(lesson.segments[index].id, pct / 100);
    },
    [lesson.segments, index, noteDepth],
  );

  /**
   * Put focus on the new segment when the content changes underneath it.
   *
   * Three things ride on this, and only the first is obvious:
   *
   * 1. A keyboard or switch-access child keeps their place. The remount drops
   *    focus to <body>, so without this they restart from the top of the
   *    document after every advance.
   * 2. A screen reader announces where they now are, from the group's label.
   * 3. THE SCROLL POSITION RESETS - but not by this. Focusing scrolled its
   *    target into view, which once carried the reset; with the column the
   *    scroller it scrolled the group's top 32-48px under the progress bar
   *    instead. So focus lands without scrolling, and the column is put back
   *    to its top by `columnRef`'s own reset, below.
   *
   * Not on first render: arriving at a lesson should leave focus where the
   * browser put it, not seize it.
   */
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) {
      settled.current = true;
      return;
    }
    bodyRef.current?.focus({ preventScroll: true });
  }, [segment.id, modality]);
  /*
   * D148: "SEGMENT 3 OF 10" IS SAID ONCE, WHEN THE SEGMENT OPENS - "not on
   * every interaction inside it" (design, 8 Oct). It is the group's name, so a
   * screen reader says it whenever focus lands on the group or comes back
   * into it. Two things inside a segment did that: a format picked in the
   * format group rebuilds the body and focus lands on it again, and a child who
   * stepped out to the chips or the hint and came back walked into it again.
   * So the name is dropped for the rest of the visit once focus has left the
   * group, and a rebuild for a new modality comes up without it. A new
   * segment - or the same one opened again - is named afresh. The line above
   * the progress bar still shows it throughout.
   */
  const [positionSaidOn, setPositionSaidOn] = useState<string | null>(null);

  // time_on_segment: one event per segment, emitted when it's left (index
  // change, or the segments phase ending) or on unmount. Keyed on `index` so
  // within-segment modality/density changes don't split the timing.
  /*
   * ONLY THE TIME THE SEGMENT WAS ON SCREEN. This was keyed on the index
   * alone, so the review entry screen, a break, a module boundary rest and
   * the whole after-lesson check all counted as time on the segment beneath
   * them - a child resting or answering reported as dwelling, which is the
   * reading the engine takes as struggle. The clock now runs only while the
   * segment is showing and pauses under anything that covers it.
   */
  const inSegments = phase === "segments";
  const segmentShowing =
    inSegments && breakActive === null && boundaryTo === null;
  const segmentClock = useRef<{ shownMs: number; since: number | null } | null>(
    null,
  );
  /** How long the segment has been on screen so far, on the clock above. */
  const shownSoFar = useCallback(() => {
    const clock = segmentClock.current;
    if (!clock) return 0;
    return (
      clock.shownMs +
      (clock.since === null ? 0 : performance.now() - clock.since)
    );
  }, []);
  /**
   * The switch taken on this segment, for `modality_switch_outcome` as it is
   * left: from and to, and how long the segment had been on screen by then.
   */
  const switched = useRef<{
    segmentId: string;
    from: Modality;
    to: Modality;
    atShownMs: number;
  } | null>(null);
  useEffect(() => {
    if (!inSegments) return;
    const clock = { shownMs: 0, since: null as number | null };
    segmentClock.current = clock;
    const segId = lesson.segments[index].id;
    scrollMarks.current = new Set();
    return () => {
      // Monotonic (rule 4): this duration goes to the engine, and a wall
      // clock that jumps - a tablet correcting itself mid-lesson - sends a
      // negative.
      const shownMs =
        clock.shownMs +
        (clock.since === null ? 0 : performance.now() - clock.since);
      // B45: the text version on screen as the child left, stamped with the
      // segment like `chunkRead`. Unknown is left out rather than guessed.
      const depth =
        textShown.current?.segmentId === segId ? textShown.current.depth : null;
      /*
       * HOW FAR DOWN IT THE CHILD SAW, as the catalogue's `depthRatio` (B90,
       * 8 Oct) - see `deepest`. It was a `scrollDepthPct` the catalogue did
       * not declare, and then nothing until it did. A column never laid out
       * measured nothing, and nothing is sent rather than a 0 it did not see.
       */
      const seen =
        deepest.current?.segmentId === segId ? deepest.current.ratio : null;
      trackEvent(SIGNAL_EVENT_TYPES.TIME_ON_SEGMENT, {
        segmentId: segId,
        durationMs: Math.max(0, Math.round(shownMs)),
        ...(depth ? { depthShown: depth } : {}),
        ...(seen !== null ? { depthRatio: seen } : {}),
      });
      /*
       * WHAT BECAME OF A SWITCH (B73/B104, 8 Oct): sent once, as the segment
       * shown in the new modality is left or the lesson ends on it. In this
       * player that is the segment the switch was taken on - the next opens
       * in whatever the plan names. Its time is what was measured, in ms
       * (confirmed 9 Oct): the segment on screen from the switch to the way
       * out. No `outcome` and no score - better, worse, comprehension and
       * engagement are judgements of the child (rule 3). The server takes
       * the scores as supplied aggregates and derives none yet; an aggregate
       * worked out here would still be this client judging the child.
       */
      const taken = switched.current;
      if (taken?.segmentId === segId) {
        switched.current = null;
        trackEvent(SIGNAL_EVENT_TYPES.MODALITY_SWITCH_OUTCOME, {
          segmentId: segId,
          from: taken.from,
          to: taken.to,
          timeOnSegment: Math.max(0, Math.round(shownMs - taken.atShownMs)),
        });
      }
    };
  }, [index, inSegments, lesson.segments, trackEvent]);

  // Runs the clock above while the segment is on screen. Declared AFTER it,
  // so on a segment change this starts the new clock rather than the old one.
  // A break taken in place on a calculation stops it too: resting is not
  // time on the segment, wherever the break is drawn.
  const clockRunning = segmentShowing && calcBreakOn !== segment.id;
  useEffect(() => {
    const clock = segmentClock.current;
    if (!clockRunning || !clock) return;
    clock.since = performance.now();
    return () => {
      if (clock.since !== null) clock.shownMs += performance.now() - clock.since;
      clock.since = null;
    };
  }, [clockRunning, index]);

  /*
   * HOW FAR DOWN THE SEGMENT HAS BEEN ON SCREEN, MEASURED ON WHAT SCROLLS.
   *
   * The column is the scroller now: the player is one screen high, with the
   * header and the arrows pinned. It was `min-h-[100dvh]` until 11 Oct, so
   * the column grew with its segment and the PAGE scrolled instead - its own
   * scroll room was always 0, a listener on the column never fired, and no
   * `scroll` mark was ever sent.
   *
   * The page can still carry it - a browser that takes no `dvh`, or a zoom
   * the height is not divided by - so whichever scrolls, this reads it: the
   * column's own room when it has some, and the viewport's reach down the
   * column when the page carries it.
   *
   * Only a scroll of the page or of the column counts. A sheet or a drawer
   * scrolling is not the child scrolling the segment.
   *
   * AND ONLY ONCE THE CHILD HAS GONE FURTHER DOWN THAN THE SEGMENT OPENED
   * SHOWING. The catalogue's `scroll` is "the child scrolls within a
   * segment", and the page also moves when the child did not: the player's
   * own focus move onto a new segment after Next is a scroll event too. So
   * how far down was on screen at the start is taken once the segment is in
   * place, and nothing goes up until the child passes it. A segment that fits
   * on one screen can never be passed, so it sends no `scroll` - a depth for
   * one nobody scrolled would be a scroll that never happened. How much of
   * such a segment was on screen has no declared home now - see
   * `time_on_segment` above.
   */
  const columnReach = useCallback(() => {
    const column = columnRef.current;
    if (!column) return null;
    if (column.scrollHeight - column.clientHeight > 0)
      return {
        reach: column.scrollTop + column.clientHeight,
        height: column.scrollHeight,
      };
    const rect = column.getBoundingClientRect();
    if (rect.height <= 0) return null;
    return {
      reach: Math.max(0, Math.min(window.innerHeight, rect.bottom) - rect.top),
      height: rect.height,
    };
  }, []);
  /** How far down the column was on screen when the segment opened, in px. */
  const reachAtEntry = useRef(0);
  // After the focus move above, so it measures where that move left the page.
  useEffect(() => {
    reachAtEntry.current = columnReach()?.reach ?? 0;
  }, [index, modality, columnReach]);
  /*
   * The solver bringing its step into view above the pad is the system
   * moving the column too, like the focus move - so where that leaves it is
   * taken as where the segment opened, and only the child going further down
   * is their scroll.
   */
  const systemScrolled = useCallback(() => {
    const at = columnReach();
    if (at) reachAtEntry.current = Math.max(reachAtEntry.current, at.reach);
  }, [columnReach]);
  const handleScroll = useCallback(() => {
    // Every mark already sent: nothing to measure, so no layout read per frame.
    if (scrollMarks.current.size === SCROLL_MILESTONES.length) return;
    const at = columnReach();
    if (!at) return;
    /*
     * A milestone describes the SEGMENT, so a chunked body cannot raise one.
     * Scrolling to the foot of Part 1 of 3 is the bottom of a third, and
     * emitting `depthRatio: 1` for it would tell the engine the child had read
     * the whole segment. This stays quiet rather than overstating - and so
     * does `deepest`, which takes a chunked body's own count.
     */
    if (chunkRead.current?.segmentId === segment.id) return;
    noteDepth(segment.id, at.reach / at.height);
    if (at.reach <= reachAtEntry.current) return;
    const seen = at.reach / at.height;
    for (const mark of SCROLL_MILESTONES) {
      if (seen * 100 >= mark && !scrollMarks.current.has(mark)) {
        scrollMarks.current.add(mark);
        trackEvent(SIGNAL_EVENT_TYPES.SCROLL, {
          segmentId: segment.id,
          depthRatio: mark / 100,
        });
      }
    }
  }, [columnReach, segment.id, trackEvent, noteDepth]);
  useEffect(() => {
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target === document || target === window || target === columnRef.current)
        handleScroll();
    };
    // Captured, because an element's scroll does not bubble to the window.
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () =>
      window.removeEventListener("scroll", onScroll, { capture: true });
  }, [handleScroll]);

  /*
   * B105 (9 Oct): THE PAGE GOING HIDDEN MID-LESSON, AND FOR HOW LONG - two of
   * `engagement_signal`'s indicators, and two the client sees as they are,
   * with no cutoff of its own. `task_switch` (a count, 1) as it goes, and
   * `return_after_pause` (the ms it stayed hidden) as it comes back. Hidden
   * covers another app, another tab and a locked screen alike; which of
   * those it was, and whether it matters, is the engine's to read.
   *
   * Only while the lesson is under way - not before a review begins, and
   * not on the finished screen. A page that opened hidden was not switched
   * away from, so nothing goes up until it has been seen to go.
   *
   * CAPTURED, so this runs before `useSignals`' own listener on the same
   * event, which sends the queue as the page hides: the switch goes in that
   * send rather than waiting for the page to come back.
   */
  const lessonUnderWay = phase === "segments" || phase === "assessment";
  useEffect(() => {
    if (!lessonUnderWay) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (hiddenAt !== null) return;
        hiddenAt = performance.now();
        trackEvent(SIGNAL_EVENT_TYPES.ENGAGEMENT_SIGNAL, {
          indicator: "task_switch",
          value: 1,
        });
        return;
      }
      if (hiddenAt === null) return;
      const away = performance.now() - hiddenAt;
      hiddenAt = null;
      trackEvent(SIGNAL_EVENT_TYPES.ENGAGEMENT_SIGNAL, {
        indicator: "return_after_pause",
        value: Math.max(0, Math.round(away)),
      });
    };
    document.addEventListener("visibilitychange", onVisibility, true);
    return () =>
      document.removeEventListener("visibilitychange", onVisibility, true);
  }, [lessonUnderWay, trackEvent]);

  /*
   * FOCUS EVENTS (Teslim, 8ab10c5; Lydia's rollout order, 1 Nov): the section
   * on screen as the browser reports it, to the sitting it belongs to - not
   * the engagement signals above, which stay as they are. A live first-time
   * sitting only: not a review, not a finished lesson looked at again, whose
   * sitting has ended. And only while a section is on screen: the
   * after-lesson questions name no section. See `useAttentionReports`.
   *
   * Where the player ends the sitting itself ("Leave for now"), it says so,
   * and nothing more goes for it: the away as the lesson went drew a 404
   * `active_session_not_found` on 9 Nov (Teslim: no event after the end).
   */
  const endFocusEvents = useAttentionReports({
    on: live && !review && !finished,
    sessionId: progress.sessionId,
    segmentId: phase === "segments" ? segment.id : null,
  });

  // Auto-clear the feedback note.
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => clearTimeout(t);
  }, [feedback]);

  // ── Touch Signal Contract markers (SCRUM-94.8) ──────────────────────────
  /** The `system_busy` windows open now, one per reason. */
  const busyWindows = useRef(new Map<BusyReason, () => void>());
  /**
   * Opens or closes the window the system owns for `reason`. It goes up once,
   * as it closes, with its length - see `openBusyWindow`.
   *
   * One window per reason: a second start while one is open is the same wait,
   * and an end with nothing open has no length anyone measured, so it sends
   * nothing.
   */
  const trackBusy = useCallback(
    (reason: BusyReason, phase: BusyPhase) => {
      const open = busyWindows.current;
      if (phase === BUSY_PHASE.START) {
        if (!open.has(reason)) open.set(reason, openBusyWindow(trackEvent, reason));
        return;
      }
      open.get(reason)?.();
      open.delete(reason);
    },
    [trackEvent],
  );
  // Leaving the player mid-wait ends the wait: what is open goes up as it was.
  useEffect(() => {
    const open = busyWindows.current;
    return () => {
      for (const close of open.values()) close();
      open.clear();
    };
  }, []);

  // While the Quick Check sheet is up, the player beneath is unavailable.
  useEffect(() => {
    if (!checkOpen) return;
    trackBusy(BUSY_REASON.BLOCKED_BY_MODAL, BUSY_PHASE.START);
    return () => trackBusy(BUSY_REASON.BLOCKED_BY_MODAL, BUSY_PHASE.END);
  }, [checkOpen, trackBusy]);

  /*
   * NO `tap_blocked` FOR THE SCRIM ANY MORE (Olayinka, 23 Oct). The Quick
   * Check's was the one scrim that blocked, and a tap on it closes the check
   * now - a tap that did something is not a blocked one. What tapping out
   * does say goes up as Back's does - see `tapOutOfCheck`.
   */

  // ── The engine's instruction (§4) ───────────────────────────────────────
  const segPlan = livePlanFor(segment.id);
  /*
   * ONE INSTRUCTION, AND NEVER A STATE.
   *
   * This read a per-segment `affect` until 17 Sep - `anxiety`, `boredom`,
   * `frustration`, `confusion` - which is the one thing §4 says the frontend
   * never knows. Only the authored demo set it, so no child saw a consequence;
   * what it cost was that every branch below described a state the product is
   * not allowed to have an opinion about.
   *
   * The engine's instruction is LESSON-level and wins. The per-segment one is
   * the authored seam, and it now speaks the same six words, because a demo
   * with a private vocabulary is how the old one would have survived this.
   *
   * Two of §4's six are applied because they need nothing the wire lacks.
   * `offer_break` has its own richer seam through `breakSuggestion`.
   * `offer_hint` and `show_socratic_panel` need hint text and guided questions
   * that no field carries, so they render the nothing-state rather than an
   * empty card - rule 5, and an empty hint is worse than no hint.
   */
  /*
   * The engine's NEWEST answer wins, and its silence counts: once it has
   * answered mid-lesson, an absent instruction means none now (rule 5), not
   * "keep whatever it said at load" - unless the answer says `retain`, when
   * the help on screen is still its word, and stays with the section it was
   * given for (`withDisposition`, 22 Oct). Help resent under its decision id
   * is the same hint, reshape or panel: every once-only rule below is keyed
   * on what it shows, so it is not offered, counted or opened again.
   */
  const engine = runtime.plan ?? plan;
  const action = engine?.adjustment ?? segPlan?.adjustment ?? null;
  /*
   * WHAT THE INSTRUCTION SHOWS, engine first and authored second - the same
   * order the instruction itself resolves in.
   *
   * These arrived on 21 Sep and are the reason `offer_hint` and
   * `show_socratic_panel` were dark: the actions were readable all along and
   * there was nothing to put on screen, so three of §4's four affective
   * responses could not reach a signed-in child at all.
   *
   * Still nothing-state when the engine sends an instruction with no content.
   * An empty hint card is worse than no hint, and the translator has already
   * dropped a hint that arrived under the wrong action.
   *
   * AND ONLY ON THE SEGMENT IT WAS GIVEN FOR. The engine's instruction is
   * lesson-level on the wire, but a hint or a guided question is about the
   * content in front of the child when it was asked for: the segment a
   * mid-lesson read was made on, or the one the lesson opened on for the
   * load-time plan. Without this the same hint sat under every later segment,
   * and a failed read kept it there indefinitely. The authored per-segment
   * seam is already per segment.
   *
   * A HINT WITH NO INSTRUCTION BESIDE IT IS TIED THE SAME WAY. Since the gate
   * (23 Oct) the hint rides actions this client does not draw -
   * `offer_modality_shift` (and `rechunk`, until it was drawn on 30 Nov) -
   * which resolve to no `adjustment`, and keyed on
   * the instruction alone that hint would have followed the child into every
   * later section.
   */
  const engineOn = runtime.plan ? runtime.forSegmentId : first.id;
  const contentHere =
    !(engine?.adjustment || engine?.hint) || engineOn === segment.id;
  const hintText = engine?.hint ?? segPlan?.hint ?? null;
  /*
   * The panel's rows, read the way the questions always were. Where the
   * engine sent answerable prompts they are shown INSTEAD of its bare
   * questions, not as well: both describe the same panel, and only a prompt
   * has an id a reply can be sent against (B19).
   */
  const guidedPrompts: PanelPrompt[] = engine?.guidedPrompts?.length
    ? engine.guidedPrompts
    : (engine?.guidedQuestions?.length
        ? engine.guidedQuestions
        : (segPlan?.socraticPrompts ?? [])
      ).map((prompt) => ({ prompt }));
  /*
   * A hint the child closed stays closed for that segment (D29). Keyed by the
   * hint as well, so a different hint the engine sends later still shows.
   *
   * THE ENGINE'S HINT SHOWS UNDER WHATEVER IT ASKED FOR (gate contract,
   * 23 Oct - see `toAdaptationPlan`). The authored seam's still needs its
   * `offer_hint`.
   */
  const hintKey = `${segment.id}:${hintText ?? ""}`;
  const hintHere =
    contentHere &&
    (Boolean(engine?.hint) || action === ADJUSTMENT_ACTIONS.OFFER_HINT) &&
    !closedHints.has(hintKey);
  /*
   * `hint_offered` (B20): the hint card went on screen. Once per hint per
   * segment - a return visit or a re-render is not the engine offering it
   * again. `hint_used` (B41) is sent as the child moves on with this hint
   * still on screen - see `advancePastSegment`. The solver's "Need a hint?"
   * is the hint a child opens, and sends its own pair - see `onCalcHint`.
   *
   * ON SCREEN IS IN VIEW (B131): "hint_offered fires when the hint becomes
   * visible, not when the engine response arrives." The card under the
   * content counts from when it first comes into view (`HintOverlay`'s
   * `onSeen`), so a card below the fold the child never scrolled to was
   * neither offered nor used.
   *
   * ON A CALCULATION THE HINT IS THE SOLVER'S, in the step's hint place, and
   * only the solver knows when it is drawn: never beside a step's
   * confirmation, which holds the step's place, nor after the solve. So the
   * solver reports it as it shows (B131, `offerHint`), and its use as the
   * child submits a step with it on screen (B130) - not here.
   */
  const solverShowing = modality === MODALITY.INTERACTIVE && isCalculation(segment);
  /*
   * WHILE THE CHECK IS OPEN THE HINT IS IN IT, with its question (Lydia,
   * SCRUM-275, 21 Oct) - never under the segment behind the sheet, and never
   * held for the sheet to close. Where it goes is all this decides: whether
   * there is a hint at all, after however many misses, is the engine's
   * (`hintHere`), and nothing here counts them. Closed, it is where it was.
   */
  const hintInSheet = checkOpen && Boolean(segment.quickCheck);
  const hintOnScreen =
    segmentShowing &&
    hintHere &&
    Boolean(hintText) &&
    (hintInSheet || !solverShowing) &&
    seenHints.has(hintKey);
  const offeredHints = useRef<Set<string>>(new Set());
  const usedHints = useRef<Set<string>>(new Set());
  /** The engine's hint went on screen: once per hint per segment. */
  const offerHint = useCallback(
    (segmentId: string, key: string) => {
      if (offeredHints.current.has(key)) return;
      offeredHints.current.add(key);
      trackEvent(SIGNAL_EVENT_TYPES.HINT_OFFERED, { segmentId });
      // An unrequested hint on screen is an adaptation applied (B42).
      noteApplied();
      // A right answer to this segment's check is `after_hint` now (B28).
      hintedSegments.current.add(segmentId);
    },
    [trackEvent, noteApplied],
  );
  useEffect(() => {
    if (hintOnScreen) offerHint(segment.id, hintKey);
  }, [hintOnScreen, hintKey, segment.id, offerHint]);

  /*
   * B74 (8 Oct): A RENDERED SOCRATIC PANEL IS AN ADAPTATION APPLIED, counted
   * as the engine's panel goes on screen under the segment - the same
   * condition that draws it below - and not again as the child opens it,
   * which is theirs. Once per segment, like a hint: a return visit or a
   * re-render is not the engine applying it again.
   *
   * NEVER ON A CALCULATION (Lydia, 26 Oct #1): "The calculation is already
   * guided steps, so opening the panel inside it is a second scaffold on top
   * of the one the child is already in." A missed step gets more support
   * inside the step, fewer steps or a slower pace - the solver's own - so an
   * engine panel sent for a calculation is drawn nowhere, and not counted.
   */
  const enginePanel =
    contentHere &&
    action === ADJUSTMENT_ACTIONS.SHOW_SOCRATIC_PANEL &&
    guidedPrompts.length > 0 &&
    !isCalculation(segment);
  const panelOnScreen = segmentShowing && enginePanel;
  const countedPanels = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!panelOnScreen || countedPanels.current.has(segment.id)) return;
    countedPanels.current.add(segment.id);
    noteApplied();
  }, [panelOnScreen, segment.id, noteApplied]);

  /*
   * A REPLY TO A GUIDED PROMPT (B19) goes to its own route, which puts it on
   * the signal stream as `guided_question_answered` itself - so it is not
   * also emitted here, or the engine would read one reply as two. Never the
   * child's words: the option they picked, how much they wrote, or that they
   * left it (6 Oct, frame 38).
   *
   * Live lessons and a signed-in child only; a demo's prompt ids mean nothing
   * to the engine. Fire and forget, like the scaffold attempt: a reply that
   * did not land costs one reading, and telling a child their thinking did
   * not count would be worse and untrue.
   */
  /*
   * The panel's answer, MARKED BY THE SERVER (backend `guided_panel.py`,
   * c268404; audit, 2 Nov): its reply is handed back to the panel to follow
   * (`GuidedMarking`). Out of turn is a 409 naming the step being asked; any
   * other refusal or failure is an answer not marked, and the panel goes on
   * as it always did.
   */
  const answerGuided = (
    promptId: string,
    outcome: GuidedAnswerOutcome | "abandoned",
    reply?: GuidedReply,
  ): Promise<GuidedMarking | null> | undefined => {
    const studentId = getSession()?.userId;
    if (!live || !studentId) return undefined;
    return intelligenceApi
      .answerGuidedQuestion({
        studentId,
        sessionId: progress.sessionId ?? null,
        promptId,
        ...reply,
        outcome,
      })
      .then(
        (res): GuidedMarking => ({
          correct: res?.correct ?? null,
          feedback: res?.feedback ?? null,
          // A miss's reply asks the same step again, in other words where
          // the step has them (`reaskPrompt`, 8c67353).
          reask:
            res?.correct === false && res.prompt?.id === promptId
              ? res.prompt.prompt
              : null,
          next: res?.prompt?.id ?? null,
          panelComplete: res?.panelComplete === true,
        }),
        (cause): GuidedMarking | null => {
          const current = outOfTurnPrompt(cause);
          return current
            ? { correct: null, current, panelComplete: false }
            : null;
        },
      );
  };
  // UDL accommodations (37c) - cross-session delivery themes from the plan.
  const readingOn = Boolean(plan?.accommodations?.reading);
  const attentionOn = Boolean(plan?.accommodations?.attention);
  // A hint seen before the check is answered makes a right answer `after_hint`
  // rather than `first_time` (B28) - only the first lengthens the interval.
  // `offerHint` marks it as the hint is offered; the solver's own, as shown.

  // Break OFFERS (B.7): the plan names a break type to OFFER on this segment,
  // or the engine suggests one mid-lesson. The only ask the player puts on
  // screen now the modality suggestion is gone (21 Oct).
  //
  // `offerBreak` BEING PRESENT IS THE INSTRUCTION now. It used to be gated on
  // the frustration state as well, so the plan could name a break and be
  // ignored because the frontend disagreed about why - rule 5 read backwards.
  const offeredBreakType = segPlan?.offerBreak ?? null;
  const showOfferedBreak =
    offeredBreakType !== null && !spentBreakOffers.has(segment.id);
  // The engine's own call, for the segment it was asked about - its answer
  // about the segment just left is not an offer for this one.
  const engineBreak =
    runtime.forSegmentId === segment.id ? (runtime.offeredBreak ?? null) : null;
  const breakOffered = showOfferedBreak
    ? offeredBreakType
    : engineBreak !== null && !spentBreakOffers.has(segment.id)
      ? engineBreak
      : null;
  const showBreakOffer = breakOffered !== null;
  // Who asked, as every offer event and the break it leads to say it: the
  // catalogue's one key. NOT RENAMED, deliberately - these are wire values in
  // the set backend closed (with `adaptation_plan` and `module_boundary`), so
  // they are not ours to tidy.
  const offerTrigger = showOfferedBreak ? "affect_offer" : "engine_offer";

  /*
   * THE FORMAT GROUP (SCRUM-272; Nevo Lesson Player Frame, 51b9e2a), where
   * the engine's separate suggestion pill used to be. The pill is gone, and
   * its accept-and-decline flow with it (SCRUM-271 amended, 21 Oct): the
   * section's formats, the one on screen, and the server's recommendation -
   * read, never worked out - which the group marks only where it differs
   * from the one on screen. A single-format section has no group and no
   * marker. The newest read of either wins: an engine answer over the
   * lesson's own (`livePlanFor`).
   */
  /*
   * Formats the server refused for a segment this visit (409
   * `format_unavailable`): it says they are not there, so they leave that
   * segment's group, with no message.
   */
  const [refusedFormats, setRefusedFormats] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const formatsHere = formatsOf(segment, segPlan).filter(
    (f) => !refusedFormats.has(`${segment.id}:${f}`),
  );
  const recommendedHere = recommendationOf(segment, segPlan);
  const showFormats = formatsHere.length >= 2;
  /*
   * A FORMAT SWITCH ON ITS WAY TO THE SERVER - the frame's mid-switch state,
   * "the target reads selected, content holds position, a quiet in-place cue
   * (no takeover)": the pill picked reads selected, "One moment" sits above
   * the content, and the content dims where it is. `pendingSwitch` is the
   * one still on screen; leaving the segment ends the wait.
   */
  const [switching, setSwitching] = useState<{
    segmentId: string;
    to: Modality;
  } | null>(null);
  const pendingSwitch = useRef<number | null>(null);
  const switchTickets = useRef(0);
  const switchingHere =
    switching?.segmentId === segment.id ? switching.to : null;
  /** Ends the wait for a switch, as it lands or as the child leaves it. */
  const endSwitchWait = () => {
    pendingSwitch.current = null;
    setSwitching(null);
    // The system-owned wait closes with it (SCRUM-94.9).
    trackBusy(BUSY_REASON.MODALITY_SWITCH, BUSY_PHASE.END);
  };
  /*
   * L14: THE LESSON CLOSES AFTER THE PART THE CHILD IS IN. Its copy was
   * withdrawn for safety while it was open, so no move reads another part -
   * forward, back, into the after-lesson check, or past a break. Written as
   * leaving is, at the part they finished: nothing about it was completed.
   */
  const [closedForSafety, setClosedForSafety] = useState(false);
  /*
   * S52: TAKEN OFF THE CHILD'S LIST ONLINE (Teslim, b9142de). A refusal -
   * 410 `lesson_withdrawn` to the session's open, a progress save or an
   * answer - ends the lesson now, on the ended state, with the server's own
   * line for the child (`message`; its `reason` is the teacher's and is never
   * shown). Nothing more is written: every write would be refused.
   *
   * The signal batch's `lessonWithdrawn` is taken as the saved copy's
   * withdrawal is (L14, `withdrawn`): the part on screen finishes, and any
   * move off it ends the lesson - "the ending arrives where an ending
   * normally arrives" (17i).
   */
  const takenBack = withdrawn || batchWithdrawn;
  useEffect(() => {
    // The sitting is over: no focus event after it (Teslim, 9 Nov).
    if (refusedAs) endFocusEvents();
  }, [refusedAs, endFocusEvents]);
  const closeForSafety = () => {
    if (!review && !finished) {
      endFocusEvents();
      reportProgress(LESSON_STATUS.EXITED, { segment: index });
    }
    setEnding({ completionStatus: "exited", exitPosition: segment.id });
    setClosedForSafety(true);
  };

  const go = (next: number) => {
    if (next < 0 || next >= total) return;
    if (takenBack && next !== index) {
      closeForSafety();
      return;
    }
    // A switch still on its way stays with the segment it was made on: the
    // write goes on, and what it lands as is kept for a return visit.
    if (pendingSwitch.current !== null) endSwitchWait();
    setObserved((o) => ({ ...o, replays: 0 }));
    setReadingResume(null);
    setReadingPause(null);
    setReadingRest(null);
    const nextSegment = asEntered(lesson.segments[next]);
    const nextPlan = livePlanFor(nextSegment.id);
    setIndex(next);
    // Opening a segment names it, a return visit included (D148).
    setPositionSaidOn(null);
    // A session that opened lower reads lower from here on (SCRUM-178). Only
    // ever with a move, so the text changes as a segment opens, never under
    // one being read.
    if (progress.opened?.depth === "lower") setLowerDepth(true);
    setEntryDensity({
      segmentId: nextSegment.id,
      level: nextPlan?.densityLevel ?? null,
    });
    /*
     * THE CHILD'S PACE CHOICE HOLDS FOR THE REST OF THE LESSON (Lydia,
     * 22 Oct, restating 17 Oct: "depth holds for the lesson, format is per
     * section" - her 21 Oct note was about format only).
     *
     * This used to clear it on every segment. Design's ruling, 18 Sep:
     * "Resetting it every segment would be maddening, and storing it would
     * make it an accommodation, which is exactly what we just said it is not.
     * It holds for the current lesson and resets after."
     *
     * So the pace is the lesson's: never written to the profile, never sent
     * back to the engine as a value, and gone at the next sign-in because a
     * new lesson is a new player. What the engine still learns is that the
     * child asked, from the trigger the chip sends.
     *
     * HELD FOR THE SITTING (741685e): whichever section it was picked on,
     * the server keeps it for every section, so a reload opens each one in
     * it - see `density`. Never the device. Only a pace held on the section
     * that was on screen as the sitting's word landed is let go here.
     *
     * A segment that cannot deliver the chosen density simply renders its
     * default - the pick is not cleared, so it applies again on the next
     * segment that can.
     */
    setPaceHeld(null);
    setModality(
      openingModality(
        nextSegment,
        nextPlan?.startModality,
        chosen.get(nextSegment.id)?.modality,
      ),
    );
    /*
     * A PLAN'S DENSITY IS NOT A TRIGGER. This sent the authored per-segment
     * density as `simplify_trigger` / `expand_trigger` / `slower_trigger` with
     * `source: "system"`, and the catalogue's trigger for all three is the
     * child asking. Only the demo lessons carry a per-segment density, so no
     * engine reading is lost; the child's own chip is the one trigger left.
     */
  };

  /** The forward move itself — next segment, then assessment, then done. */
  const continueAdvance = () => {
    if (takenBack) {
      closeForSafety();
      return;
    }
    if (index < total - 1) {
      // Crossing into a later module lands on the boundary screen first
      // (SCRUM-101). Backward moves never re-show it.
      if (opensLaterModule(lesson, index + 1)) {
        setBoundaryTo(index + 1);
        return;
      }
      go(index + 1);
      return;
    }
    // Review sessions end on their own completion - the quick checks were the
    // retrieval, so no second assessment (37d).
    const assess = hasAssessment && !review;
    if (assess) beginCheck();
    setPhase(assess ? "assessment" : "complete");
    if (!assess) setEnding(finishedAs);
    if (!assess) recordReview();
  };

  /**
   * Leave the current segment forward. A plan-delivered break (frame 18)
   * intercepts once on the way out; finishing it resumes this same advance.
   */
  const advancePastSegment = () => {
    // B41: moving on with the whole hint still on screen is acting on it. A
    // hint the child closed is not on screen, and stays `hint_offered` alone.
    if (hintOnScreen && !usedHints.current.has(hintKey)) {
      usedHints.current.add(hintKey);
      trackEvent(SIGNAL_EVENT_TYPES.HINT_USED, { segmentId: segment.id });
    }
    // L14: closed now, not after a break between parts it no longer has.
    if (takenBack) {
      closeForSafety();
      return;
    }
    const plannedBreak = livePlanFor(segment.id)?.breakAfter ?? null;
    if (plannedBreak && !breaksTaken.current.has(segment.id)) {
      breaksTaken.current.add(segment.id);
      breakOrigin.current = "advance";
      breakTrigger.current = "adaptation_plan";
      setBreakActive(plannedBreak);
      return;
    }
    continueAdvance();
  };

  /*
   * STOPPING FOR TODAY (Lydia, 25 Nov, L60): the offer's third card, taken.
   * Home, as leaving goes - "It takes the child to Home. The claim is the
   * last saved point only, per D88." On the sitting where there is one, the
   * server's own `stop_for_day`: it records the break itself, closes the
   * sitting and writes the lesson `exited`, so this sends no break signal of
   * its own. Our position write is the leave's, so the last saved point is the
   * part the child stopped on.
   */
  const stopForToday = () => {
    const sitting = progress.sessionId;
    if (choicesHeld && sitting && getToken()) {
      void lessonsApi.controlBreak(lesson.id, sitting, "stop_for_day").catch(() => {});
    }
    if (!review && !finished) {
      endFocusEvents();
      reportProgress(LESSON_STATUS.EXITED, { segment: index });
    }
    setEnding({ completionStatus: "exited", exitPosition: segment.id });
    exitTo(hrefs.home);
  };

  /** Accept/decline the offered break; either way the offer is spent. */
  const acceptBreakOffer = () => {
    if (!breakOffered) return;
    setSpentBreakOffers((prev) => new Set(prev).add(segment.id));
    /*
     * The offer's answer, for every type the engine offers: `stop_for_day`
     * is in the catalogue's break types since S28 (b9142de). Its break is
     * still the server's to record, by `stopForToday`.
     */
    trackEvent(SIGNAL_EVENT_TYPES.BREAK_TAKEN, {
      breakType: breakOffered,
      trigger: offerTrigger,
    });
    if (breakOffered === BREAK_TYPES.STOP_FOR_DAY) {
      stopForToday();
      return;
    }
    breakTrigger.current = offerTrigger;
    breakOrigin.current = "offer";
    // The type is whoever asked's: nothing here picks one.
    setBreakActive(breakOffered);
  };

  /*
   * "NOT NOW" IS AN ANSWER, and the catalogue has a type for it now. Without
   * `break_declined` the engine could not tell a child who turned the offer
   * down from one who never answered it, and may offer again a minute later.
   * Moving on with the pill still up stays no answer at all.
   */
  const dismissBreakOffer = () => {
    if (!breakOffered) return;
    setSpentBreakOffers((prev) => new Set(prev).add(segment.id));
    trackEvent(SIGNAL_EVENT_TYPES.BREAK_DECLINED, {
      breakType: breakOffered,
      trigger: offerTrigger,
    });
  };

  /** Next chevron — an unpassed Quick Check intercepts the advance. */
  const handleNext = () => nextFrom(false);
  /**
   * Next, from the part or from the end-of-reading pause (`pastPause`), which
   * goes on as Next would have.
   */
  const nextFrom = (pastPause: boolean) => {
    // Next under a hand-off panel is its Keep going by another way: the
    // panel goes, and the check is asked again - never on past it.
    if (handoffHere) {
      backToCheckAfterHandoff();
      return;
    }
    // Re-chunked (17d S4): Next is the way through the parts first.
    if (rechunk && rechunk.at < rechunk.parts - 1) {
      setRechunkAt({ segmentId: segment.id, at: rechunk.at + 1 });
      return;
    }
    /*
     * 17E'S PAUSE AT THE END OF THE READING (Hub, 24 Nov, on 17e's kept
     * Candidate B: "the one real pause sits at its end"): where the server
     * marks the last group `pauseAfter`, Next brings the pause before the
     * check or the next part - once a part, a sitting. The engine set it
     * (rule 5). Not for a lesson closing for safety: that closes now.
     */
    if (!pastPause && !takenBack) {
      const shape = endPauseShape();
      if (shape) {
        setReadingResume({ segmentId: segment.id, at: shape.last });
        setReadingPause({ segmentId: segment.id, at: shape.last, end: true });
        return;
      }
    }
    if (segment.quickCheck && !passedChecks.has(segment.id)) {
      /*
       * A CHECK THAT DOES NOT HOLD IS ASKED, AND THEN THE CHILD GOES ON
       * (`shownHolds`). Once the sheet has opened on it, whatever happened
       * there - a right answer, a miss that gave way to the other ways in, a
       * tap out - Next takes them past it: to the section's next check, or on
       * past the section. A check that holds is asked again, as always.
       */
      if (checkShown && !shownHolds && shownKey && askedChecks.current.has(shownKey)) {
        const next = checkShown.at + 1;
        setGaveWayOn(null);
        setRightOn(null);
        setChecksDone((prev) =>
          new Map(prev).set(segment.id, Math.max(next, prev.get(segment.id) ?? 0)),
        );
        if (next < checksHere.length) {
          setCheckOpen(true);
          return;
        }
        advancePastSegment();
        return;
      }
      setCheckOpen(true);
      return;
    }
    advancePastSegment();
  };

  /*
   * B94: THE SERVER SAID HAND OFF. The answer to a quick check came back with
   * `handoffTo: "socratic_panel"` - after three misses the server marked, not
   * any count kept here - so the check gives way to the panel (38a): the sheet
   * closes, and the panel arrives open with the server's prompts and nothing
   * to accept or decline. Prompts with no id or no words are not drawn; a
   * hand-off with none left draws nothing (rule 5), and the check stays.
   *
   * `advanceAfterHandoff` IS NOT READ (T9, live since ~20 Nov; Lydia, 19 Nov,
   * L13). B128 once said it was true whenever there was a hand-off, and this
   * opened no panel without it. It is now "Always false. Panel completion
   * never unlocks the section; retry the original check." - so the gate
   * would have opened no hand-off at all. The hand-off is `handoffTo` with
   * prompts, and the panel ends back at the check (`backToCheckAfterHandoff`).
   *
   * AND NONE ON A CALCULATION (Lydia, 26 Oct #1), whatever the server sends:
   * Teslim's 4c5706a stopped the three-miss hand-off there, and one still
   * arriving is passed over - the check stays, as with no hand-off at all.
   */
  const openHandoff = (segmentId: string, stored: LessonQuestionAttempt) => {
    if (stored.handoffTo !== "socratic_panel") return;
    const on = lesson.segments.find((s) => s.id === segmentId);
    if (on && isCalculation(asEntered(on))) return;
    if (answeredRight.current.has(stored.questionId ?? segmentId)) return;
    const prompts = (stored.guidedPrompts ?? []).flatMap((p) =>
      p?.id && p.prompt?.trim() ? [handoffPrompt(p)] : [],
    );
    if (prompts.length === 0) return;
    // Offered, never opened for them (her 12): the check shows "Talk it
    // through", and the child's tap opens it (`takeHandoff`).
    setOfferedHandoff({ segmentId, prompts });
  };

  /*
   * "TALK IT THROUGH", TAKEN: the panel opens with the server's prompts, and
   * the sheet goes. Still not passed, and the misses still stand. 38a §2's
   * "forward, never back to the question" no longer holds from here (Lydia's
   * gate, 23 Oct): the panel ends back at the check, never past it - but
   * asked afresh, never into its old wrong pick (`backToCheckAfterHandoff`).
   */
  const takeHandoff = (segmentId: string) => {
    const offer =
      offeredHandoff?.segmentId === segmentId ? offeredHandoff : null;
    if (!offer) return;
    setOfferedHandoff(null);
    setCheckOpen(false);
    setHandoff((prev) => ({
      segmentId,
      run: (prev?.run ?? 0) + 1,
      prompts: offer.prompts,
    }));
  };

  /*
   * THE GRACE WINDOW (Teslim, 22 Oct, answer 6; backend 7d97248): the panel
   * now waits for the age band's window, counted by the server from the first
   * of three misses in a row on the question. So the third miss can come back
   * with no `handoffTo` and a `handoffAvailableAt` instead - and the server
   * pushes nothing when its clock passes that moment. Its spec: "re-read
   * attempts then if the question is still unresolved". Without that read the
   * panel would wait for the child to act again, and a child who has missed
   * three times may well not.
   *
   * So ONE read of the sitting's stored answers
   * (`GET /api/v1/lessons/{id}/attempts?sessionId=`, whose rows carry the same
   * hand-off the write's answer does) at the moment the server named, and its
   * answer followed exactly as a write's is (`openHandoff`): a hand-off opens
   * the panel; none, and nothing happens. No retry and no second read - the
   * moment is the server's, and so is what happens at it. Nothing here counts
   * misses or holds a window of its own (rule 3).
   *
   * THE WAIT IS ON THE SERVER'S CLOCK: its timestamp less the device's "now"
   * corrected by the `Date` header skew (`msUntilServerTime`), so a tablet
   * with a wrong clock waits as long as the server means. Rule 4 is not
   * touched: nothing timed is sent from here - the wait only decides when to
   * ask, and what is asked is a read.
   *
   * ONLY WHILE THE QUESTION IS STILL OPEN: its check is up on that section -
   * or gave way there after a miss - unpassed and not handed off. Answering
   * it right, a hand-off arriving, a tap-out, leaving the section or the
   * lesson unmounting each ends that, and the read with it - see
   * `unresolvedCheck` and `gaveWayOn`.
   * A read already on its way when that happens is not followed.
   */
  const reread = useRef<{ timer: ReturnType<typeof setTimeout> | null } | null>(
    null,
  );
  const cancelReread = useCallback(() => {
    const pending = reread.current;
    if (pending?.timer != null) clearTimeout(pending.timer);
    reread.current = null;
  }, []);
  /*
   * A MISS THAT GAVE WAY IS STILL AN OPEN QUESTION. Since 26 Oct every miss
   * holds a beat and the sheet gives way to the section's other ways in
   * (`QuickCheckSheet`'s `qc-recovery`) - the system's move, not the child's.
   * So the question stays open on that section, and a hand-off the server
   * timed for later still comes, until the child taps out, passes it or leaves
   * the section. Tapping out is the child leaving the question, as before.
   */
  const [gaveWayOn, setGaveWayOn] = useState<string | null>(null);
  // The section whose check is up - or gave way - and is still unresolved.
  const unresolvedCheck =
    phase === "segments" &&
    (checkOpen || gaveWayOn === segment.id) &&
    !passedChecks.has(segment.id)
      ? segment.id
      : null;
  const openCheck = useRef<string | null>(null);
  useEffect(() => {
    openCheck.current = unresolvedCheck;
    return () => {
      openCheck.current = null;
      cancelReread();
    };
  }, [unresolvedCheck, cancelReread]);

  const rereadAt = (segmentId: string, stored: LessonQuestionAttempt) => {
    if (stored.correct !== false || stored.handoffTo) return;
    if (!stored.handoffAvailableAt) return;
    // An answer that lands after the child has moved off the question.
    if (openCheck.current !== segmentId) return;
    const wait = msUntilServerTime(stored.handoffAvailableAt);
    if (wait === null) return;
    // Exactly one: a later miss names the same moment (the run's first miss
    // sets it), and replaces the read waiting for it.
    cancelReread();
    const mine: { timer: ReturnType<typeof setTimeout> | null } = {
      timer: null,
    };
    reread.current = mine;
    mine.timer = setTimeout(() => {
      mine.timer = null;
      void lessonsApi.attempts(lesson.id, stored.sessionId).then(
        (rows) => {
          if (reread.current !== mine) return;
          reread.current = null;
          const now = rows.findLast((r) => r.questionId === stored.questionId);
          if (now) openHandoff(segmentId, now);
        },
        () => {
          // A read that failed is no hand-off, and is not asked again.
          if (reread.current === mine) reread.current = null;
        },
      );
    }, wait);
  };

  /** What the server's answer to a quick check leads to: now, or later. */
  const handOffFrom = (segmentId: string, stored: LessonQuestionAttempt) => {
    openHandoff(segmentId, stored);
    rereadAt(segmentId, stored);
  };

  /*
   * THE HAND-OFF PANEL ENDS BACK AT THE CHECK (Lydia's gate, 23 Oct; the hub,
   * 14 Nov). Its Keep going - and Next, or the panel closed and Next - closes
   * it and asks the check again, as the panel the child opened themselves
   * already did with its Try again. Asked afresh: the sheet remounts with
   * nothing picked, so the old wrong pick and its box are not put back in
   * front of the child. The way on is a right answer, as on every check; the
   * way out is the break, or Exit lesson.
   *
   * This replaces 38a's "forward, never back to the question". Lydia, 19 Nov
   * (L13; reconfirmed 28 Nov, L88, her 25 Nov "forward" withdrawn): "Back,
   * not forward ... Sending them back lets the child demonstrate
   * the step, which both confirms the hand-off worked and corrects the
   * estimate." And the server agrees (T9): `advanceAfterHandoff` is always
   * false - "retry the original check" - and with its comprehension gate off
   * nothing on the server holds the child there, so this does. The misses
   * still stand for the review, and the panel already made a right answer
   * after it `after_hint` - nothing records it as known first time.
   */
  const backToCheckAfterHandoff = () => {
    setHandoff(null);
    setGaveWayOn(null);
    setAskedAfresh((n) => n + 1);
    setCheckOpen(true);
  };
  // The hand-off on this segment, if one arrived for it.
  const handoffHere = handoff?.segmentId === segment.id ? handoff : null;

  /*
   * Previous chevron. B105 (9 Oct): THE PLAYER'S NON-LINEAR MOVES ARE BACK TO
   * AN EARLIER SEGMENT AND, SINCE 23 OCT, OUT OF A QUICK CHECK (Olayinka) -
   * Next goes on by one, and the check that once had no way back has the tap
   * out now (`tapOutOfCheck`). Each is one `navigation_fragmentation`; the
   * move forward again - Next, or Next reopening the check - is not. Whether
   * the moves add up to fragmentation is the engine's reading, not this one's
   * (rule 3): nothing here names it struggle.
   */
  const fragmented = () =>
    trackEvent(SIGNAL_EVENT_TYPES.ENGAGEMENT_SIGNAL, {
      indicator: "navigation_fragmentation",
      value: 1,
    });
  const handlePrev = () => {
    // Re-chunked (17d S4): Back goes to the part before, within the section.
    if (rechunk && rechunk.at > 0) {
      setRechunkAt({ segmentId: segment.id, at: rechunk.at - 1 });
      return;
    }
    if (index === 0) return;
    fragmented();
    go(index - 1);
  };

  /*
   * THE CHILD TAPPED OUT OF THE CHECK (Olayinka, 23 Oct): the dimmed player,
   * Esc, or the phone sheet pulled down. They stay on this section with its
   * place, the check unpassed, and Next asks it again. The move back out of
   * it is one `navigation_fragmentation`, as Back's is (B105) - the signal
   * there is, and no new one.
   */
  const tapOutOfCheck = () => {
    if (!checkOpen) return;
    fragmented();
    setGaveWayOn(null);
    // A right answer whose way on was not taken: next time, the next check.
    setRightOn(null);
    setCheckOpen(false);
  };

  /*
   * "TAKE A BREAK" FROM INSIDE THE CHECK (Lydia, 23 Oct: a hold at a check is
   * not live until the break is reachable at all times, including from inside
   * the check sheet). The child's own break: the server's micro break, started
   * on the sitting (`controlBreak`), which records it - its `break_start` and
   * `break_end` with the trigger `student_request` - so this sends neither.
   * Where there is no sitting to start it on - offline, a review, the
   * walkthrough - the break is still the child's, and is shown all the same.
   * When it ends the child is back at the check they left, asked afresh.
   */
  /**
   * The break asked of the server: the sitting, and whether its start landed.
   * Set, the server records the break - decided once, as it starts, so its
   * start and end are never half the server's and half ours. A start that
   * fails is recorded by neither, and is not stopped on the screen.
   */
  const breakOnSitting = useRef<{
    sitting: string;
    started: Promise<boolean>;
  } | null>(null);
  /** The child's own break, started on the sitting where there is one. */
  const startSittingBreak = () => {
    const sitting = progress.sessionId;
    return choicesHeld && sitting && getToken()
      ? {
          sitting,
          started: lessonsApi.controlBreak(lesson.id, sitting, "start").then(
            () => true,
            () => false,
          ),
        }
      : null;
  };
  const takeBreakFromCheck = () => {
    setCheckOpen(false);
    breakOrigin.current = "check";
    breakTrigger.current = "student_request";
    breakOnSitting.current = startSittingBreak();
    setBreakActive(BREAK_TYPES.MICRO);
  };
  /**
   * "TAKE A BREAK" ON THE END-OF-LESSON CHECK (Lydia, 16 Nov), the same
   * child's own break as the quick check's. The check stays mounted under it,
   * unseen, so its question, its pick and a mark still on its way are all
   * where the child left them.
   */
  /**
   * "TAKE A BREAK" FROM THE LEAVE DIALOG (17d S7, the Lesson Check Frame's
   * leave screen): the same child's own break, in place of leaving, and back
   * to the part it was taken on.
   */
  const takeBreakFromLeave = () => {
    setLeaveOpen(false);
    breakOrigin.current = "leave";
    breakTrigger.current = "student_request";
    breakOnSitting.current = startSittingBreak();
    setBreakActive(BREAK_TYPES.MICRO);
  };
  /**
   * "TAKE A BREAK" ON THE READING'S PAUSE CARD (17e; Lydia, 19 Nov, L7): the
   * same child's own break, and back to the part it was taken on, at the
   * group after the pause.
   */
  const takeBreakFromReading = (at: number) => {
    setReadingPause(null);
    setReadingResume({ segmentId: segment.id, at });
    breakOrigin.current = "reading";
    breakTrigger.current = "student_request";
    breakOnSitting.current = startSittingBreak();
    setBreakActive(BREAK_TYPES.MICRO);
  };
  /**
   * WHERE 17E'S PAUSE FALLS AT THE END OF THIS PART'S READING, or null: the
   * part read by the server's groups (`readingShape` - under the attention
   * accommodation, or wherever the engine asked for a pause), the last of
   * them marked `pauseAfter`, and its pause not yet answered on this part.
   * Read when Next is pressed, so it is never stale.
   */
  const endPauseShape = (): { last: number } | null => {
    if (modality !== MODALITY.TEXT || !segment.text) return null;
    if (endPausedOn.has(segment.id)) return null;
    const { groups } = readingShape(segment.text, effectiveDensity, attentionOn);
    const lastGroup = groups?.at(-1);
    return groups && lastGroup?.pauseAfter ? { last: groups.length - 1 } : null;
  };
  /** A group between was read: the pause, back on the next group after it. */
  const pauseReading = (at: number) =>
    setReadingPause({ segmentId: segment.id, at, end: false });
  /** Keep going: back to the reading, or on as Next would have, at the end. */
  const keepGoingFromPause = () => {
    const pause = readingPause;
    if (!pause) return;
    setReadingPause(null);
    if (!pause.end) {
      setReadingResume({ segmentId: pause.segmentId, at: pause.at });
      return;
    }
    setEndPausedOn((prev) => new Set(prev).add(pause.segmentId));
    nextFrom(true);
  };
  /**
   * Take a break: the child's own, as the check's. From between groups, back
   * on the next group (`takeBreakFromReading`); from the end, on to the
   * questions or the next part afterwards - "Ready for the questions, or
   * take a break first?"
   */
  const breakFromPause = () => {
    const pause = readingPause;
    if (!pause) return;
    if (!pause.end) {
      takeBreakFromReading(pause.at);
      return;
    }
    setReadingPause(null);
    setEndPausedOn((prev) => new Set(prev).add(pause.segmentId));
    breakOrigin.current = "readingEnd";
    breakTrigger.current = "student_request";
    breakOnSitting.current = startSittingBreak();
    setBreakActive(BREAK_TYPES.MICRO);
  };
  const takeBreakFromAssessment = () => {
    breakOrigin.current = "assessment";
    breakTrigger.current = "student_request";
    breakOnSitting.current = startSittingBreak();
    setBreakActive(BREAK_TYPES.MICRO);
  };
  /**
   * THE TAP OUT FROM THE END-OF-LESSON CHECK (Lydia, 16 Nov): back to the
   * lesson's last part, a non-linear move like Back (one
   * `navigation_fragmentation`), and the check asked again from `at` when
   * the child moves on into it - see `beginCheck`. Nothing is passed by it.
   */
  const tapOutOfAssessment = (at: number) => {
    tappedOutOfCheckAt.current = at;
    fragmented();
    if (index !== total - 1) go(total - 1);
    setPhase("segments");
  };
  /**
   * Back from it: the return goes once the start has landed, never before
   * it and never for a start that failed - a return that overtook its start
   * would leave the sitting paused.
   */
  const returnFromBreak = () => {
    const asked = breakOnSitting.current;
    breakOnSitting.current = null;
    returnOnSitting(lesson.id, asked);
  };

  /*
   * "TAKE A BREAK" ON A CALCULATION (Calculation Solver Frame, `break-mid`):
   * the same child's own break as the check's - on the sitting where there is
   * one, which records it, and as our own `break_start` and `break_end`
   * (`student_request`, micro) where there is not - drawn in place over the
   * calculation rather than as a screen. One at a time.
   */
  const takeCalcBreak = () => {
    if (calcBreak.current) return;
    const asked = startSittingBreak();
    if (!asked) {
      trackEvent(SIGNAL_EVENT_TYPES.BREAK_START, {
        breakType: BREAK_TYPES.MICRO,
        trigger: "student_request",
      });
    }
    calcBreak.current = {
      segmentId: segment.id,
      asked,
      since: performance.now(),
    };
    setCalcBreakOn(segment.id);
  };
  const endCalcBreak = () => {
    const held = calcBreak.current;
    if (!held) return;
    calcBreak.current = null;
    endHeldCalcBreak(held, lesson.id, trackEvent);
    setCalcBreakOn(null);
    setObserved((o) => ({ ...o, breaksTaken: o.breaksTaken + 1 }));
  };
  // A section left mid-break, or the lesson: the break ends with it, so the
  // sitting is never left paused behind the child.
  useEffect(
    () => () => {
      const held = calcBreak.current;
      if (!held) return;
      calcBreak.current = null;
      endHeldCalcBreak(held, lesson.id, trackEvent);
      setCalcBreakOn(null);
    },
    [segment.id, lesson.id, trackEvent],
  );

  /** Keeps a pick with the segment it was made on, for this visit. */
  const keepChoice = (segmentId: string, patch: ChosenVersion) => {
    setPickedOn((prev) =>
      prev.has(segmentId) ? prev : new Set(prev).add(segmentId),
    );
    setChosen((prev) =>
      new Map(prev).set(segmentId, { ...prev.get(segmentId), ...patch }),
    );
  };

  /*
   * A CHOICE GOES TO THE SERVER, WHERE IT IS HELD (K4, Lydia 21 Oct) - for
   * the backend's sitting and the segment's own id. Only where there is one
   * to hold it under: no sitting yet is no write, and nothing is queued for
   * later - the pick still shows, and lasts this visit. Never for a review, a
   * finished lesson opened again or the walkthrough (`choicesHeld`), and
   * never to browser storage.
   *
   * Called a beat later, so a failure of any kind arrives as one, never as a
   * throw in the middle of a tap.
   *
   * ON /ME TOO, so a reload keeps the version there as well (Lydia, 19 and
   * 21 Oct). The write is one of the routes /me shares
   * (`account_scope.SHARED_ROUTES`, since 645a017 on 1 Dec and still at
   * f2151c7), and its handler checks only the child's own sitting and the
   * segment's lesson, with no school lookup. The 5 Dec note that it was
   * school-only was wrong (Hub, 7 Dec). Every refusal is handled as on the
   * school route: a Simplify or Expand on /me can come back
   * `depth_unavailable` until its rewrites can be approved there, and the
   * pace goes back as it does for any child.
   */
  const choiceWrite = (
    segmentId: string,
    body: SegmentChoiceWrite,
  ): Promise<unknown> | null => {
    const sitting = progress.sessionId;
    if (!choicesHeld || !sitting || !getToken()) return null;
    return Promise.resolve().then(() =>
      lessonsApi.saveSegmentChoice(lesson.id, sitting, segmentId, body),
    );
  };

  /** Which pace pick is the newest, for a refusal that lands late. */
  const paceTicket = useRef(0);

  /*
   * MORE SUPPORT, THE CHILD'S OWN, HELD FOR THE SITTING (8c67353,
   * `moreSupport` on the same write as the pace): on, or cleared with null.
   * It switches at once; a write that fails is honoured on screen and simply
   * not kept past this visit, as the pace's is.
   */
  const pickMoreSupport = () => {
    const next = !moreSupport;
    setSupportPicked(true);
    setMoreSupport(next);
    void choiceWrite(segment.id, { moreSupport: next ? true : null })?.catch(
      () => {},
    );
  };

  const pickDensity = (id: string) => {
    const d = id as Density;
    const segmentId = segment.id;
    const next = manualDensity === d ? null : d;
    // The sitting's pace, which the server holds for every section - not
    // whatever this one was holding on screen.
    const before = density;
    setPacePicked(true);
    setPaceHeld(null);
    setDensity(next);
    // A tap that sets (not clears) a density is the child asking - the only
    // thing these triggers mean, so no `source` rides with it.
    if (next) {
      trackEvent(DENSITY_TRIGGER[next], { segmentId });
    }
    /*
     * HELD ON THE SERVER for the sitting (741685e), through this segment's
     * address: only what changed, and the standard text as a clear
     * (`paceWrite`). The chips switch at once, as they always have; the
     * write follows. Refused as `depth_unavailable` - a rewrite the server
     * does not hold as cleared - the lesson goes back to the pace it had,
     * with no message. Any other failure is honoured on screen and simply
     * not kept past this visit.
     */
    const write = paceWrite(before, next);
    if (!write) return;
    const ticket = ++paceTicket.current;
    void choiceWrite(segmentId, write)?.catch((cause: unknown) => {
      if (refusalOf(cause) !== "depth_unavailable") return;
      if (paceTicket.current !== ticket) return;
      setDensity((now) => (now === next ? before : now));
    });
  };

  // Frame contract: the manual pick is navy; the system's standing density is
  // violet and KEEPS showing beside a different manual pick. No glow and no
  // sparkle on it since D144 - see `AdaptiveToggleBar`.
  /*
   * ONE PATH, TWO CALLERS - design, 23 Sep. The engine's `simplify`, `slower`
   * and `expand` are the same operation as the child's own chips, so they
   * arrive as the SYSTEM's density and go through everything below exactly as
   * the plan's own density did.
   *
   * It sits ahead of `segPlan?.density` because it is the live instruction for
   * this lesson, while the per-segment density is authored content's standing
   * choice; and a child's manual pick still beats both, on the next line.
   *
   * **A SEGMENT THAT CANNOT DELIVER IT STILL SHOWS ITS DEFAULT.**
   * `densitySegments` below offers only what a segment can actually reshape
   * into, so an instruction the content cannot honour lights no chip and
   * claims no adaptation - `TextSegment` falls back to `body.default` on its
   * own. That is the existing rule, not a new one, and it is why this needed
   * no gate of its own.
   *
   * **NO INSTRUCTION IS THE STANDARD TEXT** (design, 1 Oct, D23). This fell
   * back to Simplify - the frame's `adaptive ?? "Simplify"` - so every segment
   * with a simpler version opened on it, under a pulsing violet chip claiming
   * a system action nobody had taken. Standard is the lesson as the teacher
   * wrote it, and "the front end does not choose a teaching treatment the
   * engine did not ask for." With no instruction there is no system density,
   * so no chip lights.
   *
   * The engine is told which version was on screen: `depthShown` on every
   * `time_on_segment` (B45, 5 Oct), so it can tell a child who read the
   * simpler text from one who read the standard.
   */
  const systemDensity: Density | null =
    densityForAction(action) ?? segPlan?.density ?? null;
  const effectiveDensity: Density | null = manualDensity ?? systemDensity;
  /*
   * A NEW SEGMENT, VERSION OR PACE OPENS AT ITS TOP. The column is what
   * scrolls, and it is the same element from one segment to the next, so it
   * kept its place: Next from the foot of one long segment opened the next
   * part-way down with its heading out of sight, and a change of pace opened
   * the new text where the old had been left. Before the paint, so the old
   * position is never seen, and before `reachAtEntry` is taken.
   */
  useLayoutEffect(() => {
    const column = columnRef.current;
    if (column) column.scrollTop = 0;
  }, [segment.id, modality, effectiveDensity, rechunkAt]);
  /*
   * Only the densities this segment can actually deliver.
   *
   * An offered density that re-renders identical prose is the player telling a
   * child it adapted when it did not, so Simplify and Expand still require an
   * authored reshape to switch to - parsed content has one body and neither.
   *
   * SLOWER IS DIFFERENT, as of 17 Sep, because it is not a rewording. Design:
   * "Slower is about how much arrives at once, which is segmentation and
   * pacing rather than wording." It takes the body in the server's reading
   * chunks, so it is available on live content, and the gate is whether
   * that would change anything - a body sent as one chunk, or none, offers
   * nothing rather than a control that does nothing. Nothing is split here
   * to make parts (B114).
   *
   * AND ONLY WHILE THE TEXT IS WHAT IS ON SCREEN. Each of the three reshapes
   * the text and nothing else, so a lone "Slower" over a picture, a recording
   * or the calculation solver changed nothing a child could see - and still
   * told the engine they had asked (`slower_trigger`). 17a draws no density
   * pill on the calculation player.
   */
  const textChips: ToggleSegment[] = densitiesFor(segment).map(
    ({ id, label }) => ({
      id,
      label,
      state:
        manualDensity === id
          ? "manual"
          : systemDensity === id
            ? "system"
            : "default",
    }),
  );
  const densitySegments = modality === MODALITY.TEXT ? textChips : [];
  /*
   * B45: KEPT AS THE SCREEN CHANGES, READ AS THE CHILD LEAVES. React runs a
   * commit's effect cleanups before its setups, so the time-on-segment
   * cleanup reads the segment being left before the next one's version
   * lands here - and the segment id it is stamped with says so either way.
   */
  const depthNow = depthShown(
    segment,
    modality,
    effectiveDensity,
    simplified.has(segment.id),
  );
  useEffect(() => {
    textShown.current = { segmentId: segment.id, depth: depthNow };
  }, [segment.id, depthNow]);

  /*
   * B90: WHAT WAS ON SCREEN AS THE SEGMENT OPENED, OR AS ITS TEXT CHANGED, IS
   * SEEN - all of a segment that fits, without a scroll. A chunked body
   * reports its own parts instead, so its column, one part, is not measured.
   * After the focus move, so it measures where that move left the page; and
   * again as anything covering the segment lifts.
   */
  useEffect(() => {
    if (!segmentShowing || chunkRead.current?.segmentId === segment.id) return;
    const at = columnReach();
    if (at) noteDepth(segment.id, at.reach / at.height);
  }, [
    segmentShowing,
    segment.id,
    modality,
    effectiveDensity,
    columnReach,
    noteDepth,
  ]);

  /*
   * B42: THE SYSTEM'S RESHAPE, APPLIED. Its density on a text segment that
   * can deliver it, with no pick of the child's over it - the violet chip in
   * force. Counted once per instruction: a standing Simplify carried on to
   * the next segment is the same adaptation, not another, while a new or
   * withdrawn instruction starts over. The child's own picks are not counted.
   */
  const systemReshapeShown =
    segmentShowing &&
    modality === MODALITY.TEXT &&
    manualDensity === null &&
    densitySegments.some((d) => d.state === "system")
      ? systemDensity
      : null;
  const reshapeCounted = useRef<Density | null>(null);
  useEffect(() => {
    if (reshapeCounted.current !== systemDensity) reshapeCounted.current = null;
    if (!systemReshapeShown || reshapeCounted.current === systemReshapeShown)
      return;
    reshapeCounted.current = systemReshapeShown;
    noteApplied();
  }, [systemDensity, systemReshapeShown, noteApplied]);

  /*
   * B74 (8 Oct): THE ENGINE'S DENSITY SPACING, COUNTED WHEN IT CHANGES ON
   * SCREEN MID-SESSION. The spacing the lesson opened on is not an adaptation
   * applied; a different one reaching a later segment is. Compared as the
   * spacing drawn, so a medium level after none - the segment as it has
   * always been drawn, both - changes nothing a child could see.
   */
  const spacingOnScreen = segmentShowing
    ? densitySpacing(
        entryDensity.segmentId === segment.id ? entryDensity.level : null,
      )
    : null;
  const spacingShown = useRef<string | null>(null);
  useEffect(() => {
    if (spacingOnScreen === null) return;
    const before = spacingShown.current;
    if (before !== null && before !== spacingOnScreen) noteApplied();
    spacingShown.current = spacingOnScreen;
  }, [spacingOnScreen, noteApplied]);

  /**
   * The child picks a format in the group (SCRUM-272).
   *
   * THEIR OWN CHOICE, NOT AN ADAPTATION APPLIED: nothing here counts it with
   * the system's (B42), and no client event names it - the server writes
   * `modality_manual_switch` for a choice it stores (Teslim, 21 Oct). What
   * became of the switch still goes up as the segment is left (B73/B104).
   *
   * It is the format for this segment from now on: kept with the segment, so
   * a return visit opens in it, and outranking any plan row for it - see
   * `openingModality`. No copy, no animation and no correction, whether or not
   * it is the one the marker sits on.
   *
   * HELD ON THE SERVER, so a reload opens in it (K4). While the write is on
   * its way the frame's "One moment" shows - see `switching`. Then:
   *  - stored: it goes on screen;
   *  - refused, `format_unavailable`: the segment stays as it is, and the
   *    format leaves its group - the server says it is not there. No message;
   *  - anything else - a closed sitting, no connection, a server fault, or no
   *    answer within `SWITCH_WAIT_MS`: it goes on screen all the same, the
   *    child's action honoured now. It only does not survive a reload, and
   *    nothing is said about that either.
   * With no sitting to hold it under there is no write and no wait.
   */
  const pickFormat = (to: Modality) => {
    if (switching) return;
    if (to === modality || !formatsHere.includes(to)) return;
    const segmentId = segment.id;
    const from = modality;
    const write = choiceWrite(segmentId, { modality: to });
    if (!write) {
      keepChoice(segmentId, { modality: to });
      showFormat(segmentId, from, to);
      return;
    }
    const ticket = ++switchTickets.current;
    pendingSwitch.current = ticket;
    setSwitching({ segmentId, to });
    trackBusy(BUSY_REASON.MODALITY_SWITCH, BUSY_PHASE.START);
    let settled = false;
    const settle = (refused: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(cap);
      const onScreen = pendingSwitch.current === ticket;
      if (onScreen) endSwitchWait();
      if (refused) {
        setRefusedFormats((prev) => new Set(prev).add(`${segmentId}:${to}`));
        return;
      }
      keepChoice(segmentId, { modality: to });
      if (onScreen) showFormat(segmentId, from, to);
    };
    // Read by `settle` only once it has a value: both callers come later.
    const cap = setTimeout(() => settle(false), SWITCH_WAIT_MS);
    void write.then(
      () => settle(false),
      (cause: unknown) => settle(refusalOf(cause) === "format_unavailable"),
    );
  };

  /** Puts a picked format on screen, on the segment it was picked on. */
  const showFormat = (segmentId: string, from: Modality, to: Modality) => {
    // The body comes back in the new format without its position (D148).
    setPositionSaidOn(segmentId);
    // Its outcome goes up as this segment is left (B73/B104).
    switched.current = {
      segmentId,
      from,
      to,
      atShownMs: shownSoFar(),
    };
    setModality(to);
  };

  /*
   * SCRUM-282: THE WAYS IN, AFTER A MISS ON ANY CHECK.
   *
   * Lydia, 23 Oct: a missed in-lesson check no longer moves the child on; the
   * section is offered another way, in place, position kept, and the child
   * moves on once they have got it - "a gate with no ways out is worse than
   * no gate". Olayinka switched the ways in on for every check on 26 Oct,
   * ahead of the server's own gate, and they stay on every check - one that
   * holds the child (`shownHolds`) and one that does not alike. The server
   * says which ways the section has and which it suggests (`reteaching`);
   * nothing here chooses one.
   *
   * Where it is said: THE ANSWER'S OWN REPLY. Since Teslim's cdba131 a marked
   * miss returns its re-teaching at once (`reteaching`, top level), whether
   * the gate is on or not - "use that response rather than wait for a later
   * adapt call". The nested `comprehensionGate.reteaching` is read where the
   * top level is absent. And the sitting's read as it opens
   * (`GET .../comprehension`), which names it only while the server's gate is
   * on, so a reload comes back to the ways in it left then. Only for a live
   * lesson the child is working through - a finished lesson opened again
   * holds nothing. No re-teaching sent is no card (rule 5).
   */
  const [reteach, setReteach] = useState<ReteachingResponse | null>(null);
  const gateSitting =
    choicesHeld && progress.opened ? (progress.sessionId ?? null) : null;
  const gateAsked = useRef<string | null>(null);
  useEffect(() => {
    if (!gateSitting || gateAsked.current === gateSitting) return;
    gateAsked.current = gateSitting;
    lessonsApi
      .comprehension(lesson.id, gateSitting)
      .then((gate) => {
        if (gateAsked.current !== gateSitting) return;
        if (gate.required === true && gate.reteaching) {
          setReteach(gate.reteaching);
        }
        // The section it names, where it names one: its word on leaving it.
        if (gate.segmentId) noteServerGate(gate.segmentId, gate);
      })
      // Unread is nothing to offer yet: the next miss's reply brings it.
      .catch(() => {});
  }, [gateSitting, lesson.id]);
  /*
   * A CALCULATION MISS'S RE-TEACHING IS SUPPORT IN THE STEP (6b5d496): the
   * server's one calculation route, "Show more support in this step", which
   * it applies itself (`requiresChoice: false`) at the level it names. That
   * step goes to the level in the solver, and the card there says what
   * changed (Lydia, 2 and 4 Nov). Kept for the step it named (`questionId`,
   * the step's id); any other route, level or section changes nothing.
   */
  const [calcSupport, setCalcSupport] = useState<{
    segmentId: string;
    stepId: string;
    level: "standard" | "strong";
  } | null>(null);
  const noteCalcSupport = (segmentId: string, stored: LessonQuestionAttempt) => {
    if (stored.correct !== false) return;
    const given = stored.reteaching ?? stored.comprehensionGate?.reteaching;
    const named = given?.presentation?.scaffoldLevel;
    if (
      given?.segmentId === segmentId &&
      given.recommendedRoute?.action === "calculation_scaffold" &&
      (named === "standard" || named === "strong")
    ) {
      setCalcSupport({ segmentId, stepId: given.questionId, level: named });
    }
  };
  /** A miss's re-teaching, from its reply, for the section it answered. */
  const noteReteaching = (segmentId: string, stored: LessonQuestionAttempt) => {
    if (stored.correct !== false) return;
    const given = stored.reteaching ?? stored.comprehensionGate?.reteaching;
    if (given?.segmentId === segmentId) setReteach(given);
  };
  // The ways in for this section, while its check is still to pass. Not on a
  // calculation, whose ways are the solver's (Lydia, 23 Oct).
  const reteachHere =
    !isCalculation(segment) &&
    reteach?.segmentId === segment.id &&
    !passedChecks.has(segment.id)
      ? reteach
      : null;
  const waysHere = waysInFor(reteachHere, {
    formats: formatsHere,
    // The paces the section's text has, over a picture too (Lydia, 26 Oct,
    // D3) - so long as the section has its text to show them in.
    densities: formatsHere.includes(MODALITY.TEXT)
      ? textChips.map((d) => d.id as Density)
      : [],
  });
  /*
   * TAKING ONE PRESSES THE SECTION'S OWN CONTROL - the format group or the
   * pace chip - so it is exactly the child's pick there, held and signalled
   * as that is. A pace already on is left on: the chip toggles, a way does not.
   *
   * A PACE TAKEN OVER A PICTURE BRINGS THE TEXT IN IT (D3): "Simplify gives
   * them the simpler text and the picture stays one tap away rather than
   * being replaced" - the format group still holds it.
   */
  const takeWay = (way: WayIn) => {
    const presses = WAY_IN_PRESSES[way];
    if ("format" in presses) {
      pickFormat(presses.format);
      return;
    }
    if (manualDensity !== presses.density) pickDensity(presses.density);
    if (modality !== MODALITY.TEXT) pickFormat(MODALITY.TEXT);
  };

  /*
   * AN ASSESSMENT WITH NO QUESTIONS IS NOT AN ASSESSMENT.
   *
   * These gates asked `lesson.assessment` - truthiness - and `{ questions: [] }`
   * passes it. The player would then enter the assessment phase and hand
   * `AfterLessonAssessment` a list with nothing in it, at the very end of a
   * lesson a child had just finished.
   *
   * `fromContent` will not produce that shape: `assessmentFor` returns
   * undefined when nothing survives `toQuickCheck`. But the TYPE permits it,
   * `assessment: []` is what the contract's own default would deliver, and the
   * fixtures are hand-written - so the consumer checks too rather than trusting
   * every producer to keep getting it right.
   */
  const hasAssessment = (lesson.assessment?.questions.length ?? 0) > 0;

  /*
   * D36: EVERY ANSWER TO A CHECK IS STORED ON THE ACCOUNT AS IT IS GIVEN, so a
   * check left part way keeps the answers already given. Marked server-side.
   * Never in the child's way: a write that fails costs them nothing in the
   * check. Not for the authored mocks, whose question ids are not real.
   *
   * HELD ON THE DEVICE WHEN IT CANNOT GO NOW (Lydia, 6 Oct) - no session yet,
   * or a failure worth retrying, such as no connection - under this visit, so
   * its completion waits for it (`pendingProgress`). One the server refused
   * is not held, as before. `clientAttemptId` is the answer's own, kept with
   * it, so one whose reply was lost is not filed twice when it is sent again.
   *
   * `onStored` hears the server's answer to it - the stored row, marked -
   * which is where a hand-off arrives (B94). An answer held for later has no
   * answer yet, and none is waited for.
   *
   * GIVES BACK the reply on its way - the stored row, or null for one held or
   * refused - or null at once when nothing was sent (see `markAttempt`).
   */
  const saveAttempt = (
    answer: Omit<LessonQuestionAttemptWrite, "sessionId"> | null,
    onStored?: (stored: LessonQuestionAttempt) => void,
    {
      clientAttemptId = randomId(),
      markedHere = false,
      onFailed,
    }: {
      /** The answer's own id, kept by a retry so the server stores it once. */
      clientAttemptId?: string;
      /**
       * The screen moves on this answer's mark (`markAttempt`): held, the
       * package's key is what marked it, and it goes up saying so (9b).
       */
      markedHere?: boolean;
      /**
       * Hears the send REALLY FAILING - a failure worth sending again
       * (`retryable`), not a refusal - before its null reply lands.
       */
      onFailed?: () => void;
    } = {},
  ): Promise<LessonQuestionAttempt | null> | null => {
    if (!live || !answer) return null;
    const body = { ...answer, clientAttemptId };
    /** What is held when it cannot go: flagged, where the device marked it. */
    const held = markedHere
      ? asOfflineMarked(body, lesson.markingKeyVersions)
      : body;
    const id = progress.sessionId;
    // Taken now: a 401 clears the session before its failure arrives.
    const owner = getSession()?.userId ?? null;
    if (!id) {
      holdAnswer(
        lesson.id,
        { sessionId: null, localId: progress.localId, body: held },
        owner,
      );
      return null;
    }
    const write = lessonsApi.saveAttempt(lesson.id, { sessionId: id, ...body }).then(
      // Beside the failure, not before it: what the answer leads to is no
      // reason to hold the answer again.
      (stored) => {
        onStored?.(stored);
        return stored;
      },
      (cause: unknown) => {
        // S52: the lesson was taken off the child's list - it ends now.
        const gone = lessonWithdrawnFrom(cause);
        if (gone) {
          setAnswerRefused(gone);
          return null;
        }
        if (retryable(cause)) {
          holdAnswer(lesson.id, { sessionId: id, body: held }, owner);
          onFailed?.();
        }
        return null;
      },
    );
    attemptWrites.current.push(write);
    return write;
  };

  /*
   * TEST 9: THE SERVER MARKS, ONLINE (Lydia, 5 Nov; the hub, 6 Nov). An
   * answer is sent and the screen moves on the MARK ITS REPLY CARRIES -
   * `correct` on the stored row - never the device's. Until it lands the
   * child's pick is held, quietly (see `Verdict`).
   *
   * OFFLINE THE PACKAGE STILL MARKS (`packageMark`), for now: an answer that
   * cannot go - no sitting yet, no connection, a mock lesson - or one the
   * server refused has no reply to wait for, so the lesson's own key decides,
   * as before, until Teslim's offline-marked flag and re-verify on sync.
   */
  const markAttempt = (
    answer: Omit<LessonQuestionAttemptWrite, "sessionId"> | null,
    packageMark: () => Verdict,
    onStored?: (stored: LessonQuestionAttempt) => void,
  ): VerdictReply => {
    /*
     * ONE ANSWER, HOWEVER OFTEN IT IS SENT. "Send again" (SCRUM-315) sends it
     * again under the same attempt id, so the server stores it once; the mark
     * is whichever reply lands first, and what the reply leads to (a hand-off,
     * re-teaching, the gate) happens once.
     */
    const clientAttemptId = randomId();
    let heard = false;
    const once = (stored: LessonQuestionAttempt) => {
      if (heard) return;
      heard = true;
      onStored?.(stored);
    };
    let resolveMark: (mark: Verdict) => void = () => {};
    const reply: PendingVerdict = new Promise<Verdict>((resolve) => {
      resolveMark = resolve;
    });
    let settled = false;
    const settle = (mark: Verdict) => {
      settled = true;
      resolveMark(mark);
    };
    /*
     * A REAL FAILURE WITH NOTHING TO MARK IT BY (Lydia, 9 Nov, restated 10
     * Nov: the retry "appears only on a real failure rather than on a
     * timer"). A send that fails - no connection, the server erring or not
     * answering in time - is held on the device, as before. Where the package
     * carries a key, that key marks it, as offline (5 Nov). Where it carries
     * none - online, where the server holds the keys - nothing can, so the
     * reply stays unsettled and says so to whoever listens: "Send again". A
     * refusal is not a failure: sending it again would be refused again, so it
     * settles as before.
     */
    const listeners = new Set<() => void>();
    let failing = false;
    const send = () => {
      let failed = false;
      const write = saveAttempt(answer, once, {
        clientAttemptId,
        markedHere: true,
        onFailed: () => {
          failed = true;
        },
      });
      if (write) {
        void write.then((stored) => {
          if (settled) return;
          const mark = verdictOf(stored, packageMark);
          if (stored === null && failed && mark === null) {
            failing = true;
            for (const hear of [...listeners]) hear();
            return;
          }
          settle(mark);
        });
      }
      return write;
    };
    if (!send()) return packageMark();
    reply.retry = () => {
      failing = false;
      if (!send()) settle(packageMark());
    };
    reply.onFailure = (listener) => {
      listeners.add(listener);
      if (failing && !settled) listener();
      return () => {
        listeners.delete(listener);
      };
    };
    return reply;
  };

  /*
   * The answers given before the exit, read back from the account for Review
   * Answers. Read for the picks only: whether anything landed is the
   * server's verdict (B98), not a count made here.
   */
  const readAnswersBefore = useCallback(
    (at: number, asked: string) => {
      const questions = lesson.assessment?.questions ?? [];
      lessonsApi
        .attempts(lesson.id, asked)
        .then((rows) => {
          const before = answersBefore(rows, questions, at);
          reviewAnswers.current = [
            ...before.picks.filter(
              (p) =>
                !reviewAnswers.current.some(
                  (a) => a.questionIndex === p.questionIndex,
                ),
            ),
            ...reviewAnswers.current,
          ];
          saveReviewAnswers(lesson.id, reviewAnswers.current);
        })
        // Unread, Review Answers simply has fewer picks to show.
        .catch(() => {});
    },
    [lesson],
  );

  /*
   * B49: INTO THE CHECK, OR BACK INTO IT, for a child who reaches it from the
   * last segment - one the lesson did not open into (`checkOpensAt`).
   *
   * Where it was left comes off the newest read of it this visit has: the
   * answer to the newest progress write, else the session's own (B82). So a
   * child who moves on before either answers starts the check fresh, as every
   * check started before this. Decided here, once, and never moved under a
   * child who is already answering.
   */
  const beginCheck = () => {
    const questions = lesson.assessment?.questions ?? [];
    /*
     * BACK FROM A TAP OUT (Lydia, 16 Nov): the same run of the check, on the
     * question the child left - this visit's own place, ahead of any read.
     * The answers already given are this visit's, so nothing is read back.
     */
    const tapped = tappedOutOfCheckAt.current;
    if (tapped !== null) {
      tappedOutOfCheckAt.current = null;
      setCheckResume({ at: tapped });
      if (tapped >= questions.length) finishCheck();
      return;
    }
    // A new run of the check; the last run's outcome is not this one's.
    saveCheckOutcome(lesson.id, null);
    const at = live
      ? checkResumeAt(progress.saved ?? progress.opened, questions.length)
      : null;
    if (at === null) return;
    const asked = progress.sessionId;
    setCheckResume({ at });
    if (at >= questions.length) finishCheck();
    if (asked) readAnswersBefore(at, asked);
  };

  /*
   * THE CHECK IS DONE WHEN ITS LAST QUESTION IS ANSWERED, and that is when
   * the lesson is written complete - not on the tap after the result, which a
   * child who closes the tab there never makes. It is also the write that
   * brings the check-in's outcome back (B26), and the server reads that from
   * the answers it has stored - the last of which went a moment ago - so it
   * waits for the answers still on their way. Continue and Review answers
   * still complete at once; `markComplete` sends it once either way.
   */
  const finishCheck = () => {
    void Promise.allSettled(attemptWrites.current).then(() => markComplete());
  };

  /*
   * B82: A LESSON OPENED STRAIGHT INTO ITS CHECK starts that run of it as
   * `beginCheck` would: the last run's outcome cleared, and - left with every
   * question answered and its result unseen - the lesson completed, as the
   * result appears. Nothing is waiting to be stored this early. Once.
   */
  const checkOpened = useRef(false);
  useEffect(() => {
    if (checkOpensAt === null || checkOpened.current) return;
    checkOpened.current = true;
    saveCheckOutcome(lesson.id, null);
    if (checkOpensAt >= (lesson.assessment?.questions.length ?? 0)) {
      markComplete();
    }
  }, [checkOpensAt, lesson, markComplete]);

  /*
   * And its answers from before are read back once there is a session to
   * read them under - which this early there seldom is yet.
   */
  const answersAsked = useRef(false);
  const checkSession = progress.sessionId;
  useEffect(() => {
    if (checkOpensAt === null || answersAsked.current || !checkSession) return;
    answersAsked.current = true;
    readAnswersBefore(checkOpensAt, checkSession);
  }, [checkOpensAt, checkSession, readAnswersBefore]);

  /*
   * B98: HOW THE CHECK WENT IS THE SERVER'S VERDICT, and it comes back on the
   * completion write. Until that write answers the result keeps its place
   * unseen; if it fails - or no session ever opens - there is no verdict, and
   * the result claims none. The walkthrough has no server to give one.
   */
  const verdictPending =
    live && !progress.completionSaved && !progress.completionFailed;
  /*
   * D183: AND THEN THE RESULT CANNOT BE READ, and says so in Lydia's words.
   * Try again sends the completion again (`resend`), and while that is on its
   * way the screen stays as it is rather than flicking back to a blank result.
   */
  const [rereadAsked, setRereadAsked] = useState(false);
  const resultUnread =
    live &&
    resultStateFrom(progress.saved) === null &&
    (progress.completionFailed || (rereadAsked && verdictPending));

  const requestExit = () => {
    trackEvent(SIGNAL_EVENT_TYPES.EXIT_ATTEMPT, { segmentId: segment.id });
    setLeaveOpen(true);
  };

  // A calculation being co-constructed holds the forward chevron until it's
  // solved (17b: forward disabled until the segment completes).
  const calcShowing =
    modality === MODALITY.INTERACTIVE && isCalculation(segment);
  const calcBlocking = calcShowing && !solvedCalcs.has(segment.id);
  /*
   * THE CONTROL COLUMN'S TWO ROWS, AND THE SPACE HELD FOR THEM (Lydia, 26 Oct
   * #7): "Reserve the space only on sections that have more than one format,
   * and drop it entirely on sections with one, where the control can never
   * appear. A header that jumps is worse than dead space, and permanent dead
   * space on a section that can never use it is worse than tight."
   *
   * So a section with one format has no format row, and its chips' row only
   * where its text offers chips. A section with two or more holds its chips'
   * row, unseen, over a picture or a recording, where its text has chips to
   * come back to - switching format there never moves the header. Between
   * sections the header follows the section: that is the ruling, and it
   * replaces the lesson-wide hold (round 12's R4) this kept until 27 Oct.
   */
  const formatRow = showFormats;
  const densityRow =
    densitySegments.length > 0 || (showFormats && textChips.length > 0);
  /*
   * THE SUPPORT LEVEL, ONE VALUE FOR THE DOTS AND THE SOLVER (B116). The
   * engine config's starting level is "client-applied ... Support dots only
   * reflect this state", so the solver draws to exactly what the dots show -
   * see the indicator below for the order the sources are read in.
   */
  const supportLevel =
    conceptScaffold ??
    segPlan?.scaffold ??
    (calcShowing ? plan?.initialScaffold : undefined) ??
    null;

  /*
   * ONLY AN UNSOLVED CALCULATION HOLDS THE FORWARD CHEVRON.
   *
   * It was also disabled on the last segment of a lesson with no
   * end-of-lesson questions - and forward is the only thing that reaches the
   * completion screen, so that lesson could not be finished at all. On the
   * last segment forward goes to the assessment when there is one and to
   * completion when there is not; `continueAdvance` already knew both.
   *
   * AND IT HOLDS IT PRESSABLE (Lydia, D211, 13 Oct). Greyed, it read as
   * broken; pressed, it now says why in place, in her line - until the child
   * next acts on the step, when it has done its job: on a short phone at a
   * large text size its row put the step's field out of view.
   */
  const [heldNextOn, setHeldNextOn] = useState<string | null>(null);
  const nextHeld = calcBlocking && heldNextOn === segment.id;

  /*
   * 37c: UNDER THE ATTENTION ACCOMMODATION, "TAP TO CONTINUE" IS THE WAY ON.
   * The frame draws no chevron row while a chunked body has parts left, and
   * the row here was only dimmed - so Next skipped Parts 2 and 3 unread. It
   * is held out of sight (and out of reach) rather than removed, so nothing
   * jumps when the last part brings it back; the last part has no continue of
   * its own. The child's own Slower chunks too, and keeps its chevrons: that
   * pace is theirs to leave.
   */
  /*
   * AND WHEREVER THE PART READS BY THE SERVER'S GROUPS because the engine
   * asked for a pause (Hub, 24 Nov): "Tap to continue" is the way on there
   * too, or Next would skip the groups left unread. Slower's own chunks are
   * not groups, and keep their chevrons.
   */
  const groupedHere = segment.text
    ? readingShape(segment.text, effectiveDensity, attentionOn).groups !==
      undefined
    : false;
  /*
   * RE-CHUNKING (17d S4; Hub, 30 Nov, SL-086): the engine's `rechunk`, on the
   * segment it was given for, draws its server chunks one per screen, and the
   * ordinary chevrons move through them - never announced: no count, no
   * label, and the position line still counts sections. It renders the
   * engine's decision on the server's own boundaries (`rechunkParts`); a
   * section already read in parts, or with no chunks to give, is as it was.
   */
  const rechunkChunks =
    contentHere &&
    action === ADJUSTMENT_ACTIONS.RECHUNK &&
    modality === MODALITY.TEXT &&
    segment.text
      ? rechunkParts(segment.text, effectiveDensity, attentionOn)
      : undefined;
  const rechunk = rechunkChunks
    ? {
        parts: rechunkChunks.length,
        at: Math.min(
          rechunkAt?.segmentId === segment.id ? rechunkAt.at : 0,
          rechunkChunks.length - 1,
        ),
      }
    : null;
  const partsLeft =
    (attentionOn || groupedHere) &&
    modality === MODALITY.TEXT &&
    partsLeftOn === segment.id;

  /*
   * A COMPLETED LESSON WHOSE SITTING CANNOT BE FOUND (409
   * `completed_session_unavailable`, Teslim 21 Oct). The server keeps the
   * lesson completed and has nothing to open it under, so there is nothing
   * to play: frame 28's D90 screen, the nothing-state the route draws for a
   * lesson nothing resolved, with its one way back and no retry.
   *
   * And for a lesson with an earlier idea still to work through (409
   * `prerequisite_work_required`, the Hub, 10 Dec): the same refusal every
   * time until that work is done - whether the first open met it or the
   * start again's did.
   */
  if (progress.unavailable || startAgainRefused) {
    return <LessonNotOpened onBack={() => exitTo(hrefs.lessons)} />;
  }

  /*
   * THE PLAYER'S CHROME, DRAWN ONCE (design handoff, 28 Nov: "Build one
   * player, one check sheet, one solver, and switch state"). The top row -
   * the exit, the REVIEW pill, the title, a calculation's break pill and the
   * support dots - the position line over the progress bar, and the leave
   * dialog, for the lesson and for the player's quieter states
   * (`inPlayerChrome`) alike.
   */
  const topRow = (onExit: () => void, reviewPill = true) => (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        aria-label="Exit lesson"
        onClick={onExit}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-nevo-near-black/[0.06] active:bg-nevo-near-black/[0.12]"
      >
        <X className="size-5" strokeWidth={2} />
      </button>
      {/* 37d: quiet violet marker while a review session runs - during it
          only: the frame draws none on the review's entry or its end. */}
      {review && reviewPill && (
        <span className="flex h-[26px] shrink-0 items-center rounded-2xl bg-nevo-cream-elevated px-[11px] text-[11px] font-bold tracking-[0.1em] text-nevo-violet-text">
          REVIEW
        </span>
      )}
      <h1 className="min-w-0 flex-1 truncate text-base font-medium text-nevo-near-black sm:text-lg">
        {lesson.title}
      </h1>
      {/* 37a: the global scaffold indicator, opposite the exit. It does
          not pulse: the step-up that pulsed it is retired (D28), and the
          dots change quietly (D27). */}
      {/*
        THE CONCEPT'S OWN LEVEL WINS WHERE THERE IS A CONCEPT, and the two
        sources never overlap: the scaffolds engine is keyed per concept
        and only a review session has one, while the plan answers for
        ordinary segments that carry none. Null falls through to the plan,
        because a read that never answered is not evidence about a child.

        It is also the only way one filled circle is ever reachable - the
        plan's `ScaffoldingLevel` runs none, light, standard, strong, and
        has no minimal. See `lib/lessons/scaffoldLevel.ts`.

        NO LEVEL IS THE NOTHING-STATE, NOT "LIGHT" (rule 5). With no plan,
        or a value we do not know, this drew two circles and "Nevo sets it
        for you" about support nobody had set, then changed when a plan
        landed.

        THE STARTING LEVEL, LAST, AND ONLY ON THE SOLVER (B103, 9 Oct).
        `initialScaffold` is the engine config's "starting level for
        calculation scaffolds", which the client applies - so it shows
        while a calculation is being worked and nothing more specific has
        been said for the segment, and on no other screen. The solver
        draws to the same level (`supportLevel`).
      */}
      {/* The calculation's own way to a break, at every step (frame:
          beside the title, before the dots). */}
      {calcShowing && phase === "segments" && (
        <CalculationBreakPill
          onBreak={takeCalcBreak}
          onBreakNow={calcBreakOn === segment.id}
        />
      )}
      <ScaffoldIndicator key={`scaf-${segment.id}`} level={supportLevel} />
    </div>
  );
  const positionRows = (
    <>
      {/* The position line, "Part 3 of 10" (`positionLine`, Lydia's 11 Nov
          addendum) - its own full-width row directly above the progress bar
          (frame: 0 16px 7px). It wraps rather than cutting off: at a larger
          text size a phone had no room for the two-level line it once was,
          and "…in this modu…" told the child nothing.

          THE ROW IS THE FRAME'S LINE BOX (d6b9fbc, measured in its source
          on the 22 Oct on-screen check): the 11px text runs inline in a row
          of the player's own type, every line at `normal` - so the row is
          the 16px line, 27px with its padding, the text sits on its
          baseline, and the bar starts 3px lower than when the text was a
          block of its own on the inherited 1.5. Its ink is both player
          frames' 0.72; it was 0.68 (the Hub's /me design check, 8 Dec). */}
      <div
        className={cn(
          "shrink-0 px-4 pb-[7px] leading-[normal] text-pretty",
          secondaryDim(attentionOn),
        )}
      >
        <span className="font-mono text-[11px] leading-[normal] tracking-[0.02em] text-nevo-near-black/72">
          {positionLine(lesson, index)}
        </span>
      </div>

      {/* Progress line — the bar tracks the whole lesson, continuous across
          module boundaries, as the line above counts it. */}
      <ProgressBar
        lesson
        value={(index + 1) / total}
        className={cn("shrink-0", secondaryDim(attentionOn))}
        aria-label={positionLine(lesson, index)}
      />
    </>
  );
  const leaveDialog = (
      <LeaveLessonDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        resumable={live && !review && !finished}
        onTakeBreak={takeBreakFromLeave}
        onLeave={() => {
          // `exited` is a status the contract defines and nothing ever sent.
          // Leaving deliberately is not the same fact as drifting off mid
          // segment, and the engine is entitled to tell them apart - the
          // position is identical either way, the intent is not.
          // Same reason as the position write above: leaving a REVIEW part way
          // says nothing about the lesson, which was finished before the review
          // began. Writing `exited` here would demote it on the way out.
          if (!review && !finished) {
            // The sitting ends here: no focus event after it.
            endFocusEvents();
            reportProgress(LESSON_STATUS.EXITED, { segment: index });
          }
          setEnding({ completionStatus: "exited", exitPosition: segment.id });
          exitTo(hrefs.home);
        }}
      />
  );

  /*
   * THE QUIETER STATES INSIDE THE PLAYER (the Lesson Player Frame's
   * `playerState`: `pause`, `review-entry`, `review-done`, `ended`). Each was
   * a full screen of its own, with nothing of the lesson around it and no
   * way out but its one button. The frame draws them inside the chrome: the
   * exit, the title, the position line and the progress bar stay, and only
   * the format and depth controls and the arrows drop (its `showControls`
   * and `showNav`). The body sits where the lesson's column would, outside
   * `columnRef`, so nothing in it is measured as reading.
   *
   * WHERE THE EXIT GOES (Hub, 30 Nov): straight out where there is nothing
   * left to lose - from the ending and the review's end, and from the
   * review's entry, where nothing has started (its own Leave had done that,
   * D36) - and through the leave dialog from the reading pause, which is the
   * middle of a lesson like any other.
   */
  /*
   * EACH STATE'S OWN BOX, AT THE TOP OF THE READING COLUMN (QA 30, the
   * frame's `contentPad` and `colMax`, then the state's min-height box with
   * its body centred in it). The body had been centred in the whole screen,
   * which put it 130-260px lower than the frame draws it.
   */
  const STATE_BOX: Record<
    "pause" | "rest" | "review-entry" | "resume-entry" | "review-done" | "ended",
    string
  > = {
    rest: "min-h-[520px] px-10",
    "resume-entry": "min-h-[420px] px-2",
    ended: "min-h-[420px] px-2",
    pause: "min-h-[460px]",
    "review-entry": "min-h-[520px] px-10",
    "review-done": "min-h-[520px] px-10",
  };
  const inPlayerChrome = (
    state: "pause" | "rest" | "review-entry" | "resume-entry" | "review-done" | "ended",
    body: ReactNode,
    onExit: () => void,
  ) => (
    <div
      data-player-state={state}
      className="mx-auto flex h-[calc(100dvh/var(--nevo-text-zoom,1))] w-full max-w-[1440px] flex-col bg-nevo-cream text-nevo-near-black"
    >
      <header
        className={cn(
          "flex shrink-0 flex-col gap-2.5 px-3.5 pt-2.5 pb-3",
          secondaryDim(attentionOn),
        )}
      >
        {topRow(onExit, state !== "review-entry" && state !== "review-done")}
      </header>
      {positionRows}
      <OfflineBanner />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-full p-6 sm:max-w-[684px] sm:p-8 xl:max-w-[760px] xl:p-10">
          <div
            className={cn(
              "flex flex-col items-center justify-center text-center text-nevo-near-black",
              STATE_BOX[state],
            )}
          >
            {body}
          </div>
        </div>
      </div>
      {(state === "pause" || state === "rest") && leaveDialog}
    </div>
  );


  // L14: the part is finished and the lesson closes - see `closeForSafety`.
  if (closedForSafety || refusedAs) {
    // 17i inside the player (handoff, 28 Nov): its one control, Back to my
    // lessons, under a plain rule - and no Ask Nevo (see `EndedState`).
    const back = () => exitTo(hrefs.lessons);
    return inPlayerChrome(
      "ended",
      <EndedState
        heading={WITHDRAWN_ENDING.heading}
        /*
         * The server's line where it took the lesson back online (S52);
         * the saved copy's own where that was withdrawn (L14); and none
         * where the batch said so with no line to say.
         */
        note={
          refusedAs?.message ??
          (withdrawn ? WITHDRAWN_ENDING.note[learnerRoute] : null)
        }
        onDone={back}
      />,
      back,
    );
  }

  /*
   * SCRUM-181: "THAT VERSION DIDN'T WORK." - when the completion write comes
   * back saying nothing landed and the server has rerouted the lesson (B98,
   * SCRUM-178). It replaces the check's result, or the completion screen if
   * the child moved on before the write answered. Design's words verbatim,
   * and no score, count or percentage. Its one action follows the server's
   * reroute: the lesson opens again from its `segmentPosition`, at its
   * `depth`, and its session is the one `POST /session` then hands back -
   * the same rerouted session (backend, 9 Oct). See `LessonRoute`.
   * A lesson nobody attempted is never sent here; it resumes from Home.
   */
  if (
    reroute &&
    onStartAgain &&
    (phase === "assessment" || phase === "complete")
  ) {
    return (
      <LessonMessage
        title={REROUTED.title}
        body={REROUTED.body}
        actionLabel={REROUTED.action}
        onAction={() => onStartAgain(reroute.segmentPosition, reroute.depth)}
      />
    );
  }

  // The review's entry is a state of the player (37d, handoff 28 Nov); the
  // assessment and a lesson's completion still take over the full screen.
  if (phase === "review-entry") {
    return inPlayerChrome(
      "review-entry",
      <ReviewEntryScreen
        lessonTitle={lesson.title}
        lastWorkedAt={lastWorkedAt}
        onBegin={() => setPhase("segments")}
      />,
      () => {
        // D36, by the exit now: the frame draws one control, Begin review
        // (Hub, 30 Nov). Not started is not completed: nothing goes to the
        // scheduler, so the concept stays due, and the lesson's own progress
        // is left alone as every review leaves it. Back to where the review
        // was opened from (Olayinka, 14 Oct), Home when that was not said.
        setEnding({ completionStatus: "exited", exitPosition: first.id });
        exitTo(reviewDoneHref);
      },
    );
  }

  /*
   * 17h, inside the player (L112 c): "Welcome back", then "Carry on from
   * here" starts the lesson at the saved place. The exit goes straight out,
   * as from the review's entry (Hub, 30 Nov): nothing has started on this
   * visit, so nothing is lost - and leaving is still recorded as leaving, at
   * the place the child stopped, as the leave dialog records it.
   */
  if (phase === "resume-entry") {
    /*
     * S48: the session's word on where the child stopped - only for the part
     * this lesson opened on, so the line never names a part the screen is
     * not about to show.
     */
    const stoppedAt =
      progress.opened?.resumePoint?.segmentId === lesson.segments[opening]?.id
        ? progress.opened.resumePoint
        : null;
    return inPlayerChrome(
      "resume-entry",
      <ResumeState
        partLabel={stoppedAt?.label ?? null}
        startingAgain={startingAgain}
        onCarryOn={() => {
          setPhase("segments");
          /*
           * SL-141 (S48): STOPPED AT A CHECK NOT PASSED YET, Carry on reopens
           * that check - the server's word (`unpassedCheckQuestionId`) - at
           * that question, rather than the reading under it.
           */
          const qid = stoppedAt?.stoppedAtUnpassedCheck
            ? stoppedAt.unpassedCheckQuestionId
            : null;
          const at = qid ? checksHere.findIndex((c) => c.id === qid) : -1;
          if (at < 0) return;
          setChecksDone((prev) => new Map(prev).set(segment.id, at));
          setCheckOpen(true);
        }}
        /*
         * "Start this lesson again" (S48): the server closes the open sitting
         * and starts one at the top; the player is then built afresh there,
         * as a reroute's start again is. Only where a sitting can be started.
         */
        onStartAgain={
          live && onStartAgain && getToken()
            ? () => {
                if (startingAgain) return;
                setStartingAgain(true);
                lessonsApi.startSession(lesson.id, { startAgain: true }).then(
                  (fresh) => onStartAgain(0, fresh.depth ?? "standard"),
                  (err: unknown) => {
                    // The two refusals the first open takes as the lesson's
                    // nothing-state are that here too; anything else gives
                    // the button back.
                    if (
                      isCompletedSessionUnavailable(err) ||
                      isPrerequisiteWorkRequired(err)
                    ) {
                      setStartAgainRefused(true);
                      return;
                    }
                    setStartingAgain(false);
                  },
                );
              }
            : undefined
        }
      />,
      () => {
        if (!finished) {
          endFocusEvents();
          reportProgress(LESSON_STATUS.EXITED, { segment: index });
        }
        setEnding({ completionStatus: "exited", exitPosition: segment.id });
        exitTo(hrefs.home);
      },
    );
  }

  // Break module (frame 18) — a calm full screen over the lesson. Ending it
  // resumes the advance the break interrupted (which may itself land on a
  // module boundary next).
  // A break the child took from a check, started on the sitting: the server
  // writes its start and end (see `takeBreakFromCheck`).
  const serverRecordsBreak = () =>
    (breakOrigin.current === "check" ||
      breakOrigin.current === "assessment" ||
      breakOrigin.current === "leave" ||
      breakOrigin.current === "reading" ||
      breakOrigin.current === "readingEnd") &&
    breakOnSitting.current !== null;
  /*
   * 18b: THE MICRO AND CONSOLIDATION BREAKS ARE TAKEN IN PLACE among the
   * segments - a card under the segment, the lesson still on screen (Lydia,
   * 25 Nov, L12).
   *
   * THE END-OF-LESSON CHECK'S BREAK IS 18B'S CARD TOO (Lydia, 1 Dec, L116):
   * its one control, "Keep going", and no automatic return - it had been the
   * takeover, which handed the child back by itself after two breaths. The
   * check stays mounted, unseen, under it, so its question, its pick and a
   * mark on its way are where the child left them; the card sits in the
   * check's own column. No frame draws it yet (audit 30 Nov, SL-186).
   */
  const breakInPlace = phase === "segments" && breakTakenInPlace(breakActive);
  const breakAsCard =
    breakInPlace || (phase === "assessment" && breakTakenInPlace(breakActive));
  const BreakView = breakAsCard ? InPlaceBreak : BreakScreen;
  const breakScreen = breakActive ? (
    <BreakView
      type={breakActive}
      // The catalogue's keys and no others: the break's type (B89, 8 Oct),
      // `trigger`, and how long it lasted. The segment is not among them.
      onStart={() => {
        if (serverRecordsBreak()) return;
        trackEvent(SIGNAL_EVENT_TYPES.BREAK_START, {
          breakType: breakActive,
          trigger: breakTrigger.current,
        });
      }}
      onEnd={(durationMs) => {
        if (serverRecordsBreak()) return;
        trackEvent(SIGNAL_EVENT_TYPES.BREAK_END, {
          breakType: breakActive,
          trigger: breakTrigger.current,
          durationMs,
        });
      }}
      onFeelings={(feelings) =>
        // `response` is the catalogue's key for what the child picked.
        trackEvent(SIGNAL_EVENT_TYPES.FEELING_CHECKIN, { response: feelings })
      }
      onDone={() => {
        setBreakActive(null);
        setObserved((o) => ({ ...o, breaksTaken: o.breaksTaken + 1 }));
        // An offered break returns to the segment it interrupted; a
        // plan-delivered one resumes the advance it intercepted; the
        // child's own, from the check, returns to the check - and from the
        // end-of-lesson check, to the question it was taken on.
        if (breakOrigin.current === "advance") continueAdvance();
        if (breakOrigin.current === "check") {
          returnFromBreak();
          setCheckOpen(true);
        }
        if (breakOrigin.current === "assessment") returnFromBreak();
        // From the leave dialog: back to the part it was taken on. From the
        // reading's pause card: the same, at the group after the pause.
        if (
          breakOrigin.current === "leave" ||
          breakOrigin.current === "reading"
        )
          returnFromBreak();
        // From the end-of-reading pause: on, as its Keep going would have.
        if (breakOrigin.current === "readingEnd") {
          returnFromBreak();
          nextFrom(true);
        }
      }}
    />
  ) : null;

  if (phase === "assessment") {
    // The child's own break, over the check, which stays mounted under it.
    // The only break the check phase can hold: the others start, and end,
    // among the segments.
    const onBreak = breakScreen !== null;
    return (
      <>
        <div hidden={onBreak || undefined}>
          <AfterLessonAssessment
            onTakeBreak={takeBreakFromAssessment}
            onTapOut={tapOutOfAssessment}
            assessment={lesson.assessment!}
            reading={readingOn}
            onAudioBusy={(phase) => trackBusy(BUSY_REASON.MEDIA_PLAYING, phase)}
            resumeAt={checkResume?.at}
            result={live ? resultStateFrom(progress.saved) : undefined}
            resultPending={verdictPending}
            resultUnread={resultUnread}
            onReread={() => {
              setRereadAsked(true);
              progress.resend();
            }}
            onBackToLessons={() => {
              // The check is finished either way: the completion is held and
              // goes when it can (`useLessonProgress`).
              setEnding(finishedAs);
              exitTo(hrefs.lessons);
            }}
            outcome={live ? checkOutcomeFrom(progress.saved) : null}
            onComplete={finishCheck}
            onLeave={(checkPosition) => {
              /*
               * D36: LEAVING THE CHECK IS NOT FINISHING IT, AND NOT FAILING IT.
               *
               * `exited` at the last segment, the same record the leave dialog
               * makes - so the lesson stays unfinished and comes back on Home to
               * pick up. No `resultState`, on this write or any: it is the
               * server's to derive from its own marks since B98, and the write's
               * field is deprecated. The answers already given were stored one by
               * one as they were confirmed.
               *
               * B49: and WHERE in the check, so it reopens there the same day.
               * None from the intro - a check not begun has no place to keep.
               *
               * NOTHING FOR A FINISHED LESSON REOPENED (D22), as the leave dialog
               * writes nothing for one: `exited` here demoted a lesson the child
               * had completed back to unfinished work on Home.
               */
              const last = total - 1;
              const pos = modulePositionFor(lesson, last);
              if (!review && !finished) {
                reportProgress(LESSON_STATUS.EXITED, {
                  segment: last,
                  ...(pos ? { module: pos.moduleIndex } : {}),
                  ...(checkPosition !== undefined ? { check: checkPosition } : {}),
                });
              }
              setEnding({
                completionStatus: "exited",
                exitPosition: lesson.segments[last].id,
              });
              exitTo(hrefs.home);
            }}
            onAnswer={({ questionIndex, selectedId, responseTimeMs }) => {
              // The pick goes up on the attempt, where the server marks it - with
              // the time it took, as the check measured it (Lydia, 17 Oct). No
              // hint is ever shown on the after-lesson check, so none is sent.
              // The question moves on that mark (test 9).
              const question = lesson.assessment?.questions[questionIndex];
              const checkpointId = question?.id;
              const reply = markAttempt(
                answerFor({
                  questionId: checkpointId,
                  source: "assessment",
                  choice: question?.options.find((o) => o.id === selectedId),
                  responseTimeMs,
                }),
                // Offline only: the package's key - none online, where the
                // server holds it (41c2f83), so no mark rather than a wrong one.
                () => keyMark(selectedId, question?.correctId),
              );
              /*
               * THE CATALOGUE'S KEYS, `segmentId` and `questionId`, and nothing it
               * does not declare: correctness is decided on the server against the
               * stored answer, so `correct` - and the pick and its timing beside it
               * - are not sent here; the pick and its timing ride the attempt
               * above. NO `segmentId`: an after-lesson question
               * belongs to the lesson, not to any one segment, and naming the last
               * one would put the answer on a segment it was never about - and
               * the catalogue makes it optional for exactly this (9 Oct).
               * `source` says it is the after-lesson check's (B90/B92, 8 Oct).
               */
              trackEvent(SIGNAL_EVENT_TYPES.COMPREHENSION_RESPONSE, {
                ...(checkpointId ? { questionId: checkpointId } : {}),
                source: "assessment",
              });
              // The first answer to each question, for the scheduler. `Map.set` is
              // guarded so a re-answer cannot overwrite what they knew first time.
              /*
               * NO SCAFFOLD ATTEMPT RIDES BESIDE IT ANY MORE. `POST
               * /api/intelligence/scaffolds/attempt` refuses every student write
               * without persisted server evidence (422
               * `server_marked_attempt_required`), and the answer above already
               * moves support: "Review/scaffold compatibility writes require
               * persisted server evidence; normal lesson completion/answers
               * already update these mechanisms" (Teslim's 19 Oct contract,
               * d461b60). It also sent a device verdict the server no longer
               * takes from a student.
               */
              // Record the pick (first per question) for the Review Answers screen.
              reviewAnswers.current = [
                ...reviewAnswers.current.filter(
                  (a) => a.questionIndex !== questionIndex,
                ),
                { questionIndex, selectedId },
              ];
              saveReviewAnswers(lesson.id, reviewAnswers.current);
              // Its mark, once it lands: the scheduler's first answer (#11), and
              // the right or wrong Review Answers draws (#5). One the server
              // could not mark is evidence of nothing.
              onVerdict(reply, (mark) => {
                if (mark !== null && !firstAnswers.current.has(questionIndex)) {
                  firstAnswers.current.set(questionIndex, mark);
                }
                reviewAnswers.current = reviewAnswers.current.map((a) =>
                  a.questionIndex === questionIndex && a.selectedId === selectedId
                    ? { ...a, correct: mark }
                    : a,
                );
                saveReviewAnswers(lesson.id, reviewAnswers.current);
              });
              return reply;
            }}
            onFinish={() => {
              setPhase("complete");
              setEnding(finishedAs);
            }}
            onReviewAnswers={() => {
              // The lesson IS finished at this point - reviewing is a way of
              // leaving it, not of abandoning it.
              markComplete();
              setEnding(finishedAs);
              exitTo(hrefs.ending(lesson.id, "review"));
            }}
          />
        </div>
        {onBreak && (
          <div className="flex min-h-[calc(100dvh/var(--nevo-text-zoom,1))] flex-col justify-center bg-nevo-cream px-6 pb-7 sm:px-8 xl:px-10">
            <div className="mx-auto w-full max-w-[600px] xl:max-w-[640px]">
              {breakScreen}
            </div>
          </div>
        )}
      </>
    );
  }

  if (phase === "complete") {
    // "Your progress is saved" is a REPORT, so it appears once the completion
    // write has landed and not before - not while it is in flight, not while
    // it waits on a session, and never for a lesson nothing writes. It was the
    // screen's default and showed in all of those. When the write did not
    // reach Nevo the child is told, in the same words the daily warm-up uses.
    const savedNote = progress.completionFailed
      ? "We couldn't save that just now - that's on us, not you. Your work is still yours."
      : progress.completionSaved
        ? "Your progress is saved."
        : undefined;

    // Review sessions close on their own variant (37d) - the standard
    // completion screen with only the message swapped, and the message is
    // only what the scheduler confirmed (D40). The frame's "is settling in"
    // and "once more before it fully sticks" go with it: the first claims the
    // movement the heading now waits for, the second a count nothing carries.
    if (review) {
      const copy = reviewCompletionCopy(reviewShown);
      // Back to where the review was opened from (Olayinka, 14 Oct) - by
      // Done, or straight out by the exit: the review is over (Hub, 30 Nov).
      const done = () => exitTo(reviewDoneHref);
      return inPlayerChrome(
        "review-done",
        <ReviewDoneState
          heading={copy.heading}
          headingHeld={copy.held}
          note={
            copy.bringBack && !progress.completionFailed
              ? REVIEW_COPY.later
              : savedNote
          }
          onDone={done}
        />,
        done,
      );
    }
    /*
     * D142: A PARTIAL COPY'S END IS NOT THE LESSON DONE. It stopped short of
     * its modules, recap and check and is written `exited`, not completed (see
     * `markComplete`), so "That's the lesson done." was untrue. Design's words,
     * 8 Oct, and nothing else: no saved line, since nothing here was completed
     * to save, and no summary, which is the recap this copy lacks.
     */
    if (partial) {
      return (
        <LessonComplete
          onDone={() => exitTo(hrefs.lessons)}
          heading={PARTIAL_ENDING.heading}
          note={PARTIAL_ENDING.note}
        />
      );
    }
    const seeSummary = lesson.summary
      ? () => exitTo(hrefs.ending(lesson.id, "summary"))
      : undefined;
    // Her end-of-lesson wait while the completion write is on its way. A
    // partial copy writes no completion and a review closes on its own
    // words, so neither says it.
    const saving =
      live && !progress.completionSaved && !progress.completionFailed;
    /*
     * /me's completion (its frame 18) draws ONE button, "See how this one
     * went", on to the summary (18a). Under the school's own gate: with no
     * summary there is nothing for it to open, and the screen keeps its way
     * back to the lessons instead.
     */
    if (learnerRoute === "me" && seeSummary) {
      return (
        <LessonComplete
          onDone={seeSummary}
          doneLabel={ME_SEE_HOW_IT_WENT}
          meFrame
          note={savedNote}
          saving={saving}
        />
      );
    }
    return (
      <LessonComplete
        onDone={() => exitTo(hrefs.lessons)}
        note={savedNote}
        saving={saving}
        onSeeSummary={seeSummary}
      />
    );
  }

  if (breakScreen && !breakInPlace) return breakScreen;

  // 17e's pause, inside the player (handoff, 28 Nov) - see
  // `ReadingPauseScreen`. Mid-lesson, so the exit asks, as it does anywhere
  // in the lesson.
  // 37c's rest, inside the player (QA 30): the part comes back at the next
  // piece on Continue. Mid-lesson, so the exit asks, as it does anywhere.
  if (readingRest?.segmentId === segment.id) {
    const at = readingRest.at;
    return inPlayerChrome(
      "rest",
      <RestState
        onContinue={() => {
          setReadingRest(null);
          setReadingResume({ segmentId: segment.id, at });
        }}
      />,
      requestExit,
    );
  }

  if (readingPause?.segmentId === segment.id) {
    const questionsNext =
      readingPause.end &&
      ((Boolean(segment.quickCheck) && !passedChecks.has(segment.id)) ||
        (index === total - 1 && hasAssessment && !review));
    return inPlayerChrome(
      "pause",
      <ReadingPauseScreen
        end={readingPause.end}
        questionsNext={questionsNext}
        onKeepGoing={keepGoingFromPause}
        onTakeBreak={breakFromPause}
      />,
      requestExit,
    );
  }

  // Module boundary landing (SCRUM-101) — a full player screen between modules,
  // never a modal. Its one action, Continue, completes the move (D91).
  if (boundaryTo !== null) {
    const modules = lessonModules(lesson);
    const nextPos = modulePositionFor(lesson, boundaryTo);
    if (modules && nextPos) {
      return (
        <ModuleBoundaryScreen
          lessonTitle={lesson.title}
          finished={modules[nextPos.moduleIndex - 1]}
          next={nextPos.module}
          nextModuleIndex={nextPos.moduleIndex}
          moduleCount={nextPos.moduleCount}
          lessonProgress={boundaryTo / total}
          showRecap={Boolean(plan?.accommodations?.attention)}
          onReached={() =>
            trackEvent(SIGNAL_EVENT_TYPES.MODULE_BOUNDARY_REACHED, {
              moduleId: nextPos.module.id,
            })
          }
          onAction={(action) =>
            trackEvent(SIGNAL_EVENT_TYPES.MODULE_BOUNDARY_ACTION, {
              moduleId: nextPos.module.id,
              action,
            })
          }
          onEnterNext={() => {
            setBoundaryTo(null);
            go(boundaryTo);
          }}
        />
      );
    }
  }

  /*
   * §4 `offer_hint`: the unrequested hint, drawn in one place at a time - in
   * the open check with its question (`hintInSheet`), or under the content,
   * or, on the solver, in its step's hint place (17a), passed in.
   */
  const hintCard =
    hintHere && hintText ? (
      <HintOverlay
        hint={hintText}
        onClose={() => setClosedHints((prev) => new Set(prev).add(hintKey))}
        onSeen={() =>
          setSeenHints((prev) =>
            prev.has(hintKey) ? prev : new Set(prev).add(hintKey),
          )
        }
      />
    ) : null;

  return (
    /*
     * ONE SCREEN HIGH, AND ONLY THE COLUMN SCROLLS - the player frame's
     * `flex:1 1 auto;min-height:0;overflow-y:auto` between a pinned top and a
     * pinned arrow row (17c pins it on a chunk longer than the screen). The
     * page scrolled before, so the header went off the top and Next sat below
     * the fold on the first segment. Divided by the text-size zoom, which
     * scales `dvh` too - see globals.css.
     */
    // Above 1,440 the player holds and centres (Lydia, 16 Nov, SCRUM-347): its
    // full-width header and arrows stop growing with the window.
    <div className="mx-auto flex h-[calc(100dvh/var(--nevo-text-zoom,1))] w-full max-w-[1440px] flex-col bg-nevo-cream text-nevo-near-black">
      {/* Top bar: exit + title, then the density toggle (while the text shows).
          Frame: 10/14/12 padding, whole bar carries the secondary dim. */}
      <header
        className={cn(
          "flex shrink-0 flex-col gap-2.5 px-3.5 pt-2.5 pb-3",
          secondaryDim(attentionOn),
        )}
      >
        {topRow(requestExit)}
        {/* THE CONTROL COLUMN (Nevo Lesson Player Frame, 51b9e2a): right
            aligned under the title row, 8px apart - the format group, then
            the depth chips. The dots stay in the row above, beside the title,
            untouched: a different shape in a different place doing a
            different job from the format marker. */}
        {(formatRow || densityRow) && (
          <div className="flex flex-col items-end gap-2">
            {/* The format group, only for a section with two formats or more,
                and nothing held in its place on one with fewer (Lydia, 26 Oct
                #7). */}
            {formatRow && (
              <div className="flex justify-end">
                <FormatGroup
                  formats={formatsHere}
                  // Mid-switch the pill picked reads selected (frame).
                  current={switchingHere ?? modality}
                  recommended={recommendedHere}
                  onPick={pickFormat}
                  busy={switchingHere !== null}
                />
              </div>
            )}
            {/* Frame: the density toggle sits on its own right-aligned row,
                below the formats and only on the text - it reshapes text.
                Absent entirely when the segment has no reshapes to offer,
                rather than an empty pill rail.

                HELD, UNSEEN, OVER A PICTURE OR A RECORDING of a section whose
                text has chips, so switching format there never lifts the
                position line and the progress - a change of version is felt,
                not seen (rule 7). Nowhere else (Lydia, 26 Oct #7): see
                `densityRow`. */}
            {densityRow && (
              <div
                className={cn(
                  "flex justify-end",
                  densitySegments.length === 0 && "invisible",
                )}
                aria-hidden={densitySegments.length === 0 || undefined}
                inert={densitySegments.length === 0}
              >
                <AdaptiveToggleBar
                  segments={
                    densitySegments.length > 0 ? densitySegments : textChips
                  }
                  onSelect={pickDensity}
                />
              </div>
            )}
          </div>
        )}
      </header>

      {positionRows}

      {/* Calm banner while the device is offline — the cached lesson stays usable */}
      <OfflineBanner />

      {/* Content — centered reading column. Its violet frame went with the
          step-up offer it accompanied (D28). */}
      <div ref={columnRef} className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            // The 88px bottom padding on mobile was sized to clear the Ask Nevo
            // trigger, which is `fixed` and would land on this column. Ask Nevo
            // is no longer mounted over lesson content (IA 31, see
            // `LessonAskNevo`), so it clears nothing now; the last line simply
            // stops well above the chevrons. `sm:p-8` and `xl:p-10` reset it
            // on their own, because their media rules come after the base
            // utility.
            //
            // THE FRAME'S COLUMN IS 620px (tablet) AND 680px (desktop) INSIDE
            // ITS 32px AND 40px SIDE PADDING, not including it (d6b9fbc,
            // measured in its source on the 22 Oct on-screen check): the
            // padding is on the scroll area and the max width on the column
            // in it. So this box is the column plus its padding, 684px and
            // 760px - at 820 wide the text is 620 at x100, at 1280 it is 680
            // at x300 - and below those widths it is the screen less the
            // padding, as the frame's is.
            "mx-auto w-full max-w-full p-6 pb-[88px] sm:max-w-[684px] sm:p-8 xl:max-w-[760px] xl:p-10",
            // A CALCULATION IS THE SOLVER FRAME'S COLUMN, wider than reading:
            // 680 inside 40/44 on a tablet, 880 inside 40/48 on a desktop.
            // It was held to the reading column, so 600 on a desktop.
            calcShowing &&
              "md:max-w-[768px] md:px-11 md:py-10 xl:max-w-[976px] xl:px-12 xl:py-10",
          )}
        >
          {/* The frame's mid-switch cue (51b9e2a): a quiet ring and "One
              moment" above the content, while a format the child picked is
              on its way to the server - the content dims where it is, and
              nothing replaces it. */}
          {switchingHere && (
            <div
              role="status"
              className="mb-[18px] flex items-center justify-center gap-2.5 motion-safe:animate-in motion-safe:fade-in-0"
            >
              <span
                aria-hidden="true"
                className="block size-[18px] rounded-full border-[2.5px] border-nevo-navy/20 border-t-nevo-navy motion-safe:animate-[spin_900ms_linear_infinite]"
              />
              <span className="text-sm text-nevo-near-black/68">
                One moment
              </span>
            </div>
          )}
          <div
            className={cn(
              "motion-safe:transition-opacity motion-safe:duration-200",
              switchingHere && "opacity-45",
            )}
          >
            {/*
              ON THE FIRST SEGMENT ONLY. A note is about the work as a whole,
              and repeating it above every segment would turn a person's message
              into chrome - read once, then ignored. It sits at the top of the
              reading column rather than in the fixed header so it scrolls away
              like the thing it is: something to read before starting, not a
              banner about the lesson.

              It is deliberately NOT inside the density path - see TeacherNote.
            */}
            {index === 0 && teacherNote && (
              <TeacherNote
                note={teacherNote.text}
                author={teacherNote.author}
                reading={readingOn}
              />
            )}
            {/* /me: a passage the safety check flagged and the server
                released (Lydia, 8 Dec, M26). The naming line beneath the
                lesson, read once like the note above, then the mark on the
                section where it is. Neither interrupts. */}
            {index === 0 && <CheckedLessonLine parts={lesson.checkedParts} />}
            {/* /me: where a part held for safety review was (ME-K27; M27,
                M41), before this section's own mark and words. */}
            <HeldPartsHere parts={heldHere} />
            {segment.checkedBeforeRelease && <CheckedSectionMark />}
            {feedback && <FeedbackStrip message={feedback} />}
            {/* SCRUM-282: the other ways in, in place, after a miss. */}
            <WaysInCard
              ways={waysHere.ways}
              suggested={waysHere.suggested}
              onTake={takeWay}
              reading={readingOn}
            />
            {(handoffHere || enginePanel) && (
                <SocraticPanel
                  key={
                    handoffHere
                      ? `handoff-${segment.id}-${handoffHere.run}`
                      : `socratic-${segment.id}`
                  }
                  prompts={handoffHere ? handoffHere.prompts : guidedPrompts}
                  /*
                   * SCRUM-241: TWO WAYS IN, AND THE PANEL IS TOLD WHICH. The
                   * server's hand-off (B94, `handOffFrom`), taken from "Talk it
                   * through", ends on Keep going - back to the check, asked
                   * afresh (Lydia's gate, 23 Oct). Otherwise it is the
                   * engine's `show_socratic_panel`, opened by the child from
                   * the confusion prompt, and ends on the way back to the
                   * question - the check, while it is still to pass. One panel
                   * at a time: a hand-off is the one on screen.
                   */
                  entry={handoffHere ? "handoff" : "self"}
                  onTryAgain={
                    !handoffHere &&
                    segment.quickCheck &&
                    !passedChecks.has(segment.id)
                      ? () => setCheckOpen(true)
                      : undefined
                  }
                  /*
                   * Keep going is on the panel from the moment it opens
                   * (SCRUM-275). After a hand-off it goes back to the check,
                   * as Next does there; on a panel the child opened it only
                   * closes it.
                   */
                  onKeepGoing={handoffHere ? backToCheckAfterHandoff : undefined}
                  dock={panelDock}
                  onShown={(promptIds) => {
                    // Reached through the panel is not reached first time: a
                    // check answered after it reports as after help (B28).
                    hintedSegments.current.add(segment.id);
                    for (const promptId of promptIds)
                      trackEvent(SIGNAL_EVENT_TYPES.GUIDED_QUESTION_SHOWN, {
                        segmentId: segment.id,
                        promptId,
                      });
                    /*
                     * B74: A RENDERED SOCRATIC PANEL IS AN ADAPTATION APPLIED.
                     * The hand-off's is counted here, once per segment - a
                     * second hand-off on the same segment is the same panel
                     * arriving again. The engine's own panel is counted with
                     * the other applied adaptations, not here.
                     */
                    if (handoffHere && !handoffsApplied.current.has(segment.id)) {
                      handoffsApplied.current.add(segment.id);
                      noteApplied();
                    }
                  }}
                  onAnswer={(promptId, reply, outcome) =>
                    answerGuided(promptId, outcome, reply)
                  }
                  onAbandon={(promptId) => answerGuided(promptId, "abandoned")}
                />
              )}
            {calcShowing && calcBreakOn === segment.id && (
              <CalculationBreakCard onReady={endCalcBreak} />
            )}
            <div
              // Remount on either axis so entry motion replays and per-modality
              // state (audio playback, ticked steps) never leaks across segments.
              key={`${segment.id}:${modality}`}
              ref={bodyRef}
              // The calculation waits under the break's card, just as the
              // child left it, and takes nothing until they are back.
              inert={calcBreakOn === segment.id}
              /*
               * FOCUSABLE, BECAUSE THE REMOUNT ABOVE DESTROYS FOCUS.
               *
               * Changing the key throws this subtree away and builds a new one,
               * so anything focused inside it goes with it and the browser drops
               * focus to <body>. A child using a keyboard or switch access was
               * therefore returned to the top of the document on every single
               * advance, and had to tab back down through the whole player to
               * reach the next piece of content. Nothing on screen said so.
               *
               * `role="group"` with the position as its name so that landing here
               * announces "Part 3 of 10" before
               * the content - the orientation a sighted child gets for free from
               * the line above the progress bar. Once per opening (D148): see
               * `positionSaidOn`.
               */
              tabIndex={-1}
              role="group"
              aria-label={
                positionSaidOn === segment.id
                  ? undefined
                  : positionLine(lesson, index)
              }
              onBlur={(e) => {
                // Focus leaving the group, not moving inside it.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setPositionSaidOn(segment.id);
              }}
              className={cn(
                // The ring is drawn inside the group: the column scrolls now,
                // and clips anything drawn outside what it holds.
                "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 motion-safe:ease-nevo-slide focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-nevo-navy",
                // D25: the engine's density, as spacing and nothing else.
                densitySpacing(
                  entryDensity.segmentId === segment.id
                    ? entryDensity.level
                    : null,
                ),
              )}
            >
              <SegmentBody
                segment={segment}
                modality={modality}
                padDock={padDock}
                supportLevel={supportLevel}
                // The child's own Slower, the lesson's pace - never the
                // engine's standing density, which this screen does not draw.
                calcSlower={manualDensity === DENSITY.SLOWER}
                onCalcSlower={() => pickDensity(DENSITY.SLOWER)}
                calcMoreSupport={moreSupport}
                onCalcMoreSupport={pickMoreSupport}
                calcSupport={
                  calcSupport?.segmentId === segment.id
                    ? { stepId: calcSupport.stepId, level: calcSupport.level }
                    : null
                }
                onSystemScroll={systemScrolled}
                engineHint={
                  hintHere && hintText && !hintInSheet ? hintText : undefined
                }
                onEngineHintClosed={() =>
                  setClosedHints((prev) => new Set(prev).add(hintKey))
                }
                density={effectiveDensity}
                reading={readingOn}
                attention={attentionOn}
                rechunkPart={rechunk?.at}
                onReadProgress={noteReadProgress}
                readingResumeAt={
                  readingResume?.segmentId === segment.id
                    ? readingResume.at
                    : undefined
                }
                onReadingPause={pauseReading}
                onReadingRest={(at) => setReadingRest({ segmentId: segment.id, at })}
                onChunkSeen={(chunkId, action) =>
                  trackEvent(SIGNAL_EVENT_TYPES.READING_CHUNK_VIEWED, {
                    segmentId: segment.id,
                    chunkId,
                    action,
                    formFactor: formFactor(),
                  })
                }
                onReplay={() => {
                  trackEvent(SIGNAL_EVENT_TYPES.REPLAY, { segmentId: segment.id });
                  setObserved((o) => ({ ...o, replays: o.replays + 1 }));
                }}
                onNarrationPlayed={() =>
                  trackEvent(SIGNAL_EVENT_TYPES.NARRATION_PLAYED, {
                    segmentId: segment.id,
                  })
                }
                onAudioBusy={(phase) =>
                  trackBusy(BUSY_REASON.MEDIA_PLAYING, phase)
                }
                onMediaFailed={(channel, reason) =>
                  trackEvent(SIGNAL_EVENT_TYPES.MEDIA_LOAD_FAILED, {
                    segmentId: segment.id,
                    channel,
                    reason,
                  })
                }
                onCalcSolved={(solved) => {
                  setSolvedCalcs((prev) => new Set(prev).add(segment.id));
                  // Solving the calculation is the centrepiece interaction of
                  // 17b and emitted NOTHING - the local set was the only trace.
                  trackEvent(SIGNAL_EVENT_TYPES.CALCULATION_COMPLETE, {
                    segmentId: segment.id,
                  });
                  /*
                   * THE SOLVED CALCULATION IS AN ANSWER OF ITS OWN, keyed on the
                   * segment: the one calculation answer support fades on, judged
                   * by the server from the steps' answers beside it - so it goes
                   * after them, once the last step's has landed or been held.
                   */
                  const completion = calculationAttemptFor({
                    segmentId: segment.id,
                    problemId: segment.id,
                    answer: segment.calculation?.answer,
                    responseTimeMs: solved.responseTimeMs,
                  });
                  if (!live || !completion) return;
                  void Promise.allSettled(attemptWrites.current).then(() =>
                    saveAttempt(completion),
                  );
                }}
                onCalcGiven={(given, packageMark) =>
                  /*
                   * EVERY STEP THE CHILD COMMITS IS WRITTEN, each wrong try its
                   * own answer, for the server to mark: the engine's error
                   * streak - what offers a hint, though never the Socratic
                   * panel here (Lydia, 26 Oct #1) - is read from marked
                   * answers alone, so a calculation got
                   * wrong could never make support rise (Lydia, 17 Oct). In
                   * addition to the step's signal below, never in the child's
                   * way. What the server says back about a miss is support in
                   * that step, and only that (`noteCalcSupport`).
                   *
                   * The step moves on the MARK its reply carries (test 9); the
                   * package's `packageMark` only where no reply comes.
                   */
                  markAttempt(
                    calculationAttemptFor({
                      segmentId: segment.id,
                      problemId: given.stepId,
                      answer: given.answer,
                      responseTimeMs: given.responseTimeMs,
                      hinted: given.hinted,
                    }),
                    () => packageMark,
                    (stored) => noteCalcSupport(segment.id, stored),
                  )
                }
                onCalcCommitted={(stepId) =>
                  // The catalogue's keys, exactly: which step, never whether
                  // it was right - as it is committed, before its mark.
                  trackEvent(SIGNAL_EVENT_TYPES.CALCULATION_STEP_RESPONSE, {
                    segmentId: segment.id,
                    stepId,
                  })
                }
                onCalcStep={(_stepId, mark) => {
                  // The error streak the engine is sent, from the step's
                  // MARK (test 9, #10). One the server could not mark counts
                  // for nothing.
                  if (mark !== null) noteAnswer(mark);
                }}
                onPiecePlaced={(stepId) =>
                  trackEvent(SIGNAL_EVENT_TYPES.MANIPULATIVE_PIECE_PLACED, {
                    segmentId: segment.id,
                    stepId,
                  })
                }
                // D211's line has done its job once the child acts on the
                // step, and the column wants its room back for the step.
                onCalcAct={() => setHeldNextOn(null)}
                onCalcFailed={(error) => {
                  // Its text from here on, and reported - see `failedCalcs`.
                  // Forward is no longer held for a solve that cannot happen.
                  setFailedCalcs((prev) => new Map(prev).set(segment.id, error));
                  setModality(MODALITY.TEXT);
                  setHeldNextOn(null);
                }}
                onCalcHint={() => {
                  /*
                   * THE HINT A CHILD OPENS WAS SILENT (audit 44). Opening it is
                   * both halves of the catalogue's pair: a hint shown "whether
                   * or not the child asked for one", and one "they had to open"
                   * acted on. The concept rides along where the payload names
                   * one; no hint index, which nothing defines.
                   */
                  const conceptId = segment.calculation?.conceptId;
                  trackEvent(SIGNAL_EVENT_TYPES.HINT_OFFERED, {
                    segmentId: segment.id,
                    ...(conceptId ? { conceptId } : {}),
                  });
                  trackEvent(SIGNAL_EVENT_TYPES.HINT_USED, {
                    segmentId: segment.id,
                    ...(conceptId ? { conceptId } : {}),
                  });
                  // A right answer to this segment's check is `after_hint` now.
                  hintedSegments.current.add(segment.id);
                }}
                onCalcHintShown={(from) => {
                  // B131: as it is drawn. The engine's, once per hint.
                  if (from === "engine") {
                    offerHint(segment.id, hintKey);
                    return;
                  }
                  // The step's own hint, shown without being asked for: a
                  // strong level's, or a miss's (L112 b).
                  const conceptId = segment.calculation?.conceptId;
                  trackEvent(SIGNAL_EVENT_TYPES.HINT_OFFERED, {
                    segmentId: segment.id,
                    ...(conceptId ? { conceptId } : {}),
                  });
                  hintedSegments.current.add(segment.id);
                }}
                onCalcHintUsed={(from) => {
                  // B130: the step submitted with it on screen, once a step.
                  const conceptId =
                    from === "step" ? segment.calculation?.conceptId : undefined;
                  trackEvent(SIGNAL_EVENT_TYPES.HINT_USED, {
                    segmentId: segment.id,
                    ...(conceptId ? { conceptId } : {}),
                  });
                }}
              />
            </div>
            {/* §4 `offer_hint`: under the content, while no check is open. */}
            {!calcShowing && !hintInSheet && hintCard}
            {/* 18b: the micro or consolidation break, under the segment. */}
            {breakInPlace && breakScreen}
          </div>
        </div>
      </div>

      {checkShown && (
        <QuickCheckSheet
          // Remounted per check, so each is asked with nothing picked - and
          // again when a hand-off panel ends back at it (`askedAfresh`).
          key={`check-${segment.id}-${checkShown.at}-${askedAfresh}`}
          check={checkShown.check}
          position={
            checksHere.length > 1
              ? { at: checkShown.at + 1, of: checksHere.length }
              : undefined
          }
          open={checkOpen}
          onTapOut={tapOutOfCheck}
          onTakeBreak={takeBreakFromCheck}
          // The engine's hint for this segment, with its question - see
          // `hintInSheet`.
          hint={hintInSheet ? hintCard : null}
          reading={readingOn}
          // A miss is held, then gives way to the ways in - the question
          // still open on this section (`gaveWayOn`).
          onGiveWay={() => {
            setGaveWayOn(segment.id);
            setCheckOpen(false);
          }}
          // The server's re-teaching for this check, for the re-teach box
          // (17f) - and the ways it offers here, for a second miss there.
          reteaching={reteachHere}
          ways={waysHere.ways}
          onTakeWay={(way) => {
            setGaveWayOn(segment.id);
            setCheckOpen(false);
            takeWay(way);
          }}
          /*
           * TYPED FROM THE CHECK (Lydia, 1 Dec, L103): the route needs the
           * sitting, so only on a live one, and only for a check the server
           * allows on paper (`check.paper`). A pass is the server's word
           * (S38, `countsAsCheckPass`), and does what a right answer does:
           * the check behind the child, the section once every one is.
           * Not on /me, where the route answers 403 until ME-K1 opens it
           * (plan row 27: absent until then).
           */
          typed={
            live &&
            learnerRoute !== "me" &&
            progress.sessionId &&
            checkShown.check.id &&
            checkShown.check.paper
              ? {
                  submit: (steps, clientSubmissionId) =>
                    paperWorkApi.submitTyped(lesson.id, {
                      sessionId: progress.sessionId!,
                      // A step-up's is its own part's (S75).
                      segmentId:
                        stepUpHere && checkShown.check === stepUpHere.check
                          ? stepUpHere.segmentId
                          : segment.id,
                      questionId: checkShown.check.id!,
                      clientSubmissionId,
                      steps,
                    }),
                  onPassed: () => {
                    const { check, at } = checkShown;
                    const here = segment.id;
                    answeredRight.current.add(check.id ?? here);
                    setOfferedHandoff((o) => (o?.segmentId === here ? null : o));
                    setRightOn(here);
                    setChecksDone((prev) =>
                      new Map(prev).set(here, Math.max(at + 1, prev.get(here) ?? 0)),
                    );
                    if (at + 1 >= checksHere.length)
                      setPassedChecks((prev) => new Set(prev).add(here));
                  },
                }
              : undefined
          }
          // The third miss's hand-off, on offer for the child to take (her 12).
          talkItThrough={
            offeredHandoff?.segmentId === segment.id
              ? () => takeHandoff(segment.id)
              : undefined
          }
          onAudioBusy={(phase) => trackBusy(BUSY_REASON.MEDIA_PLAYING, phase)}
          onAnswered={(answered) => {
            const { check, at } = checkShown;
            const checkpointId = check.id;
            const key = checkKey(segment.id, check, at);
            const here = segment.id;
            const hinted = hintedSegments.current.has(here);
            // The catalogue's keys, `source` naming a quick check's answer
            // from the after-lesson check's; the pick goes up on the attempt
            // below, where the server marks it - with the time it took as the
            // sheet measured it, and whether a hint was on screen for it (B28),
            // so two instant right taps do not count as learned (Lydia, 17
            // Oct).
            trackEvent(SIGNAL_EVENT_TYPES.COMPREHENSION_RESPONSE, {
              segmentId: segment.id,
              ...(checkpointId ? { questionId: checkpointId } : {}),
              source: "checkpoint",
            });
            const reply = markAttempt(
              answerFor({
                questionId: checkpointId,
                // A step-up is marked under its own part (S75), which can be
                // an earlier one; every other check under this one.
                segmentId:
                  stepUpHere && check === stepUpHere.check
                    ? stepUpHere.segmentId
                    : here,
                source: "checkpoint",
                choice: check.options.find(
                  (o) => o.id === answered.selectedId,
                ),
                responseTimeMs: answered.responseTimeMs,
                hinted,
              }),
              // Offline only: the package's key (test 9) - none online.
              () => keyMark(answered.selectedId, check.correctId),
              // B94: the server's answer may hand this child off; and a miss
              // brings the section's other ways in (SCRUM-282).
              (stored) => {
                handOffFrom(here, stored);
                noteReteaching(here, stored);
                // The server's own gate, where it is on (`shownHolds`).
                noteServerGate(here, stored.comprehensionGate);
              },
            );
            /*
             * WHAT FOLLOWS FROM THE ANSWER FOLLOWS ITS MARK (test 9), never
             * the device's: whether the check is passed, the error streak the
             * engine is sent (#10), and which pick first got it, for the
             * scheduler (#11). An answer the server could not mark counts
             * for neither, and holds no one.
             *
             * PASSED ON `correct`, NOT `canAdvance` ALONE. With the gate off -
             * production - the server answers `required: false, canAdvance:
             * true` to every answer, wrong ones too (comprehension.py,
             * ca58ae5), so passing on it would let a wrong answer through,
             * against Lydia's 23 Oct gate. Where the gate is on, the section
             * also waits for its `canAdvance` (`noteServerGate`, `shownHolds`).
             */
            onVerdict(reply, (mark: Verdict) => {
              if (mark === true) {
                answeredRight.current.add(checkpointId ?? here);
                // A right answer since withdraws a "Talk it through" on offer.
                setOfferedHandoff((o) => (o?.segmentId === here ? null : o));
              }
              if (mark !== null) noteAnswer(mark);
              // Which pick first got it - a miss re-opens the check until it
              // is passed, so "passed" is true of everyone.
              const seen = checkRecall.current.get(key);
              const picks = (seen?.picks ?? 0) + 1;
              checkRecall.current.set(key, {
                picks,
                rightOnPick: seen?.rightOnPick ?? (mark === true ? picks : null),
                hinted: seen?.hinted ?? hinted,
              });
              if (mark === false) return;
              // This check is behind the child; the section once every one is.
              setRightOn(here);
              setChecksDone((prev) =>
                new Map(prev).set(here, Math.max(at + 1, prev.get(here) ?? 0)),
              );
              if (at + 1 >= checksHere.length)
                setPassedChecks((prev) => new Set(prev).add(here));
            });
            return reply;
          }}
          onContinue={() => {
            setRightOn(null);
            // "Next check": the next of the section's, in this same sheet.
            if (checkShown.at + 1 < checksHere.length) return;
            setCheckOpen(false);
            // Lydia's words (D185, 13 Oct): about the work, not the child.
            setFeedback("That's it. Here's what's next.");
            advancePastSegment();
          }}
          /*
           * NO WAY ON PAST IT BEFORE A RIGHT ANSWER (Olayinka, 23 Oct, under
           * Lydia's gate ruling the same day). The sheet's own Keep going
           * before the check was passed (Lydia, SCRUM-275, 22 Oct) took the
           * child on through `advancePastSegment`; it is gone. Tapping out
           * (`tapOutOfCheck`) returns them to this section, and Next asks the
           * check again.
           */
        />
      )}

      {leaveDialog}

      {/* The break offer (B.7), 17d S5's card along the foot of the lesson
          (Lydia, 25 Oct and 19 Nov, L2) - see `BreakOfferCard`. */}
      {showBreakOffer && (
        <BreakOfferCard
          key={`break-offer-${segment.id}`}
          kind={breakOffered}
          onShown={() => {
            trackEvent(SIGNAL_EVENT_TYPES.BREAK_SUGGESTED, {
              breakType: breakOffered,
              trigger: offerTrigger,
            });
          }}
          onAccept={acceptBreakOffer}
          onDismiss={dismissBreakOffer}
        />
      )}

      {/* Chevron nav — dims under the attention accommodation. */}
      {/* In line with the step above it: the calculation's column box, then
          the solver's own width (SCRUM-347: the Solver Frame's 680 and 880). */}
      {nextHeld && (
        <div className="mx-auto w-full max-w-full shrink-0 px-6 pt-2 sm:max-w-[684px] sm:px-8 md:max-w-[768px] md:px-11 xl:max-w-[976px] xl:px-12">
          <PressedLine
            reading={readingOn}
            className="mx-auto text-center sm:max-w-[560px] md:max-w-[680px] xl:max-w-[880px]"
          >
            {ONE_MORE_BIT}
          </PressedLine>
        </div>
      )}
      {/*
        THE SOCRATIC PANEL OPENS HERE, ABOVE BACK AND NEXT AND NEVER OVER THEM
        (Lydia, SCRUM-275, over the frames' sheet at the foot). A row of this
        column like the pad's dock below: empty, and no height, until the
        panel opens into it. It may shrink and the reading column above it
        has no height of its own to keep, so the panel takes its room from the
        reading - up to its own cap, then scrolling inside - and the arrow row
        stays on screen at every width.
      */}
      <div ref={setPanelDock} data-panel-dock className="flex min-h-0 flex-col" />
      <nav
        // A break in place has one way on, its own control (18b): the
        // arrows wait under it, as the segment does.
        aria-hidden={partsLeft || breakInPlace || undefined}
        inert={partsLeft || breakInPlace}
        className={cn(
          "flex shrink-0 items-center justify-center gap-8 px-3.5 pt-2 pb-6",
          // Over the docked pad the row is not at the screen's foot, so it
          // keeps the arrows and gives its padding to the column above: on
          // a short screen that is the question staying in view.
          "[&:has(+[data-pad-dock]:not(:empty))]:py-0",
          secondaryDim(attentionOn),
          // Held arrows are not drawn live: invisible, their room kept.
          partsLeft && !breakInPlace && "invisible",
          // Under a break in place the row is not there at all (on-screen
          // pass, 26 Nov: a navy Next the child could see and not press).
          // 18b draws none, and the player frame drops the row while the
          // break is in place (design handoff, 28 Nov): the card's own
          // control is the way on.
          breakInPlace && "hidden",
        )}
      >
        <ChevronButton
          dir="prev"
          // A re-chunked first section still has its parts to go back to.
          disabled={index === 0 && !(rechunk && rechunk.at > 0)}
          onClick={handlePrev}
        />
        <ChevronButton
          dir="next"
          disabled={false}
          onClick={
            calcBlocking ? () => setHeldNextOn(segment.id) : handleNext
          }
          /*
           * FRUSTRATION GUIDES THE FORWARD CHEVRON (design handoff, 28 Nov:
           * "bounded, three pulses and then rest, never perpetual motion";
           * Lydia, 1 Dec, L112 a: the handoff is newer than D124, which had
           * taken the glow away). The engine's hint is the frustration
           * response this client is told of (`offer_hint`, 37b's frustration
           * hint), so the glow goes with that hint on screen under the
           * section - not in the check's sheet, over a Next that is held, or
           * under parts still to come - and stops with it. Each hint that
           * comes into view starts it again; reduced motion has none.
           */
          className={cn(
            hintOnScreen &&
              !hintInSheet &&
              !calcBlocking &&
              !partsLeft &&
              "motion-safe:animate-nevo-glow-guide",
          )}
        />
      </nav>

      {/* D150: the calculation pad's tray, last and on the bottom edge, under
          17a's arrows - the column shrinks above it, so nothing hides under
          it. Empty, and no height, whenever no step is typing a number. */}
      <div ref={setPadDock} data-pad-dock className="shrink-0" />
    </div>
  );
}

/**
 * A break started on the sitting, returned once its start has landed: never
 * before it, and never for a start that failed - a return that overtook its
 * start would leave the sitting paused.
 */
function returnOnSitting(
  lessonId: string,
  asked: { sitting: string; started: Promise<boolean> } | null,
): void {
  if (!asked) return;
  void asked.started.then((ok) =>
    ok
      ? lessonsApi.controlBreak(lessonId, asked.sitting, "return").catch(() => {})
      : undefined,
  );
}

/**
 * The end a calculation's break owes: the sitting's return where the server
 * recorded its start, or our own `break_end` with how long it lasted.
 */
function endHeldCalcBreak(
  held: {
    asked: { sitting: string; started: Promise<boolean> } | null;
    since: number;
  },
  lessonId: string,
  trackEvent: TrackEvent,
): void {
  if (held.asked) {
    returnOnSitting(lessonId, held.asked);
    return;
  }
  trackEvent(SIGNAL_EVENT_TYPES.BREAK_END, {
    breakType: BREAK_TYPES.MICRO,
    trigger: "student_request",
    // Monotonic (rule 4): the break's length goes to the engine.
    durationMs: Math.max(0, Math.round(performance.now() - held.since)),
  });
}

/**
 * A hand-off's guided step as the panel draws it: its choices by their words,
 * each sent by its value (which the server marks by), and its answer type.
 *
 * A MULTIPLE-CHOICE STEP IS SHOWN AS A QUESTION TO THINK ABOUT, with nothing
 * to answer: the panel picks one choice, and one pick sent for a step whose
 * key is several would be marked wrong whatever the child knew. Keep going
 * stays the way on. No frame draws a several-pick answer here.
 */
function handoffPrompt(p: SocraticHandoffPrompt): PanelPrompt {
  if (p.answerType === "multiple_choice") return { prompt: p.prompt };
  const options = (p.options ?? []).filter((o) => o?.label?.trim());
  return {
    id: p.id,
    prompt: p.prompt,
    ...(options.length > 0
      ? {
          options: options.map((o) => o.label),
          optionValues: options.map((o) => o.value),
        }
      : {}),
    ...(p.answerType ? { answerType: p.answerType } : {}),
  };
}

/** A 409 `guided_step_out_of_order`'s step: the one the server is asking. */
function outOfTurnPrompt(cause: unknown): string | undefined {
  if (!(cause instanceof ApiError) || cause.status !== 409) return undefined;
  if (apiErrorCode(cause.detail) !== "guided_step_out_of_order") return undefined;
  const inner = (cause.detail as { detail?: { prompt?: { id?: unknown } } })
    ?.detail;
  const id = inner?.prompt?.id;
  return typeof id === "string" && id ? id : undefined;
}

/** Renders the segment through the active modality. */
function SegmentBody({
  segment,
  modality,
  padDock,
  supportLevel,
  calcSlower,
  onCalcSlower,
  calcMoreSupport,
  onCalcMoreSupport,
  calcSupport,
  engineHint,
  onEngineHintClosed,
  onSystemScroll,
  density,
  reading,
  attention,
  onReadProgress,
  readingResumeAt,
  onReadingPause,
  onReadingRest,
  rechunkPart,
  onChunkSeen,
  onReplay,
  onNarrationPlayed,
  onAudioBusy,
  onMediaFailed,
  onCalcSolved,
  onCalcCommitted,
  onCalcStep,
  onCalcGiven,
  onPiecePlaced,
  onCalcHint,
  onCalcHintShown,
  onCalcHintUsed,
  onCalcAct,
  onCalcFailed,
}: {
  segment: LessonSegment;
  modality: Modality;
  /** Where the solver docks its number pad - see `CalculationSolver`. */
  padDock: HTMLElement | null;
  /** The level the support dots show, which the solver draws to (B116). */
  supportLevel: ScaffoldLevel | null;
  /** The lesson's pace is the child's Slower - see `CalculationSolver`. */
  calcSlower: boolean;
  /** The child pressed Slower in the solver's row. */
  onCalcSlower: () => void;
  /** More support is on for the sitting - see `pickMoreSupport`. */
  calcMoreSupport: boolean;
  /** The child pressed More support in the solver's row. */
  onCalcMoreSupport: () => void;
  /** The server's support in one step after a miss - see `noteCalcSupport`. */
  calcSupport: { stepId: string; level: "standard" | "strong" } | null;
  /** The engine's `offer_hint` text, which the solver shows as its own. */
  engineHint?: string;
  onEngineHintClosed: () => void;
  /** The solver moved the column itself - see `systemScrolled`. */
  onSystemScroll: () => void;
  density: Density | null;
  reading: boolean;
  attention: boolean;
  onReadProgress: (pct: number) => void;
  /** The reading group to open on after a pause or its break (L7). */
  readingResumeAt?: number;
  /** A group marked `pauseAfter` was read: 17e's pause (L7). */
  onReadingPause: (resumeAt: number) => void;
  /** A part read under the attention accommodation: 37c's rest. */
  onReadingRest?: (resumeAt: number) => void;
  /** The re-chunked part on screen (17d S4), where the engine asked. */
  rechunkPart?: number;
  onChunkSeen: OnChunkSeen;
  onReplay: () => void;
  onNarrationPlayed: () => void;
  onAudioBusy: (phase: BusyPhase) => void;
  /** A picture or recording would not load (B12). */
  onMediaFailed: (channel: "image" | "audio", reason: MediaFailReason) => void;
  onCalcSolved: (solved: { responseTimeMs?: number }) => void;
  /** A step committed, before its mark (`calculation_step_response`). */
  onCalcCommitted: (stepId: string) => void;
  /** A committed step's mark, once known (test 9) - see `CalculationSolver`. */
  onCalcStep: (stepId: string, mark: Verdict) => void;
  /**
   * What the child gave on a committed step, for the server to mark; gives
   * back that mark (test 9), the package's `packageMark` where none comes.
   */
  onCalcGiven: (given: StepGiven, packageMark: Verdict) => VerdictReply;
  onPiecePlaced: (stepId: string) => void;
  /** The child opened a calculation step's hint themselves. */
  onCalcHint: () => void;
  /** A hint the child did not ask for came on screen in the solver (B131). */
  onCalcHintShown: (from: "step" | "engine") => void;
  /** A step was submitted with that hint on screen (B130). */
  onCalcHintUsed: (from: "step" | "engine") => void;
  /** The child did something in a calculation step - see `CalculationSolver`. */
  onCalcAct: () => void;
  /** The solver threw while it drew - see `CalculationBoundary`. */
  onCalcFailed: (error: unknown) => void;
}) {
  const text = segment.text ? (
    <TextSegment
      content={segment.text}
      density={density}
      reading={reading}
      attention={attention}
      onReadProgress={onReadProgress}
      onChunkSeen={onChunkSeen}
      readingResumeAt={readingResumeAt}
      onReadingPause={onReadingPause}
      onReadingRest={onReadingRest}
      rechunkPart={rechunkPart}
    />
  ) : null;
  if (modality === MODALITY.TEXT && text) return text;
  if (modality === MODALITY.VISUAL && segment.visual)
    return (
      <VisualSegment
        content={segment.visual}
        reading={reading}
        onMediaFailed={(reason) => onMediaFailed("image", reason)}
      />
    );
  if (modality === MODALITY.AUDIO && segment.audio)
    return (
      <AudioSegment
        content={segment.audio}
        reading={reading}
        onReplay={onReplay}
        onPlayed={onNarrationPlayed}
        onBusy={onAudioBusy}
        onMediaFailed={(reason) => onMediaFailed("audio", reason)}
      />
    );
  if (modality === MODALITY.INTERACTIVE) {
    // A calculation segment routes the Interactive modality to the solver (§8),
    // fenced, so a solver that throws leaves the segment's text, never a
    // blank section or the lesson's error screen (Teslim, 19 Oct).
    if (segment.calculationVariant && segment.calculation)
      return (
        <CalculationBoundary
          key={segment.id}
          fallback={text}
          onFailed={onCalcFailed}
        >
          <CalculationSolver
            calculation={segment.calculation}
            padDock={padDock}
            level={supportLevel}
            slower={calcSlower}
            onSlower={onCalcSlower}
            moreSupport={calcMoreSupport}
            onMoreSupport={onCalcMoreSupport}
            engineSupport={calcSupport}
            engineHint={engineHint}
            onEngineHintClosed={onEngineHintClosed}
            onSystemScroll={onSystemScroll}
            // D30: the same accommodation the text segment and the checks take.
            reading={reading}
            onSolved={onCalcSolved}
            onStepCommitted={onCalcCommitted}
            onStepAnswered={onCalcStep}
            onStepGiven={onCalcGiven}
            onPiecePlaced={onPiecePlaced}
            onHintOpened={onCalcHint}
            onHintShown={onCalcHintShown}
            onHintUsed={onCalcHintUsed}
            onAct={onCalcAct}
            // A step's narration is the segment's narration: the same four
            // signals the audio card sends, from the same handlers.
            onReplay={onReplay}
            onNarrationPlayed={onNarrationPlayed}
            onAudioBusy={onAudioBusy}
            onNarrationFailed={(reason) => onMediaFailed("audio", reason)}
          />
        </CalculationBoundary>
      );
    if (segment.interactive)
      return <InteractiveSegment content={segment.interactive} />;
  }
  /*
   * A FORMAT THIS SECTION HAS NO CONTENT FOR SHOWS ITS TEXT, OR NOTHING. It
   * drew "This modality is coming next", which was never true - nothing is
   * coming - and put an internal word in front of a child (Lydia, 4 Nov: a
   * state that is not true is worse than any missing feature; rule 5, render
   * the nothing-state rather than fill the gap).
   */
  return text;
}

function ChevronButton({
  dir,
  disabled,
  onClick,
  className,
}: {
  dir: "prev" | "next";
  disabled: boolean;
  onClick: () => void;
  className?: string;
}) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={dir === "prev" ? "Previous" : "Next"}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-12 items-center justify-center rounded-full transition-colors",
        disabled
          ? "cursor-not-allowed text-nevo-near-black/20"
          : "cursor-pointer text-nevo-navy hover:bg-nevo-navy/6 active:bg-nevo-cream-elevated",
        className,
      )}
    >
      <Icon className="size-6" strokeWidth={2} />
    </button>
  );
}
