"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { isOpenToStudent, unavailableReason } from "@/lib/lessons/availability";
import { isFinishedRow } from "@/lib/lessons/finishedRow";
import { onHeldProgressLanded } from "@/lib/lessons/pendingProgress";
import { lessonHref } from "@/lib/lessons/lessonHref";
import { segmentPlace, type SegmentPlace } from "@/lib/lessons/segmentPlace";
import { BookOpen, ChevronRight, Clock, Play, Shapes } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SampleRegion } from "@/components/shared/SampleRegion";
import { useHydrated } from "@/hooks/useHydrated";
import type { DashboardProgressRow, LearningWork } from "@/lib/api/students";
import {
  isOpenableLesson,
  isPreparingLesson,
  lessonStatusOf,
  type MeLesson,
} from "@/lib/api/me/library";
import { useLearnerRoute, type LearnerRoute } from "@/components/student/learnerRoute";
import { useMeAccountIfAny } from "@/components/me/app/MeAccount";
import { MeLessonPreview, timeLine } from "@/components/me/library/MeLessonPreview";
import { useMeLibraryLessons } from "@/components/me/library/useMeLibraryLessons";
import {
  ME_UPLOAD_WORDS,
  said,
  uploadIsRuled,
} from "@/components/me/library/uploadWords";
import { useDisplayName } from "@/components/student/Shell/useDisplayName";
import { TAB_FILL } from "@/components/student/Shell/TabPage";
import { cn } from "@/lib/utils";
import { useHasSession } from "@/hooks/useHasSession";
import { useStudentAssignments } from "@/hooks/useStudentAssignments";
import { useStudentDashboard } from "@/hooks/useStudentDashboard";
import { TodaysWarmUpCard } from "@/components/student/Profiling/WarmUpCard";
import { ReviewCard, ReviewsReadyCard } from "./ReviewCard";
import { sharedSubject, useDueConcepts } from "@/hooks/useDueConcepts";
import { LessonPreviewSheet } from "@/components/student/Lessons/LessonPreviewSheet";
import type { LessonSummary } from "@/components/student/Lessons/lessonCatalog";

/**
 * The unfinished lesson on Home's in-progress card, "Here when you're ready"
 * (Nevo Home Frame, `homeState` inprogress; Lydia, 19 Nov, L1).
 */
interface PickUp {
  /**
   * React key - the assignment it came from, the lesson for one started from
   * the library, or the fixture's own id.
   */
  key: string;
  title: string;
  /** Omitted when the lesson carries none - never a guessed subject. */
  subject?: string;
  /**
   * HOW FAR IN, AS A RING AND NEVER IN WORDS (design D19 and D21, backend B51).
   *
   * The ring is back because the true fraction is on the wire: B51 said
   * `segmentPosition` is a zero-based cursor and `segmentCount` is every
   * segment, and put both on the progress row. Until then the two were
   * unexplained and a ring drawn from them was an amount we composed. Absent
   * when the row does not say, and then the card wears the plain mark.
   *
   * STILL NO PHRASE. This once cut the fraction at one third and two thirds
   * ("Just getting started", "About halfway in", "Almost there") - a threshold
   * we chose, which rule 3 forbids. The backend sends no phrase, so the card
   * shows none (D19).
   */
  place?: SegmentPlace;
  href: string;
}

/** One of Today's lessons. A tap opens the preview, as on the Lessons tab. */
interface TodayLesson {
  key: string;
  icon: LucideIcon;
  lesson: LessonSummary;
  /** On /me, the learner's own lesson, which /me's preview opens. */
  me?: MeLesson;
  /**
   * On /me, a lesson still being prepared: Lydia's word for its card (M10),
   * drawn where the time goes. Its card does not open, since there is nothing
   * to open yet, and it is not counted as ready.
   */
  preparing?: string;
}

// ── Signed-out fixtures ─────────────────────────────────────────────────────
// The designed screen's own content (Nevo Home Frame, SCRUM-146), and ONLY for
// a visitor with no session. A signed-in child's lessons come from
// `useStudentDashboard` below.
const MOCK_LESSON_ID = "photosynthesis";
const MOCK_HREF = `/student/lessons/${MOCK_LESSON_ID}`;

const fixtureToday = (
  id: string,
  title: string,
  timeEstimate: string,
  icon: LucideIcon,
): TodayLesson => ({
  key: id,
  icon,
  lesson: {
    id,
    lessonId: MOCK_LESSON_ID,
    title,
    timeEstimate,
    status: "not_started",
  },
});

const TODAY: TodayLesson[] = [
  fixtureToday("telling-the-time", "Telling the Time", "About 10 min", Clock),
  fixtureToday("the-lighthouse", "The Lighthouse", "About 15 min", BookOpen),
  fixtureToday("shapes-around-us", "Shapes Around Us", "About 8 min", Shapes),
];

// The frame's card, its ring from a position like a real row's, and no
// phrase: the walkthrough is what a real child's card looks like, and it must
// not model the pattern D19 retired.
const IN_PROGRESS: PickUp = {
  key: "adding-fractions",
  title: "Adding Fractions",
  subject: "Mathematics",
  place: segmentPlace({ segmentPosition: 5, segmentCount: 9 }) ?? undefined,
  href: MOCK_HREF,
};

/*
 * The frame's in-progress card, its heading and its line (Lydia, 19 Nov, L1:
 * "already built" in Nevo Home Frame, and settled). It replaced the three-card
 * "Pick up where you left off" list, which is retired - one lesson, the one
 * the child was just doing.
 */
const IN_PROGRESS_HEADING = "Here when you’re ready";
const IN_PROGRESS_LINE = "It’s right where you left it. There’s no rush.";

/**
 * Nevo Home Frame's scroll padding - 8, 20 and 24 round a phone's, 44 on a
 * tablet, 52 on a desktop - around a column of at most 720 (860 on a
 * desktop) centred in what is left. The padding was inside the 720, so on a
 * tablet the greeting sat at (114, 24) where the frame puts it at (108, 44).
 * Between a phone and a tablet (640-767, no frame) the old 32/24 stands.
 */
const HOME_PAGE = "px-5 pt-2 pb-6 sm:px-8 sm:py-6 md:p-11 xl:p-[52px]";
// Design's 820 column, centred (Lydia, 16 Nov) - the system value every
// tab now shares, in place of the frame's own 720 and 860.
const HOME_COLUMN = "mx-auto w-full max-w-[820px]";

/**
 * The greeting, the same over every state of the page, and the first thing
 * on it. Nevo Home Frame dropped the dated eyebrow over it ("TUESDAY · 3
 * JULY") on 13 Oct, so the greeting is first, 8px under the top padding.
 */
function Greeting({ name }: { name: string }) {
  return (
    <h1 className="mt-2 text-[28px] font-semibold leading-[1.12] tracking-[-0.02em] text-nevo-near-black sm:text-[34px]">
      Welcome back{name ? `, ${name}` : ""}
    </h1>
  );
}

/**
 * THE GREETING, BY WHOEVER CAN NAME THE LEARNER ON THIS ROUTE.
 *
 * The school's name is `useDisplayName`'s, which asks `users/me`. That route
 * answers a /me account 403 `school_account_required` (`account_scope.py`,
 * e074d67), so on /me it is never asked: the name is the account the /me gate
 * let in (`GET /auth/me`), which it has already read. Its first name only, as
 * the school's greeting uses.
 */
function HomeGreeting({ route }: { route: LearnerRoute }) {
  return route === "me" ? <MeGreeting /> : <SchoolGreeting />;
}

function SchoolGreeting() {
  const { name } = useDisplayName();
  return <Greeting name={name} />;
}

function MeGreeting() {
  const account = useMeAccountIfAny();
  return <Greeting name={account?.firstName?.trim() ?? ""} />;
}

/**
 * Nothing set yet, in each route's words (Nevo Home Frame, `homeState`
 * never): the school's frame and the Individual Learner one differ in this
 * line alone.
 */
const FIRST_LESSON_LINE: Record<LearnerRoute, string> = {
  school: "When your teacher sets your first lesson, you'll find it right here.",
  me: "Upload something to study and your first lesson appears here.",
};

/**
 * THE LEARNER'S OWN LESSONS, ON /ME ONLY: `GET /lessons`, newest first,
 * through the read the Lessons tab shares (`useMeLibraryLessons`), which reads
 * again while any lesson is being prepared, so a "Being prepared" card turns
 * into the lesson without Home reopening. Never asked on the school's route,
 * where Today's lessons are what was set. Null until it answers; a first read
 * that fails says nothing either way.
 */
function useMeLessons(enabled: boolean): {
  lessons: MeLesson[] | null;
  failed: boolean;
} {
  const read = useMeLibraryLessons(enabled);
  return {
    lessons: read.kind === "read" ? read.lessons : null,
    failed: read.kind === "unread",
  };
}

/**
 * TODAY'S LESSONS ON /ME: the learner's own lessons that are ready to open,
 * or still being prepared, and certainly not started (frame 19's outstanding
 * state, which on the school's route is work set and not started).
 *
 * Ready is the library's rule (`isOpenableLesson`), so Home and the Lessons
 * tab never disagree about a lesson. ONE STILL BEING PREPARED is listed as the
 * tab lists it (Lydia, 8 Dec, M10): its card says her "Being prepared" where
 * the time goes and does not open, and it is not counted ready. While that
 * card has no word it stays off (`preparingLine`). One that could not be
 * prepared stays off until ME-D11 draws it.
 *
 * NOT STARTED IS ONLY WHAT IS KNOWN. Since ME-K18 (0cc6e3a) each lesson on
 * /me's `GET /lessons` carries the learner's own progress, the same field the
 * Lessons tab marks its cards with (`lessonStatusOf`). A lesson it says is not
 * started is listed however long ago it was made; one under way or finished
 * is not. A lesson with a row on the dashboard is never new, even if its
 * progress says otherwise: where the two disagree it is left off.
 *
 * Where a lesson carries no progress, or a status this file does not know,
 * the dashboard's most recent rows are all there is. A lesson made after the
 * oldest of those rows, with none, cannot have been started: a row of its
 * would be newer than that one, and listed. A lesson made before it might
 * have a row the dashboard leaves out, so it is left off rather than offered
 * as new. Missing is better than untrue (Lydia, 4 Nov). A lesson still being
 * prepared is held to the same rules.
 */
function meToday(
  lessons: readonly MeLesson[],
  recentProgress: readonly DashboardProgressRow[],
  latest: ReadonlyMap<string, DashboardProgressRow>,
): TodayLesson[] {
  const oldest = recentProgress.reduce<number | null>((earliest, row) => {
    const at = Date.parse(row.updatedAt);
    return earliest === null || at < earliest ? at : earliest;
  }, null);
  const certainlyNew = (lesson: MeLesson): boolean => {
    const own = lessonStatusOf(lesson);
    if (own !== null) return own === "not_started";
    return oldest === null || Date.parse(lesson.createdAt) > oldest;
  };
  return lessons
    .filter(
      (lesson) =>
        (isOpenableLesson(lesson) || preparingLine(lesson) !== null) &&
        !latest.has(lesson.id),
    )
    .filter(certainlyNew)
    .map((lesson) => {
      const subject = lesson.subject?.trim();
      const description = lesson.description?.trim();
      const preparing = preparingLine(lesson);
      return {
        key: lesson.id,
        icon: BookOpen,
        lesson: {
          id: lesson.id,
          lessonId: lesson.id,
          title: lesson.title,
          timeEstimate: timeLine(lesson),
          status: "not_started" as const,
          ...(subject ? { subject } : {}),
          ...(description ? { description } : {}),
        },
        me: lesson,
        ...(preparing !== null ? { preparing } : {}),
      };
    });
}

/**
 * Lydia's word for the card of a lesson still being prepared (M10, "Being
 * prepared"), as the Lessons tab draws it. Null for any other lesson, and
 * while the card has no word, so the lesson stays off rather than drawing a
 * card with nothing where the time goes.
 */
function preparingLine(lesson: MeLesson): string | null {
  const card = ME_UPLOAD_WORDS.card;
  return isPreparingLesson(lesson) && said(card) ? card : null;
}

/**
 * ZERO AND ABSENT BOTH MEAN "NO ESTIMATE" - the same rule `useStudentLessons`
 * applies to the Lessons tab's cards, so one lesson reads the same on both.
 * Today's cards used to say "Due 3 Oct" here instead; the frame draws the time
 * and SCRUM-146 keeps dates off Home altogether.
 */
function timeEstimate(lesson: {
  estimatedMinutes?: number;
  segmentCount: number;
}): string {
  const minutes = lesson.estimatedMinutes;
  if (minutes && minutes > 0) return `About ${minutes} min`;
  const count = lesson.segmentCount;
  return `${count} ${count === 1 ? "part" : "parts"}`;
}

/**
 * Home Dashboard (screen 19, SCRUM-146). A lesson part-way first, on the
 * frame's one in-progress card - the most recently worked on, with its
 * subject, never a date - then Today's lessons. When nothing is part-way the
 * card is absent entirely. Reduced-motion aware; a settled empty state when
 * nothing has been set yet.
 */
export function HomeDashboard({
  lead,
}: {
  /**
   * What the page puts above the lessons, where the school's warm-up sits: on
   * /me, the admin lane's consent card and the teacher lane's upload entry
   * (plan D), so neither lane edits Home to place its own. Drawn in every
   * state, the unread one included.
   */
  lead?: ReactNode;
} = {}) {
  const route = useLearnerRoute();
  const onMe = route === "me";
  const signedIn = useHasSession();
  const hydrated = useHydrated();
  const { data: live, failed, loading, refresh } = useStudentDashboard();
  /*
   * READ AGAIN WHEN HELD PROGRESS LANDS. The shell sends what this device
   * held at the same moment this screen first reads, so a completion landing
   * a beat later left its finished lesson on the in-progress card until Home
   * was next opened (24 Oct production run). See
   * `onHeldProgressLanded`.
   */
  useEffect(() => onHeldProgressLanded(refresh), [refresh]);
  // Every assignment, finished ones included - the dashboard leaves those
  // out. Read once here, for `everSet` alone. See `useStudentAssignments`.
  const { data: everyAssignment } = useStudentAssignments();
  const mine = useMeLessons(onMe && signedIn);
  const [preview, setPreview] = useState<LessonSummary | null>(null);
  const [mePreview, setMePreview] = useState<MeLesson | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  let today: TodayLesson[] = TODAY;
  let inProgress: PickUp | null = IN_PROGRESS;
  /** Something has been set for this child, even if it is all done now. */
  let everSet = true;

  if (signedIn) {
    if (live) {
      // Newest row per lesson wins; the feed is not guaranteed to be ordered.
      const latest = new Map<string, DashboardProgressRow>();
      for (const row of live.recentProgress) {
        const held = latest.get(row.lessonId);
        if (!held || Date.parse(row.updatedAt) > Date.parse(held.updatedAt)) {
          latest.set(row.lessonId, row);
        }
      }

      /*
       * FILTERED ONCE, HERE, BECAUSE THIS SCREEN BUILDS TWO LISTS FROM IT.
       *
       * Cancelled, not open yet, and finished all leave here. A cancelled
       * lesson a child had already started used to be promoted onto the
       * biggest card on the screen, because only one of the two lists was
       * filtered. And `completed` - real in the enum since 25 Sep - was
       * treated as open, so a finished lesson stayed in Today's list and was
       * counted in its "N ready".
       */
      // None on /me, whose dashboard leaves the key out (e074d67): a /me
      // lesson is the learner's own, and comes in by the library's door below.
      const setWorkList = live.assignments ?? [];
      const open = setWorkList.filter((a) => isOpenToStudent(a));

      // `exited` counts as part-way. A child who deliberately left a lesson is
      // still partway through it - the status records HOW they left, not
      // whether they are done. `useStudentLessons` folds the two the same way.
      /*
       * AND A ROW CARRYING `completedAt` IS NOT PART-WAY, whatever its status
       * (Teslim, 21 Oct). Reopening a finished lesson used to set its row back
       * to `in_progress`, so it came back here as unfinished work. It leaves
       * this list and nothing more: where finished work goes, and what is
       * said about it, is SCRUM-146's, not this screen's to invent.
       */
      const partWay = (lessonId: string) => {
        const row = latest.get(lessonId);
        if (isFinishedRow(row)) return false;
        return row?.status === "in_progress" || row?.status === "exited";
      };

      const assigned = open
        .filter((a) => partWay(a.lesson.id))
        .map((a) => {
          const row = latest.get(a.lesson.id)!;
          const subject = a.lesson.subject?.trim();
          const place = segmentPlace(row);
          return {
            at: row.updatedAt,
            item: {
              key: a.id,
              title: a.lesson.title,
              ...(subject ? { subject } : {}),
              ...(place ? { place } : {}),
              // Straight back in, with the assignment riding the link - a
              // lesson the child is already in needs no preview.
              href: lessonHref(a.lesson.id, a.id),
            },
          };
        });

      /*
       * AND THE ONES THEY STARTED FROM THE LIBRARY (backend B52, 5 Oct).
       *
       * The progress row carries the lesson's own title and subject now, so a
       * lesson no teacher set can sit here beside the set ones. A lesson ANY
       * assignment names is not one of these, whatever that assignment's
       * state: a cancelled or not-yet-open one was filtered out above on
       * purpose, and must not come back in through this door. A row with no
       * title is left off - a card with no name is not a lesson a child can
       * recognise, and we will not write one for it. No assignment, so the
       * link carries none (`lessonHref`).
       */
      const setWork = new Set(setWorkList.map((a) => a.lesson.id));
      const library = [...latest.values()]
        .filter((row) => !setWork.has(row.lessonId) && partWay(row.lessonId))
        .flatMap((row) => {
          const title = row.title?.trim();
          if (!title) return [];
          const subject = row.subject?.trim();
          const place = segmentPlace(row);
          return [
            {
              at: row.updatedAt,
              item: {
                key: `library-${row.lessonId}`,
                title,
                ...(subject ? { subject } : {}),
                ...(place ? { place } : {}),
                href: lessonHref(row.lessonId, null, route),
              },
            },
          ];
        });

      /*
       * THE MOST RECENTLY WORKED ON, whichever door it came in by (Lydia,
       * 19 Nov, L1): "A child's mental model is the thing they were just
       * doing, not the oldest and not the nearest to finishing." By the
       * server's own `updatedAt` on the row; nothing here ranks them.
       */
      inProgress =
        [...assigned, ...library].sort(
          (a, b) => Date.parse(b.at) - Date.parse(a.at),
        )[0]?.item ?? null;

      /*
       * TODAY'S LESSONS CARRIES ONLY WORK NOT YET STARTED (SCRUM-146).
       *
       * Any progress row at all takes a lesson out: part-way ones moved to the
       * list below, and a completed row is finished even when the assignment's
       * own status has not caught up.
       */
      today = open
        .filter((a) => !latest.has(a.lesson.id))
        .map((a) => {
          const subject = a.lesson.subject?.trim();
          const description = a.lesson.description?.trim();
          return {
            key: a.id,
            icon: BookOpen,
            lesson: {
              id: a.id,
              lessonId: a.lesson.id,
              assignmentId: a.id,
              title: a.lesson.title,
              timeEstimate: timeEstimate(a.lesson),
              status: "not_started" as const,
              ...(subject ? { subject } : {}),
              ...(description ? { description } : {}),
            },
          };
        });

      // Finished work is still work that was set: a child who has done
      // everything is caught up, not waiting on a first lesson.
      /*
       * AND THE DASHBOARD LEAVES FINISHED WORK OUT. A child whose only lesson
       * was finished had no assignment on it at all, and Home told them
       * "Your teacher is setting up your first lesson" (22 Oct production
       * run). So any assignment open to them in the full list counts, finished
       * ones included, and so does a progress row that says a lesson was
       * finished. Where finished work goes on Home, and what is said about
       * it, stays with SCRUM-146: Home simply stops saying a first lesson is
       * coming, and draws no lesson area.
       */
      everSet =
        today.length > 0 ||
        inProgress !== null ||
        setWorkList.some(
          (a) =>
            unavailableReason(a) === null &&
            (a.status === "completed" ||
              isFinishedRow(latest.get(a.lesson.id))),
        ) ||
        (everyAssignment ?? []).some((a) => unavailableReason(a) === null) ||
        [...latest.values()].some((row) => isFinishedRow(row));

      if (onMe) {
        // Nothing is set on /me: what is new is the learner's own. See `meToday`.
        today = meToday(mine.lessons ?? [], live.recentProgress, latest);
        /*
         * NEVER, ON /ME: the server says the learner has no lessons, and no
         * progress shows for any. A read that failed or has not answered
         * says nothing either way, so the line waits. One still being
         * prepared is a lesson, so the line does not tell them to upload.
         */
        everSet = !(
          mine.lessons !== null &&
          mine.lessons.length === 0 &&
          latest.size === 0
        );
      }
    } else {
      today = [];
      inProgress = null;
      everSet = false;
    }
  }
  const nothingSet = signedIn && Boolean(live) && !everSet;
  /*
   * READY IS WHAT CAN BE OPENED. A /me lesson still being prepared is on the
   * list but not in its count. With none ready there is no count at all: the
   * nothing-state (rule 5), not a "0 ready" over cards that say why.
   */
  const ready = today.filter((item) => item.preparing === undefined).length;

  /*
   * A DUE REVIEW, FIRST, AND NEVER IN THE WAY (SCRUM-75; Lydia, 28 Oct): "Home,
   * with next-work, due item first. Interrupting a child as they open the app
   * takes the choice away and teaches them that opening Nevo means being made
   * to do something. The spaced return works whether they take it now or next
   * session." The 5 Aug ticket put a review entry screen in front of the app
   * on opening; nothing here sends a child anywhere.
   *
   * WHAT IS DUE IS THE ENGINE'S `nextWork`, and its order is the engine's: a
   * concept the scheduler holds due, in a lesson set for this child, comes
   * before any new work (`progression.next_work`). So Home reads that one
   * item and nothing else - the scheduler's own rows carry no name to show.
   * Only `kind: "review"` draws here: new work has no frame or words on Home
   * yet, and is asked. A review with no name is left off - a chip with no
   * concept is not one a child can recognise.
   */
  /*
   * NONE ON /ME. The review's routes - the due concepts and the review
   * session - answer a /me account 403 `school_account_required`
   * (`account_scope.py`, e074d67), so no card offers one there until they
   * open (plan, wave 3).
   */
  const dueReview: LearningWork | null =
    !onMe &&
    signedIn &&
    live?.nextWork?.kind === "review" &&
    live.nextWork.conceptName?.trim()
      ? live.nextWork
      : null;
  /*
   * ONE REVIEW OR SEVERAL (S51). Asked only where the engine puts a review
   * first (`dueReview`), so the ordering stays the engine's. Several due is
   * the frame's "several" card: to the subject's page where they share one,
   * and to the Progress tab where they span subjects (Lydia, 8 Dec, L137 b).
   * One, or a read that failed, is the one `nextWork` names. Held until the
   * list answers, so the card lands once rather than turning from one into
   * the other under the child.
   */
  const dueList = useDueConcepts(signedIn && Boolean(dueReview));
  const severalDue = (dueList.concepts?.length ?? 0) >= 2;
  const dueTogetherIn = sharedSubject(dueList.concepts);
  const dueListAnswered = dueList.concepts !== null || dueList.failed;

  /*
   * NO CAUGHT-UP LINE UNTIL THE BACKEND SAYS SO - signed in or not.
   *
   * "All caught up" is a status, and the front end does not state a status
   * the backend did not send (Lydia, 21 Oct, SCRUM-146). The line used to be
   * decided here from the lists on screen: first whenever nothing was
   * part-way, which put it under a ready lesson on the 20 Oct production
   * run, then whenever nothing new was waiting (#837). Both were this app's
   * own verdict. SCRUM-146 settles the rule for when finished work leaves the
   * list and the sentences together; until it sends a status, Home draws no
   * note at all. The walkthrough follows a real child's Home, so it draws
   * none either. D98 already ruled out the other notes (6 Oct).
   */

  // /me's own preview for the learner's own lesson, the school's otherwise.
  const openPreview = (item: TodayLesson) => {
    if (item.me) setMePreview(item.me);
    else setPreview(item.lesson);
    setPreviewOpen(true);
  };

  // NOT HYDRATED IS NOT SIGNED OUT. `useHasSession()` is false on the server,
  // so without this the SSR pass and the first client render take the fixture
  // branch below - and a signed-in child gets a frame of another child's
  // dashboard before hydration swaps it out. Home and Lessons were the two
  // surfaces still missing this gate; Progress, Subject Detail, Connect and
  // Downloads all had it. Found by marking the fixture branch with
  // `SampleRegion` and then seeing `student:home` in the server markup for a
  // request that carried a student's cookie.
  /*
   * ON /ME THE LESSONS READ IS WAITED FOR TOO. It decides as much of the
   * screen as the dashboard does - whether there is nothing yet, and what is
   * new - so it is not drawn and then redrawn under the learner.
   */
  const meReading = onMe && signedIn && mine.lessons === null && !mine.failed;
  if (!hydrated || (signedIn && (loading || (meReading && !failed)))) {
    return (
      <div className={HOME_PAGE}>
        <div className={HOME_COLUMN}>
          <div className="mt-2 h-9 w-64 animate-pulse rounded bg-nevo-cream-elevated" />
          <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[150px] animate-pulse rounded-[12px] bg-nevo-cream-elevated"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (signedIn && failed) {
    return (
      <div className={HOME_PAGE}>
        <div className={HOME_COLUMN}>
          <HomeGreeting route={route} />
          {/* The warm-up does not wait on the lessons read (D18). Its routes
              answer a /me account 403, so /me has none. */}
          {!onMe && <TodaysWarmUpCard />}
          {lead}
          <div className="mt-8 rounded-[16px] bg-nevo-cream-elevated p-[22px] shadow-elevation-1">
            <p className="text-[17px] font-semibold text-nevo-near-black">
              We couldn&apos;t load your lessons just now
            </p>
            <p className="mt-1.5 text-[15px] leading-[1.5] text-nevo-near-black/68">
              Nothing is lost. Give it a moment and try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 flex h-[48px] cursor-pointer items-center rounded-[12px] bg-nevo-navy px-7 text-[15px] font-medium text-nevo-cream"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ONE BODY, TWO MEANINGS. Everything above fills `today` and `inProgress` from
  // the live read when there is a session, and from the fixtures when there is
  // not, so this markup is the child's own dashboard OR the designed
  // walkthrough depending only on who is looking. The mark has to go on the
  // second, and this used to wrap both: a signed-in child whose read SUCCEEDED
  // fell through to here and had their real data stamped `student:home`. That
  // is the sample mark lying in the more dangerous direction - the end-to-end
  // assertion it exists for ("no sample marks once signed in") would have
  // failed on a perfectly healthy Home, and the obvious way to make that test
  // pass is to delete the mark.
  // Nothing set yet: the page grows to the screen, and 29's figure centres
  // in what the greeting and the warm-up leave.
  const body = (
    <div className={cn(HOME_PAGE, nothingSet && TAB_FILL)}>
      <div className={cn(HOME_COLUMN, nothingSet && TAB_FILL)}>
      {/* Greeting */}
      <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-500">
        <HomeGreeting route={route} />
      </div>

      {/* The daily warm-up opens the session (SCRUM-104) - a quick
          calibration presented as a game, never an assessment. Above the
          lessons rather than among them: it shows whether or not any are
          queued (D18, 1 Oct). Its routes answer a /me account 403, so /me
          has none. */}
      {!onMe && <TodaysWarmUpCard />}

      {lead}

      {nothingSet ? (
        <FirstLessonNote route={route} />
      ) : (
        <>
          {/*
            THE DUE REVIEW, FIRST (SCRUM-75) - see `dueReview`. 19b's card
            (Lydia, 31 Oct Q1 and 2 Nov Q7), in place of frame 22's chip: a
            thing a child starts, not a label. See `ReviewCard`.
          */}
          {dueReview &&
            dueListAnswered &&
            (severalDue ? (
              <ReviewsReadyCard subject={dueTogetherIn} />
            ) : (
              <ReviewCard review={dueReview} />
            ))}

          {/*
            THE FRAME'S IN-PROGRESS CARD, before Today's lessons as Nevo Home
            Frame draws it (`homeState` inprogress; Lydia, 19 Nov, L1). One
            lesson, the most recently worked on - see `inProgress`. Absent,
            heading and all, when nothing is part-way.
          */}
          {inProgress && (
            <section
              aria-labelledby="home-in-progress"
              className="mt-[26px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 motion-safe:[animation-delay:120ms] motion-safe:fill-mode-both"
            >
              <h2
                id="home-in-progress"
                className="text-[17px] font-semibold tracking-[-0.01em] text-nevo-near-black"
              >
                {IN_PROGRESS_HEADING}
              </h2>
              <InProgressCard item={inProgress} />
            </section>
          )}

          {/*
            NOTHING NEW TODAY, AND THE ONLY LESSON IS PART-WAY (design D99,
            6 Oct). "Today" means open from today - `isOpenToStudent` reads
            `availableFrom`, never `dueAt` - and the heading and grid give way
            rather than draw with nothing in them (D20). The slot used to hold
            an empty state ("Your lessons will show up here soon"), which told
            a child with a lesson underway they had nothing. Design: "the
            part-way lesson appears in continue-where-you-left-off" - the
            in-progress card above. The caught-up state D99 put below it waits
            on SCRUM-146 (see above).

            Absent rather than an empty heading when nothing new is set - the
            frame never draws Today's lessons with nothing under it.
          */}
          {today.length > 0 && (
            <section aria-labelledby="home-today">
              <div className="mt-7 flex items-baseline justify-between motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 motion-safe:[animation-delay:140ms] motion-safe:fill-mode-both">
                <h2
                  id="home-today"
                  className="text-[17px] font-semibold tracking-[-0.01em] text-nevo-near-black"
                >
                  Today&apos;s lessons
                </h2>
                {ready > 0 && (
                  <span className="text-[13px] text-nevo-near-black/68">
                    {ready} ready
                  </span>
                )}
              </div>

              {/* 2-up grid on mobile, 3-up from tablet. Never a horizontal
                  rail - a nested scroller inside the vertical page is off the
                  gesture set (SCRUM-94 G5), and scroll-snap overrides the
                  student's own deceleration curve. */}
              <div className="mt-3.5 grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4">
                {today.map((item, i) => (
                  <TodayCard
                    key={item.key}
                    item={item}
                    index={i}
                    onOpen={() => openPreview(item)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {onMe ? (
        <MeLessonPreview
          lesson={mePreview}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
        />
      ) : (
        <LessonPreviewSheet
          lesson={preview}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
        />
      )}
      </div>
    </div>
  );

  // Signed in and the read succeeded: this is the child's own week. No mark.
  if (signedIn) return body;

  // Signed out: a fictional child's lessons and a sentence about their week, so
  // the region is marked - an end-to-end run that reaches it while signed in
  // must fail rather than read the fixtures as the answer it was asserting.
  return <SampleRegion kind="student:home">{body}</SampleRegion>;
}

/**
 * The frame's in-progress card - straight back in, no preview in the way: the
 * ring (or the plain mark), the lesson and its subject, the frame's line, and
 * the chevron, 18 by 20 inside, 14 under the heading.
 */
function InProgressCard({ item }: { item: PickUp }) {
  return (
    <Link
      href={item.href}
      className="mt-3.5 flex cursor-pointer items-start gap-4 rounded-[12px] bg-nevo-cream-elevated px-5 py-[18px] shadow-elevation-1 transition-transform active:scale-[0.98]"
    >
      {item.place ? <PickUpRing place={item.place} /> : <PickUpMark />}
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold tracking-[-0.005em] text-nevo-near-black">
          {item.title}
        </span>
        {item.subject && (
          <span className="mt-1 block text-[13px] text-nevo-near-black/68">
            {item.subject}
          </span>
        )}
        <span className="mt-2 block text-[14px] leading-[1.5] text-nevo-near-black/72">
          {IN_PROGRESS_LINE}
        </span>
      </span>
      <ChevronRight
        className="size-[22px] shrink-0 self-center text-nevo-navy"
        strokeWidth={2.2}
        aria-hidden
      />
    </Link>
  );
}

/** The frame's ring: r 24 on a 54 box, so this is its full length. */
const RING_LENGTH = 2 * Math.PI * 24;

/**
 * The frame's ring, run to the child's own fraction (backend B51), with the
 * play glyph in the middle: a 54 ring in the card's 60 box, centred.
 *
 * Read aloud as the position in words, never as a number (rule 9). The arc is
 * left off entirely at the very start rather than drawn as zero, because a
 * round cap on a zero-length dash still paints a dot - an amount nobody sent.
 */
function PickUpRing({ place }: { place: SegmentPlace }) {
  return (
    <span
      role="img"
      aria-label={place.words}
      className="relative flex size-[60px] shrink-0 items-center justify-center text-nevo-navy"
      data-pickup-ring
    >
      <svg
        viewBox="0 0 54 54"
        className="absolute inset-[3px] size-[54px] -rotate-90"
        aria-hidden
      >
        <circle
          cx="27"
          cy="27"
          r="24"
          fill="none"
          stroke="rgba(59,63,110,0.14)"
          strokeWidth="4"
        />
        {place.fraction > 0 && (
          <circle
            cx="27"
            cy="27"
            r="24"
            fill="none"
            stroke="var(--color-nevo-violet)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - place.fraction)}
          />
        )}
      </svg>
      <Play
        className="relative size-[19px]"
        fill="currentColor"
        strokeWidth={0}
        aria-hidden
      />
    </span>
  );
}

/**
 * The plain mark, for a lesson whose row does not say how far in (design D21).
 *
 * Not a ring with nothing on it: any ring reads as an amount - a full circle
 * as finished, a bare track as not begun. So the mark is the frame's play
 * glyph on a plain tinted disc. It says what tapping does and nothing about
 * how far.
 */
function PickUpMark() {
  return (
    <span
      className="flex size-[60px] shrink-0 items-center justify-center rounded-full bg-nevo-violet/18 text-nevo-navy"
      aria-hidden
      data-pickup-mark
    >
      <Play className="size-[19px]" fill="currentColor" strokeWidth={0} />
    </span>
  );
}

/**
 * 29 Empty States, "Home (No lessons)": its own figure and one line, nothing
 * more. Redrawn on 13 Oct under the greeting and the warm-up card, as Home
 * stacks it: the figure 190 / 300 / 250 tall (it was 290 / 350 / 365, drawn
 * alone), the line 22 under it on a phone and 28 from a tablet, and the block
 * 20 / 24 under the card with nothing below it.
 *
 * NOT the frame's `min-height` on the block (260 / 320 / 300). The figure
 * still gives way on a screen too short for it (`EmptyArt`), and a floor
 * under the block would stop it and push the line past the bottom again.
 */
/**
 * Nothing set yet (Nevo Home Frame, 52e3ae3, 23 Oct, state `never`): a quiet
 * violet note, its dot and one line, and no figure.
 *
 * IT SAYS ONLY WHAT IS TRUE. 29 Empty States (13 Oct) drew a figure over "Your
 * teacher is setting up your first lesson", which nobody had said: nothing
 * set is all the server tells us, not that anyone is setting anything up.
 * Lydia, 4 Nov: "the product asserting a state that is not true ... is worse
 * than any missing feature". The newer Home frame's line says when the lesson
 * will be here, and nothing about the teacher (audit, 2 Nov, backlog 33).
 */
function FirstLessonNote({ route }: { route: LearnerRoute }) {
  const line = firstLessonLine(route);
  if (line === null) return null;
  return (
    <div className="mt-8 flex items-center gap-3.5 rounded-[12px] bg-nevo-violet/14 px-5 py-[18px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-500">
      <span
        aria-hidden
        className="size-2.5 shrink-0 rounded-full bg-nevo-violet"
      />
      <p className="text-[15px] leading-[1.45] text-nevo-near-black">
        {line}
      </p>
    </div>
  );
}

/**
 * The never-state's line, or null where it cannot be kept yet.
 *
 * ON /ME IT WAITS FOR UPLOAD (the Hub, 7 Dec). The line tells the learner to
 * upload, and until the upload's words are ruled there is nowhere to do it:
 * the entry is not drawn and `/me/upload` is a 404 (`uploadIsRuled`; ME-D1,
 * ME-C5). Until then the note is not drawn, and Home is its greeting with
 * nothing in the line's place (rule 5). The line comes on with the entry, on
 * the same switch, in the change that words the upload.
 */
function firstLessonLine(route: LearnerRoute): string | null {
  if (route === "me" && !uploadIsRuled(ME_UPLOAD_WORDS)) return null;
  return FIRST_LESSON_LINE[route];
}

/**
 * The card's box. A column, not a button's centred box: in a row stretched to
 * a taller neighbour, the tint band slid down off the top of a shorter card.
 * It fills both ways: each card's delay is inline (180, then 60 more per
 * card), and with no fill mode a card showed at full strength until its
 * delay ended, then jumped to its first frame (the Hub, 9 Dec).
 */
const TODAY_CARD =
  "flex flex-col overflow-hidden rounded-[12px] bg-nevo-cream-elevated text-left shadow-elevation-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 motion-safe:fill-mode-both";

/**
 * One of Today's lessons — icon header, title, time estimate. Opens the lesson
 * preview, as the flow reference and IA draw it: a lesson not yet started gets
 * the calm look before committing, the same as from the Lessons tab.
 *
 * A /ME LESSON STILL BEING PREPARED is the same card with Lydia's word where
 * the time goes, and not pressable: there is nothing to open yet. The Lessons
 * tab draws it the same way (M10).
 */
function TodayCard({
  item,
  index,
  onOpen,
}: {
  item: TodayLesson;
  index: number;
  onOpen: () => void;
}) {
  const Icon = item.icon;
  // Alternating violet tints, matching the frame's rhythm.
  const tints = [
    "bg-nevo-violet/18",
    "bg-nevo-violet/12",
    "bg-nevo-violet/[0.22]",
  ];
  const style = { animationDelay: `${180 + index * 60}ms` };
  const inside = (
    <>
      <div
        className={`flex h-[88px] items-center justify-center text-nevo-navy ${tints[index % tints.length]}`}
      >
        <Icon className="size-10" strokeWidth={2} />
      </div>
      <div className="p-3.5">
        <p className="text-[15px] font-semibold leading-[1.3] text-nevo-near-black">
          {item.lesson.title}
        </p>
        <p className="mt-1.5 text-[13px] text-nevo-near-black/68">
          {item.preparing ?? item.lesson.timeEstimate}
        </p>
      </div>
    </>
  );
  if (item.preparing !== undefined) {
    return (
      <div data-lesson-preparing="" className={TODAY_CARD} style={style}>
        {inside}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        TODAY_CARD,
        "cursor-pointer transition-transform active:scale-[0.98]",
      )}
      style={style}
    >
      {inside}
    </button>
  );
}
