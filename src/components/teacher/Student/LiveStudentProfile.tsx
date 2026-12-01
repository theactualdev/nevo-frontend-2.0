"use client";

import Link from "next/link";
import { PublishAskNevoRecord } from "@/components/teacher/Shell/PublishAskNevoRecord";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSystemMessages } from "@/components/shared/SystemMessages";
import { useStudentFlags } from "@/hooks/useStudentFlags";
import { useEscalated } from "@/hooks/useEscalated";
import { SummaryChip } from "@/components/teacher/shared/SummaryChip";
import { profileChip } from "@/components/teacher/shared/summaryState";
import { seenLine } from "@/components/teacher/shared/seenLine";
import { useStudentSessions } from "@/hooks/useStudentSessions";
import { useTeacherClasses } from "@/hooks/useTeacherClasses";
import { useRosterObservations } from "@/hooks/useRosterObservations";
import { useStudentDirectory } from "@/hooks/useStudentDirectory";
import { StudentAvatar } from "@/components/shared/StudentAvatar";
import {
  OBSERVATION_COPY,
  DECLARED_OBSERVATION_WINDOW_DAYS,
  observationCountWithin,
} from "@/lib/constants/observations";
import { LiveSessionPanel } from "./LiveSessionPanel";
import { LiveRecommendSheet } from "./LiveRecommendSheet";
import { LiveShareSheet } from "./LiveShareSheet";
import type { StudentProfileState } from "@/hooks/useStudentProfile";
import { cn } from "@/lib/utils";
import { MasteryDualTrack } from "./MasteryDualTrack";
import { PhoneRosterBar } from "@/components/teacher/Shell/PhoneBackBar";

/**
 * C08 Student Profile for a real student.
 *
 * WHAT IS SHOWN. Who they are, whether anything is flagged, how they are
 * doing per concept - the dual-track bars the frame already draws, from
 * `mastery/student` - and whatever Nevo recommends, which the backend writes
 * in plain language already.
 *
 * WHAT IS RULED OUT (Olayinka, 30 Aug 2026), not merely deferred: the
 * learner profile's `workingMemoryCapacity` and `attentionSpan` are never
 * rendered here or on any teacher surface - a number against a child's
 * working memory is the clinical framing C08 forbids and the D22 compliance
 * claim cannot survive.
 *
 * Backend enforced this at the source on 31 Aug: the teacher-scoped profile
 * read no longer returns either field, and they are gone from the type. The
 * ruling stands regardless - if they ever reappear in a payload, they still
 * do not get rendered.
 *
 * The C16c adaptation insights are live, from `/api/adaptations/student/{id}`,
 * with suppressed entries excluded - the section is what actually happened.
 *
 * Recent sessions come from `students/{id}/sessions`, and each row opens
 * C08d's session panel for that session (see "REAL SESSIONS" below).
 *
 * Accommodations are what Nevo is OFFERING, on stated evidence - which is a
 * different thing from the engine parameters above, and reads in the same
 * register the recommendations already do.
 *
 * THE NOTICING BANNER IS LIVE (17 Sep). This comment used to say it was
 * absent "for want of an endpoint", and that was never true: the flags route
 * has taken `studentId` all along and `description` is required on every flag
 * it returns. It renders Nevo's own sentences, dated, claiming no window - see
 * `useStudentFlags`.
 *
 * "WHAT NEVO HAS NOTICED" IS LIVE TOO (6 Oct). This comment used to fold it
 * into the confidence rating design deleted on 17 Sep, and they were never one
 * thing: the rating went, the observations stayed in C08. They arrive on the
 * class roster and not on the profile read, so they are read from the class
 * the row came from - see `useRosterObservations` - and the section is
 * absent when there is no class to ask.
 *
 * STILL ABSENT: the "what Nevo has seen" evidence list, which has an endpoint
 * that does not fit it - see `students.ts`.
 *
 * The early state is real: `status: not_observed_yet` is precisely the
 * student the frame's calm early profile was drawn for.
 */

const SECTION_H =
  "text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/55 uppercase xl:text-sm";


/** The support Nevo turned on, named the way the console talks about it. */
const ACCOMMODATION_LABEL: Record<string, string> = {
  reading: "Reading support",
  attention: "Attention support",
  numerical: "Number support",
};

/** `LessonCompletionStatus`, in the frame's plain register. */
const SESSION_NOTE: Record<string, string> = {
  completed: "Finished this lesson",
  in_progress: "Working through it",
  exited: "Left partway through",
};

export function LiveStudentProfile({
  state,
  studentId,
  classHref,
  classId,
  recommendOpen = false,
}: {
  state: StudentProfileState;
  /**
   * The route already has it, and the sessions hook needs it BEFORE `profile`
   * is destructured - hooks cannot run after the `if (!profile) return null`
   * that guards everything below.
   */
  studentId: string;
  classHref?: string;
  /** The class the roster row came from; observations are read from it. */
  classId?: string;
  recommendOpen?: boolean;
}) {
  const router = useRouter();
  const [recommending, setRecommending] = useState(recommendOpen);
  /*
   * C08d, finally reachable (17 Sep). This was the fourth of the four actions
   * the frame draws and the only one that could not be built: the panel has
   * been complete for weeks and nothing handed a teacher a session id. Backend
   * shipped the sessions list and this is the id it hands over.
   */
  const [openSession, setOpenSession] = useState<string | null>(null);
  const {
    sessions: realSessions,
    failed: sessionsFailed,
    loading: sessionsLoading,
  } = useStudentSessions(studentId);
  /* The noticing banner's source. Like the sessions list, it needs the id
     before `profile` is destructured. */
  const {
    noticed,
    loading: flagsLoading,
    failed: flagsFailed,
  } = useStudentFlags(studentId);
  // C08's one chip, in design's precedence (12 Oct). Read from the open
  // flags only: a read that failed or is in flight is no chip, not "nothing
  // to see" - the noticing section below says which.
  // Flagged: someone raised this child for learning support and it is still
  // open - the server's own filter (backlog item 7).
  const escalated = useEscalated({ studentId });
  const chip = profileChip(noticed, escalated.students.has(studentId));
  /* The child's avatar (SCRUM-317), from their row on this teacher's own
     class rosters: the single-student read carries none. */
  const { students: directory, loading: directoryLoading } = useStudentDirectory();
  const look = directory.find((s) => s.studentId === studentId)?.look ?? null;
  /* C08's "What Nevo has noticed", from the class this profile was opened
     from. Also before the guard below. */
  const observations = useRosterObservations(classId, studentId);
  /* C08 and C14 A5 both draw the way back as "{class} · Roster". */
  const { liveClasses } = useTeacherClasses();
  /*
   * C08's meta line, "{class} · {subjects}" (audit tc-055): the subjects this
   * teacher takes the class for - one assignment per class and subject - in
   * the frame's "Mathematics & English". It drew the age band and "Learning
   * profile building" / "No profile yet", which no frame draws.
   */
  const subjects = classId
    ? [...new Set(liveClasses.filter((c) => c.classId === classId).map((c) => c.subject?.trim()).filter(Boolean))]
    : [];
  const subjectLine =
    subjects.length <= 1 ? (subjects[0] ?? "") : `${subjects.slice(0, -1).join(", ")} & ${subjects[subjects.length - 1]}`;
  const className = classId
    ? liveClasses.find((c) => c.classId === classId)?.className
    : undefined;
  const [sharing, setSharing] = useState(false);
  /**
   * C14 B5's two halves, both driven only by a stored escalation.
   *
   * `shared` is session-local on purpose. The obvious alternative - reading
   * `GET /api/v1/escalations` on mount to show "already shared" - is a worse
   * answer than none: that read is documented as the SENCo/admin view, a
   * teacher's access to it is untested, and a 403 would render as "not shared
   * yet" for a child who has been escalated twice already. So this reports
   * what THIS teacher just did, which it knows for certain, and claims
   * nothing about history.
   */
  const [shared, setShared] = useState(false);
  /* C14 B5's toast is the shared bar now: frame 43 made them one thing. */
  const say = useSystemMessages();
  const {
    profile,
    concepts,
    recommendations,
    adaptations,
    // `state.sessions` is deliberately NOT read here any more. It is
    // `progress.lessons` - one row per LESSON, with no session id and no way
    // to tell a second visit from a first - and this screen now reads the real
    // session list instead. The field stays on the state for the fixture
    // profile next door, which has no live read to replace it with.
    accommodations,
    observed,
    reads,
  } = state;
  if (!profile) return null;

  /** Absent means a fixture state, every read in. */
  const read = (key: keyof NonNullable<typeof reads>) => reads?.[key] ?? "ready";

  const { student, openFlagCount } = profile;
  const name = [student.firstName, student.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  /*
   * "STILL GETTING TO KNOW THEM" IS A CLAIM, and it needs both reads it rests
   * on to have answered. It was drawn over in-flight and failed reads alike,
   * for a child with weeks of history: absence of an answer read as absence
   * of a profile.
   *
   * AND THE FLAGS (4 Nov sweep). With the flags read failed or in flight,
   * "Still getting a picture" sat beside "2 things are worth your attention"
   * for the same child - the contradiction the note above the card rules
   * out. A child with an open flag is not early either, however few
   * sessions they have.
   */
  const early =
    read("learnerProfile") === "ready" &&
    read("mastery") === "ready" &&
    !flagsLoading &&
    !flagsFailed &&
    openFlagCount === 0 &&
    !observed &&
    concepts.length === 0;
  /**
   * C14 A5 rather than C08's early card: no session and no pattern at all.
   * Only once the sessions read has answered - a list still loading is not
   * a child who has never started.
   */
  const tooEarly =
    early &&
    !sessionsLoading &&
    !sessionsFailed &&
    realSessions.length === 0 &&
    observations.length === 0;
  const first = student.firstName?.trim() || name.split(" ")[0] || "them";
  /*
   * C20'S BOUNDARY (S55, backend b9142de; audit tc-163): a holder of Learning
   * Support looking at a child they do not teach. C20 draws a panel in place
   * of the teaching views - "lesson views, concept mastery and recent
   * sessions stay with" the child's own teachers - and no Recommend a lesson
   * or Flag for support. The Learning Support section below stays. Only on
   * the server's word (`viewerTeaches: false`): absent, nothing is assumed.
   * The server still answers the teaching reads; whether it should narrow
   * them is Lydia's (Hub, 1 Dec), so this hides them rather than refusing.
   */
  const boundary = Boolean(state.learningSupport) && state.profile?.viewerTeaches === false;
  const boundaryClasses = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(
    (state.profile?.classNames ?? []).map((c) => c.trim()).filter(Boolean),
  );
  /** The sessions section's own failure line, for any section that failed. */
  const failedLine = `We couldn${"’"}t load these just now. Nothing has changed for ${student.firstName ?? "them"}, so you can try again in a moment.`;
  /**
   * What Nevo changed in this child's lessons: C16c's list, and C20's. C16c
   * names the lesson above Nevo's sentence (audit tc-135); C20's Adaptation
   * history draws the date and the sentence alone, so only C16c asks for it.
   */
  const adaptationRows = (withLesson: boolean) =>
    adaptations.length > 0 ? (
      <div className="mt-3.5 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1">
        {adaptations.map((entry, i) => (
          <div
            key={entry.id}
            className={cn(
              "flex items-start gap-3.5 px-[18px] py-[15px] xl:gap-4 xl:px-[22px] xl:py-4",
              i < adaptations.length - 1 && "border-b border-nevo-near-black/7",
            )}
          >
            <span className="w-[112px] shrink-0 pt-px text-[13px] text-nevo-near-black/55">
              {new Date(entry.timestamp).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
              })}
            </span>
            <div className="min-w-0 flex-1">
              {/* The lesson it happened in, as the server titles it. A row
                  without one says no lesson rather than guess one. */}
              {withLesson && entry.lessonTitle?.trim() && (
                <p className="text-[14.5px] leading-[1.45] font-semibold text-nevo-near-black">
                  {entry.lessonTitle.trim()}
                </p>
              )}
              {/* Nevo's own sentence for what it changed, as C20 rows
                  carry it - never assembled here. */}
              <p
                className={cn(
                  "text-[14.5px] leading-[1.55] text-pretty text-nevo-near-black/82",
                  withLesson && entry.lessonTitle?.trim() && "mt-1",
                )}
              >
                {entry.adaptation}
              </p>
            </div>
          </div>
        ))}
      </div>
    ) : read("adaptations") === "failed" ? (
      <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">
        {failedLine}
      </p>
    ) : read("adaptations") === "ready" ? (
      <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/60">
        {`Nevo hasn’t changed anything in ${first}’s lessons yet.`}
      </p>
    ) : (
      <div aria-busy="true" className="mt-3.5 h-[104px] animate-pulse rounded-[12px] bg-nevo-cream-elevated" />
    );
  const adaptationList = adaptationRows(false);

  return (
    /* C19 B2 on a phone: the back bar in place of the menu, 18px edges, and
       only what B2 draws - who this is, what Nevo noticed, and Recommend. */
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] max-md:px-[18px] max-md:pt-0 max-md:pb-[22px] xl:px-[52px] xl:py-11">
      <div className="mx-auto xl:max-w-[900px]">
        {/* Ask Nevo names this child, from this page's own read (item 32). */}
        <PublishAskNevoRecord kind="student" id={student.id} name={name} firstName={student.firstName ?? null} />
        <PhoneRosterBar classId={classId} />
        <Link
          href={classHref ?? "/teacher/classes"}
          className="inline-flex cursor-pointer items-center gap-[7px] text-[13.5px] text-nevo-near-black/60 transition-transform active:scale-[0.99] max-md:hidden xl:text-sm"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-[17px]">
            <path d="M15 6l-6 6 6 6" />
          </svg>
          {className ? `${className} · Roster` : "My Classes"}
        </Link>

        {/*
          C08's HEADER: who this is, then what a teacher can do about it -
          beside the name on desktop, in a row of their own under it on tablet
          ("actions wrap"). The actions used to sit at the very foot of the
          page, under every section, at both widths: a teacher who came to
          recommend a lesson scrolled past the whole profile to find the
          button. The fixture profile always had them here.
        */}
        <div className="mt-3.5 flex flex-col items-start gap-4 xl:mt-4 xl:flex-row xl:flex-wrap xl:justify-between xl:gap-6">
          <div className="flex items-center gap-3.5 xl:gap-4">
            {/* The avatar the child chose, never their initials (SCRUM-317),
                with their name beside it: a pulse while the rosters are read,
                and nothing for a child who is not on this teacher's rosters
                rather than a look they did not choose. */}
            {look ? (
              <StudentAvatar look={look} className="size-[50px] xl:size-14" glyphClassName="size-[46%]" />
            ) : directoryLoading ? (
              <span aria-hidden className="size-[50px] shrink-0 animate-pulse rounded-full bg-nevo-cream-elevated xl:size-14" />
            ) : null}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-[9px] gap-y-1 xl:gap-x-2.5">
                <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[27px]">
                  {name || "This student"}
                </h1>
                {chip && <SummaryChip state={chip} />}
              </div>
              {/* "{class} · {subjects}", where the class is known: a profile
                  opened from outside a class has no line rather than another. */}
              {className && (
                <span className="mt-[3px] block text-sm text-nevo-near-black/60 xl:mt-[5px] xl:text-[14.5px]">
                  {[className, subjectLine].filter(Boolean).join(" · ")}
                </span>
              )}
              {/* C14 B5's quiet note. The frame writes it with a dash; design
                  ruled on 15 Sep that Nevo copy carries no dashes anywhere, so
                  it reads straight. It appears only after a stored escalation. */}
              {shared && (
                <span className="mt-1 block text-xs text-nevo-near-black/60">
                  Shared with Learning Support today
                </span>
              )}
            </div>
          </div>

          {/* C08's order: the primary action first. `flex-wrap` since 15 Sep -
              a third action turned a bare row into one that ran off a tablet.
              Not at C20's boundary: they belong to the child's own teachers. */}
          {!boundary && (
          <div className="flex flex-wrap items-center gap-2.5 max-md:hidden">
            <button
              type="button"
              onClick={() => setRecommending(true)}
              className="inline-flex h-[42px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-[18px] text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-93 xl:h-11 xl:px-5 xl:text-[14.5px]"
            >
              Recommend a lesson
            </button>
            {/* `POST /api/v1/escalations` landed 15 Sep; before it this action
                existed only on the fixture profile. C08's label - the sheet it
                opens is "Share with Learning Support"; the button is not. */}
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="inline-flex h-[42px] cursor-pointer items-center rounded-[10px] border-[1.5px] border-nevo-navy/35 px-4 text-sm font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6 xl:h-11 xl:px-[18px] xl:text-[14.5px]"
            >
              Flag for support
            </button>
            {/* NO "Send them a message" (audit tc-055): C08 draws two actions,
                and it is the wording Lydia replaced on the flag card (11 Nov).
                A message is still a tap away in Connect. */}
          </div>
          )}
        </div>

        {/* C20's boundary panel, in place of the teaching views. The frame's
            line with the child's name where it says "her" (Lydia, 14 Oct:
            "Naming the child rather than saying 'she' is right"). */}
        {boundary && (
          <div className="mt-[26px] flex items-start gap-[13px] rounded-[12px] bg-nevo-violet/14 px-[18px] py-4">
            <span aria-hidden className="mt-px shrink-0 text-nevo-navy">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
            </span>
            <p className="m-0 text-[14.5px] leading-[1.55] text-nevo-near-black/78">
              {`You\u2019re seeing ${first} for learning support. ${first}\u2019s lesson views, concept mastery and recent sessions stay with ${first}\u2019s own teachers${boundaryClasses ? ` in ${boundaryClasses}` : ""}.`}
            </p>
          </div>
        )}

        {!boundary && (
        <>

        {/* C08's noticing banner, in the frame's own treatment: the violet
            left rule, Nevo's sentences, and nothing of ours added to them.
            One line per open flag - the frame draws a single line because the
            fixture has a single flag, and dropping the rest would hide the
            thing this banner exists to show. */}
        {noticed.length > 0 && (
          <div className="mt-6 rounded-[12px] border-l-[3px] border-nevo-violet bg-nevo-violet/16 px-[18px] py-4 xl:mt-7 xl:px-5 xl:py-[18px]">
            <span className="block text-sm font-semibold text-nevo-near-black xl:text-[15px]">
              What Nevo noticed
            </span>
            <div className="mt-2 flex flex-col gap-2.5">
              {noticed.map((n) => (
                <p
                  key={n.id}
                  className="flex gap-3 text-sm leading-[1.5] text-nevo-near-black/82 xl:text-[15px] xl:leading-[1.55]"
                >
                  {/* Where the frame writes "This week:". The flag carries a
                      date and the route declares no window, so this says when
                      rather than implying a period nobody promised. */}
                  <span className="w-[46px] shrink-0 text-nevo-near-black/55">
                    {new Date(n.generatedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  <span className="min-w-0">
                    {n.note}
                    {/* No chip, no badge, no colour - the frame's own words
                        for this line. */}
                    {n.seen && (
                      <span className="mt-1 block text-[13px] text-nevo-near-black/60 xl:text-[13.5px]">
                        {seenLine(n.seen)}
                      </span>
                    )}
                  </span>
                </p>
              ))}
            </div>
          </div>
        )}

        {/* The count, for when the prose is NOT in hand - a failed flags read,
            or a count that does not agree with the list. It is the weaker of
            the two screens: it states a number and sends the teacher somewhere
            else to find out what it is about. So it appears only where the
            banner cannot, and it was the whole of this screen until today. */}
        {noticed.length === 0 && openFlagCount > 0 && (
          <div className="mt-6 flex max-w-[660px] items-start gap-3.5 rounded-[12px] bg-nevo-violet/14 px-[18px] py-4">
            <span className="mt-px shrink-0 text-nevo-navy">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8h.01M11 12h1v4h1" />
              </svg>
            </span>
            <p className="text-[14.5px] leading-[1.55] text-nevo-near-black/78">
              {`${openFlagCount} ${openFlagCount === 1 ? "thing is" : "things are"} worth your attention for ${name.split(" ")[0] || "this student"}.`}{" "}
              <Link href="/teacher/dashboard" className="font-semibold text-nevo-navy">
                See what Nevo noticed
              </Link>
            </p>
          </div>
        )}

        {/* Mutually exclusive with the banner, as the frame has it: "Nevo is
            still getting to know them" underneath a sentence about what Nevo
            noticed contradicts it. A flag means something was observed, so the
            banner wins and the calm note stands down. */}
        {/*
          TWO EARLY STATES, AS THE FRAMES DRAW THEM, where there used to be
          one card of our own words that matched neither.
          - C08's early card: Nevo has started to see something - a session,
            or a pattern on the roster - but not enough to read much into.
          - C14 A5, "too early, no data yet": nothing at all. It is a line
            under "What Nevo has noticed", further down.
        */}
        {early && noticed.length === 0 && !tooEarly && !sessionsLoading && (
          <div className="mt-5 flex items-start gap-3 rounded-[12px] bg-nevo-violet/16 px-[18px] py-4 xl:mt-[26px] xl:gap-[13px] xl:px-5 xl:py-[18px]">
            <span className="mt-px shrink-0 text-nevo-navy">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-5">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 16v-4" />
                <path d="M12 8h.01" />
              </svg>
            </span>
            <p className="text-sm leading-[1.55] text-nevo-near-black/78 xl:text-[15px]">
              {`Still getting a picture of ${first}${"’"}s work. A few more sessions and this will fill in - for now, here${"’"}s the early picture.`}
            </p>
          </div>
        )}

        {/*
          C08's "What Nevo has noticed": the engine's own patterns, in the
          copy file's sentences - the same source as the roster's chips, so
          the two screens cannot say different things about one child. A
          count shows only as its own chip, and only where that file allows.
        */}
        {/* C14 A5's own line, under C08's heading, when there is nothing. */}
        {early && noticed.length === 0 && tooEarly && (
          <>
            <h3 className={cn(SECTION_H, "mt-8 xl:mt-9")}>What Nevo has noticed</h3>
            <p className="mt-3.5 text-[13px] leading-[1.6] text-nevo-near-black/68 xl:mt-4 xl:max-w-[560px]">
              {`Nevo has not seen enough of ${first}${"’"}s work yet to say anything useful.`}
            </p>
          </>
        )}

        {observations.length > 0 && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px]", early ? "xl:mt-8" : "xl:mt-9")}>What Nevo has noticed</h3>
            {/* C08: two columns on the full profile at desktop, one on a new
                student's - the early artboard stacks its single card. */}
            <div
              className={cn(
                "mt-3.5 flex flex-col gap-3 xl:mt-4 xl:gap-3.5",
                !early && "xl:grid xl:grid-cols-2",
              )}
            >
              {observations.map((o) => {
                // Only with a declared window - none yet (S22): the server
                // counts 30 days and the contract doesn't say.
                const chip = observationCountWithin(
                  o.pattern,
                  o.count,
                  DECLARED_OBSERVATION_WINDOW_DAYS,
                );
                return (
                  <div
                    key={o.pattern}
                    className="flex items-start justify-between gap-3.5 rounded-[12px] bg-nevo-cream-elevated px-5 py-[18px] shadow-[0_2px_8px_rgba(0,0,0,0.06)] xl:gap-4 xl:p-[22px]"
                  >
                    <p className="text-[15.5px] leading-[1.45] font-medium text-pretty text-nevo-near-black xl:text-[16.5px]">
                      {OBSERVATION_COPY[o.pattern].body(
                        student.firstName?.trim() || "They",
                      )}
                    </p>
                    {chip && (
                      <span className="shrink-0 rounded-full bg-nevo-violet/24 px-[11px] py-1 text-[12.5px] font-semibold whitespace-nowrap text-nevo-navy">
                        {chip}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* B2's one action, at the foot where a thumb is. The header's row
            of three is the tablet's and the desktop's. */}
        <button
          type="button"
          onClick={() => setRecommending(true)}
          className="mt-[18px] flex h-[54px] w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter] hover:brightness-93 md:hidden"
        >
          Recommend a lesson
        </button>

        </>
        )}

        {/* B2 draws none of what follows: mastery, what Nevo is offering,
            sessions, adaptations and the help-seeking line are for a bigger
            screen. */}
        <div className="max-md:hidden">
        {/* The teaching views, which C20's boundary keeps with the child's
            own teachers. Learning Support, below, stays. */}
        {!boundary && (
        <>
        {concepts.length === 0 && read("mastery") === "failed" && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>Concept mastery</h3>
            <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">
              {failedLine}
            </p>
          </>
        )}

        {concepts.length > 0 && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>Concept mastery</h3>
            <p className="mt-2 text-[13.5px] leading-[1.5] text-nevo-near-black/60 xl:mt-[9px] xl:max-w-[660px] xl:text-sm xl:leading-[1.55]">
              How well each idea has landed, and how much the reading itself is
              shaping that.
            </p>
            <div className="mt-3.5 flex flex-col gap-5 rounded-[12px] bg-nevo-cream-elevated px-[22px] py-5 shadow-elevation-1 xl:mt-4 xl:gap-[22px] xl:px-[26px] xl:py-6">
              {concepts.map((c) => (
                <MasteryDualTrack
                  key={c.conceptId}
                  concept={c.name}
                  understanding={c.understanding}
                  reading={c.reading}
                />
              ))}
            </div>
          </>
        )}

        {accommodations && accommodations.activeAccommodations.length > 0 && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>What Nevo is offering</h3>
            <p className="mt-2 max-w-[62ch] text-[13px] leading-[1.5] text-nevo-near-black/60">
              Support Nevo has turned on, and what it saw that led there.
            </p>
            <div className="mt-3.5 divide-y divide-nevo-near-black/7 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1">
              {accommodations.signals.map((sig) => (
                <div key={sig.accommodation} className="px-[22px] py-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[15px] font-semibold text-nevo-near-black">
                      {ACCOMMODATION_LABEL[sig.accommodation] ??
                        sig.accommodation}
                    </span>
                    <span className="rounded-full bg-nevo-navy/9 px-[9px] py-0.5 text-[11px] font-semibold whitespace-nowrap text-nevo-near-black/55">
                      {`across ${sig.lessonCount} ${sig.lessonCount === 1 ? "lesson" : "lessons"}`}
                    </span>
                  </div>
                  {sig.evidence.length > 0 && (
                    <p className="mt-1.5 max-w-[62ch] text-[13.5px] leading-[1.5] text-nevo-near-black/70">
                      {sig.evidence.join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {read("accommodations") === "failed" && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>What Nevo is offering</h3>
            <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">
              {failedLine}
            </p>
          </>
        )}

        {recommendations.length === 0 && read("recommendations") === "failed" && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>What might help</h3>
            <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">
              {failedLine}
            </p>
          </>
        )}

        {recommendations.length > 0 && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>What might help</h3>
            <div className="mt-3.5 divide-y divide-nevo-near-black/7 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1">
              {recommendations.map((r) => (
                <p
                  key={r.id}
                  className="px-[22px] py-4 text-[14.5px] leading-[1.55] text-nevo-near-black/82"
                >
                  {r.recommendationText}
                </p>
              ))}
            </div>
          </>
        )}

        {/*
          REAL SESSIONS, NOT LESSON PROGRESS.
          
          This list used to be built from `progress.lessons` - one row per
          LESSON, keyed by lessonId, with no session behind it. It could not
          open C08d because it had no session id, and it could not tell a
          second visit from a first, which is the thing backend was explicit
          about: "a child's second visit to the same lesson means something
          their first doesn't."
          
          `GET /api/v1/students/{id}/sessions` carries the id and enough to
          render the row without opening it.
        */}
        {realSessions.length > 0 && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>Recent sessions</h3>
            <div className="mt-3.5 divide-y divide-nevo-near-black/7 overflow-hidden rounded-[12px] bg-nevo-cream-elevated shadow-elevation-1 xl:mt-4">
              {realSessions.map((sn) => (
                <button
                  key={sn.sessionId}
                  type="button"
                  onClick={() => setOpenSession(sn.sessionId)}
                  className="flex w-full cursor-pointer gap-[18px] px-[22px] py-[18px] text-left transition-[filter] hover:brightness-[0.985]"
                >
                  <span className="w-[62px] shrink-0 pt-0.5 text-[13px] text-nevo-near-black/55 xl:w-[70px] xl:text-[13.5px]">
                    {new Date(sn.occurredAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-nevo-near-black xl:text-[15.5px]">
                      {sn.lessonTitle}
                    </span>
                    {/*
                      OUR WORDS FOR A STATUS, OR NONE. An unknown status was
                      printed as its token with the underscores swapped for
                      spaces - the backend's vocabulary in front of a teacher.
                      Only from the second visit on: "visit 1" says nothing a
                      teacher did not already assume.
                    */}
                    {(SESSION_NOTE[sn.completionStatus] || sn.sitting > 1) && (
                      <span className="mt-[5px] block text-[14px] leading-[1.5] text-nevo-near-black/72 xl:text-[14.5px]">
                        {[
                          SESSION_NOTE[sn.completionStatus],
                          sn.sitting > 1 &&
                            (SESSION_NOTE[sn.completionStatus]
                              ? `visit ${sn.sitting}`
                              : `Visit ${sn.sitting}`),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  {/* C08's chevron: the row opens the session (C08d). */}
                  <span className="shrink-0 self-center text-nevo-near-black/40">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-[18px]">
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* A failed read is not "no sessions". Saying nothing here would tell a
            teacher this child has never worked, which is a claim about a named
            child made from our own network trouble. */}
        {/* C14 A5, verbatim with this child's own name. An empty list
            rendered nothing at all, so a child who had never started a lesson
            looked the same as a page that had not finished loading. Only once
            the read has answered, and answered with none. */}
        {realSessions.length === 0 && !sessionsLoading && !sessionsFailed && (
          <>
            <h3 className={cn(SECTION_H, "mt-8 xl:mt-9")}>Recent sessions</h3>
            <p className="mt-3.5 text-[13px] leading-[1.6] text-nevo-near-black/50 xl:mt-4 xl:max-w-[560px]">
              {student.firstName
                ? `No sessions yet - ${student.firstName} hasn${"’"}t started a lesson.`
                : "No sessions yet."}
            </p>
          </>
        )}

        {realSessions.length === 0 && sessionsFailed && (
          <>
            <h3 className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>Recent sessions</h3>
            <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">
              {`We couldn${"’"}t load these just now. Nothing has changed for ${student.firstName ?? "them"}, so you can try again in a moment.`}
            </p>
          </>
        )}


        {/* C08's help-seeking line, per design (1 Sep): the activity section,
            below the engagement data, one plain line at the surrounding scale
            - not a card, not a badge.

            Deliberately OUTSIDE the sessions block: a child can have asked
            Nevo for help without a completed session in that list, and the
            line is about their help-seeking, not their sessions. Aggregate
            only, and absent entirely when the server withholds it. */}
        {state.helpSeeking && (
          <p className="mt-8 text-[14.5px] leading-[1.55] text-nevo-near-black/72">
            {state.helpSeeking}
          </p>
        )}

        {/*
          C16c, "How Nevo has adapted for this student", below the lesson
          history, for a teacher WITHOUT the role (Lydia, 14 Oct, P1: a class
          teacher reaches their own pupils' adaptation history with no role).
          A holder sees the same list inside C20's section below, so it is
          never drawn twice.

          THE FRAME'S INTRO IS NOT DRAWN WHOLE. "Nevo quietly adjusts lessons
          based on how each student learns" is the learning-styles framing
          Lydia ruled off the product (SCRUM-253, 17 Oct; architecture rule 1)
          - the same reason the review's last step drops "suits how they
          learn". And "recently" dates rows the read does not window.

          LYDIA'S LINE, REDUCED (copy pass, 7 Nov; Hub, 8 Nov): she gave
          "Here is what has changed for {first}, and why." Each row is the
          server's `adaptation` - what changed - and nothing says why: the
          only reason on the row is `trigger`, the engine's own signal names,
          which stay off the page (Zero-Tag). So "and why" waits until the
          server writes a plain reason per row (asked of Teslim).
        */}
        {!state.learningSupport && (
          <section aria-labelledby="adapted-heading">
            <h3 id="adapted-heading" className={cn(SECTION_H, "mt-[26px] xl:mt-9")}>
              How Nevo has adapted for this student
            </h3>
            {adaptations.length > 0 && (
              <p className="mt-2 max-w-[640px] text-[14px] leading-[1.55] text-nevo-near-black/60">
                {`Here is what has changed for ${first}.`}
              </p>
            )}
            {adaptationRows(true)}
            {adaptations.length > 0 && (
              <p className="mt-3.5 max-w-[640px] text-[13.5px] leading-[1.55] text-nevo-near-black/55">
                You do not need to act on any of these. Nevo handles the
                adaptations for you.
                <span className="hidden xl:inline">
                  {" "}They are shown here so you can see how the platform is
                  supporting each student.
                </span>
              </p>
            )}
          </section>
        )}

        </>
        )}

        {/*
          C20's LEARNING SUPPORT SECTION (design, 12 Oct), for a viewer who
          holds the role, below the teaching views. Without the role it is
          absent - "no locked panel, no greyed section, no line explaining
          what is missing" - and its reads are never made.

          For a holder it carries the adaptation history C16c shows a class
          teacher above.

          Not drawn yet, each for a reason:
          - "Flagged concerns" needs a teacher's read of escalations, which
            is with backend (B-4).
          - "Visible to you only" is with design: the line under it says an
            administrator with the role sees the same record.
          - So the line is C20's tablet one, which claims no concerns.
        */}
        {state.learningSupport && (
          <section
            aria-labelledby="learning-support-heading"
            className="mt-[30px] border-t border-nevo-near-black/10 pt-[22px] xl:mt-10 xl:pt-7"
          >
            <h3
              id="learning-support-heading"
              className="text-[14px] font-semibold tracking-[0.04em] text-nevo-near-black/55 uppercase"
            >
              Learning support
            </h3>
            <p className="mt-2.5 max-w-[640px] text-[14px] leading-[1.55] text-nevo-near-black/60">
              {`The same record an administrator with the role sees for ${first}.`}
            </p>

            <h4 className="mt-[26px] text-[13px] font-semibold tracking-[0.03em] text-nevo-near-black/50 uppercase">
              Adaptation history
            </h4>
            {adaptationList}
          </section>
        )}
        </div>


        {/*
          C08d. The panel makes no request while `openSession` is null, so a
          profile nobody has clicked into costs nothing extra.
        */}
        <LiveSessionPanel
          studentId={studentId}
          sessionId={openSession}
          studentName={name}
          onClose={() => setOpenSession(null)}
          onRecommend={() => {
            setOpenSession(null);
            setRecommending(true);
          }}
          onMessage={() => {
            setOpenSession(null);
            router.push(`/teacher/connect?student=${studentId}`);
          }}
        />

        {recommending && (
          <LiveRecommendSheet
            studentId={student.id}
            firstName={student.firstName ?? name}
            /* Nevo's own sentence, never invented. `Recommendation` carries
               prose and no lesson id, so this is context for the teacher's
               choice rather than a preselection. */
            suggestion={recommendations[0]?.recommendationText ?? null}
            suggestedLessonId={recommendations[0]?.lessonId ?? null}
            onClose={() => setRecommending(false)}
          />
        )}

        {sharing && (
          <LiveShareSheet
            studentId={student.id}
            firstName={student.firstName ?? name}
            onCancel={() => setSharing(false)}
            /* C14 B5, and every part of it waits on a stored escalation: the
               sheet dismisses, the bar confirms, the quiet note settles. */
            onSent={(sent) => {
              setSharing(false);
              // SCRUM-305: one that went to an administrator was confirmed in
              // the sheet, by name ("Sent to {name}, {date}"). Neither the bar
              // nor the quiet note may call that Learning Support.
              if (sent.to === "school_admin") return;
              setShared(true);
              say.show({
                kind: "confirm",
                // Not "They'll take it from here": nothing confirms anyone
                // holds Learning Support (Hub, 4 Nov; Teslim item 26).
                message: "Sent to Learning Support.",
              });
            }}
          />
        )}

      </div>
    </div>
  );
}
