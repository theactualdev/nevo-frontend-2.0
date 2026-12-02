"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  classesApi,
  type AdminClass,
  type AssignedClass,
} from "@/lib/api/classes";
import { teachersApi, type TeacherDetail } from "@/lib/api/teachers";
import { yearGroupLabel } from "@/lib/constants/yearGroups";
import { cn } from "@/lib/utils";
import { longDate } from "@/lib/dates";
import {
  Avatar,
  CARD,
  GHOST_BTN,
  PausedNote,
  PlusIcon,
  PRIMARY_BTN,
  ROW_DIVIDER,
  RolePill,
  SectionHeading,
  TEXT_ACTION,
} from "../Roster/primitives";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import { AssignTeachingSheet } from "../Classes/AssignTeachingSheet";
import { RemoveAccessSheet } from "./RemoveAccessSheet";
import { InviteActions } from "./InviteActions";
import { TeacherSubjects } from "./TeacherSubjects";
import { StatusPill, isInvited } from "./status";
import { NoAccess, failureKind } from "../NoAccess";
import { RecordGone, isRecordGone } from "../RecordGone";
import { BackLink } from "../BackLink";
import { withBack, type Back } from "../back";
import { activeLine, lastActiveCard } from "../Team/teamLines";
import { ApiError, apiErrorMessage } from "@/lib/api/client";
import { holderFor } from "@/lib/api/learningSupport";
import { getSession } from "@/lib/auth/session";
import { useLearningSupport } from "../LearningSupport/useLearningSupport";
import {
  LearningSupportLine,
  lastHolderAccessLine,
} from "../LearningSupport/LearningSupportLine";

/**
 * D6 teacher detail - oversight, not performance review.
 *
 * The boundary line under the stat cards is a TRUST FEATURE, which is why it is
 * plain text on the page rather than a tooltip: an admin should be able to see,
 * without asking, that this screen stops where it stops. SCRUM-40 asks for it
 * and the frame writes it out.
 *
 * The Students figure is an aggregate headcount of the classes this teacher
 * holds and nothing else. That is the only reason it clears the oversight
 * boundary at all, and the spec forbids it ever gaining a qualifier - no
 * "students at risk", no averages, no engagement figure. If you find yourself
 * adding a second number to that card, stop.
 *
 * LAST ACTIVE IS ON THE READ NOW (8 Oct). `GET /api/v1/teachers/{id}` carries
 * `lastActiveAt` (and `subjects`, `classCount`), so D06's third card - "Last
 * active", "Today" over the time - and the header's "Active today" render.
 * Both were held back while the route returned only `{id,name,email,status,
 * classIds}`; with no timestamp the card is left off, never drawn empty.
 *
 * RESTORING ACCESS TOO. `POST /teachers/{id}/restore` landed with it, so a
 * removed teacher's page offers it, and D06b's "you can restore their access
 * whenever you need to" is back in the removal copy.
 *
 * THE DATES ARE ON THE ROWS NOW. A third bullet here used to read "ASSIGNMENT
 * HISTORY, which has no endpoint at all", and `GET /api/v1/teachers/{id}
 * /classes` had been returning `assignedAt` and `role` per row into `held`
 * all along, where they were discarded.
 *
 * There is deliberately NO history SECTION - see the note under the class card
 * for the reasoning. What is genuinely missing is the actor and every ENDED
 * assignment, so the dates describe what is still true and claim nothing more.
 *
 * LEARNING SUPPORT IS ON THE TEACHER'S RECORD (SCRUM-247; D03b, design
 * 9d0ff6b). A school's learning support staff are usually teachers, so it is
 * the same permission line as on an administrator's record, under
 * "Permissions". The grant takes a user id, and a teacher's `id` is theirs.
 * D03b also drew "Upload to the shared library" and "Listed in the parent
 * directory" there. Lydia dropped both (D1, 14 Oct): nothing stores either,
 * and "a control that stores nothing is a promise the product does not keep".
 *
 * The Students headcount is summed client-side from each class's
 * `studentCount`, because no teacher-level aggregate exists. (This said
 * `student_headcount`, naming a field that was never the one in play.)
 */

/** `gone`: the teacher's own read answered 404 - D28, never a retry. */
type Phase = "loading" | "ready" | "failed" | "denied" | "gone";

/** "1 class", "3 classes" - grammar for a count of rows, nothing measured. */
function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Assignments grouped by their subject, in first-seen order; none last. */
function groupBySubject(rows: AssignedClass[]): { subject: string | null; rows: AssignedClass[] }[] {
  const groups = new Map<string, AssignedClass[]>();
  const none: AssignedClass[] = [];
  for (const r of rows) {
    const s = r.subject?.trim();
    if (!s) {
      none.push(r);
      continue;
    }
    groups.set(s, [...(groups.get(s) ?? []), r]);
  }
  return [
    ...[...groups].map(([subject, rs]) => ({ subject, rows: rs })),
    ...(none.length > 0 ? [{ subject: null, rows: none }] : []),
  ];
}

export function TeacherDetailView({
  teacherId,
  back = null,
}: {
  teacherId: string;
  /** Where the admin came from - see `back.ts`. */
  back?: Back | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [teacher, setTeacher] = useState<TeacherDetail | null>(null);
  const [held, setHeld] = useState<AssignedClass[]>([]);
  const [allClasses, setAllClasses] = useState<AdminClass[]>([]);
  const [removing, setRemoving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  /** D24 / D01b: assigning and removing access pause while setup is unfinished. */
  const { writesPaused } = useSetupGate();
  const [restoring, setRestoring] = useState(false);
  const [restoreFailed, setRestoreFailed] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [me] = useState(() => getSession()?.userId ?? null);
  const { holders: ls, setHolders: setLs } = useLearningSupport();
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).
  /*
   * THE ONLY HOLDER KEEPS THEIR ACCESS (SCRUM-248). Said before the sheet
   * opens, because the sheet hands classes over first and revokes last: a
   * refusal at the end would leave the classes moved and the teacher still
   * in. Nobody else holding it is the server's rule, read from its own list.
   */
  const onlyHolder =
    ls !== null &&
    holderFor(ls, teacherId) !== null &&
    !ls.holders.some((h) => h.userId !== teacherId);

  const load = useCallback(() => {
    // Only the teacher's own 404 says the record is gone (D28).
    let gone = false;
    const record = teachersApi.get(teacherId).catch((err: unknown) => {
      gone = isRecordGone(err);
      throw err;
    });
    Promise.all([
      record,
      classesApi.teacherClasses(teacherId),
      /*
       * INCLUDING ARCHIVED. `list()` excludes them by default, so a teacher
       * still holding a class archived at the end of last term had that class
       * missing from `byId` - and the headcount below coalesced it to 0 while
       * the Classes card counted it. "3 classes" beside a Students figure that
       * silently omitted one of them, presented as flatly as any other number.
       */
      classesApi.list(true),
    ])
      .then(([t, h, all]) => {
        if (!mounted.current) return;
        setTeacher(t);
        setHeld(h);
        setAllClasses(all);
        setPhase("ready");
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(gone ? "gone" : failureKind(err));
      });
  }, [teacherId, mounted]);

  useEffect(() => {
    load();
  }, [load]);

  if (phase === "loading") {
    return (
      <Wrapper>
        <div className={cn(CARD, "h-[420px] animate-pulse")} />
      </Wrapper>
    );
  }

  if (phase === "denied") {
    return (
      <Wrapper>
        <NoAccess what="this teacher" />
      </Wrapper>
    );
  }

  if (phase === "gone") {
    return (
      <Wrapper>
        <RecordGone what="teacher" back={back} />
      </Wrapper>
    );
  }

  if (phase === "failed" || !teacher) {
    return (
      <Wrapper>
        <div className={cn(CARD, "px-[26px] py-7")}>
          <h3 className="text-[17px] font-semibold text-nevo-near-black">
            We couldn&rsquo;t load this teacher
          </h3>
          <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/62">
            Nothing has changed - this is only about showing them to you. Try
            again in a moment.
          </p>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setPhase("loading");
                load();
              }}
              className={PRIMARY_BTN}
            >
              Try again
            </button>
            <Link href="/admin/teachers" className={GHOST_BTN}>
              Back to teachers
            </Link>
          </div>
        </div>
      </Wrapper>
    );
  }

  const byId = new Map(allClasses.map((c) => [c.id, c]));
  /*
   * An archived class is not one this teacher is currently teaching, so it is
   * out of both the headcount and the year-group line - and SAID, rather than
   * quietly subtracted.
   */
  const activeHeld = held.filter((h) => !byId.get(h.classId)?.archivedAt);
  const archivedCount = held.length - activeHeld.length;
  /** A class we still cannot see at all: the total is a floor, not a total. */
  const unknown = activeHeld.some((h) => !byId.has(h.classId));
  const headcount = activeHeld.reduce(
    (sum, h) => sum + (byId.get(h.classId)?.studentCount ?? 0),
    0,
  );
  const years = Array.from(
    new Set(
      activeHeld
        .map((h) => yearGroupLabel(byId.get(h.classId)?.yearGroup))
        .filter((v): v is string => Boolean(v)),
    ),
  );
  // L45 (Lydia, 25 Nov): the FIRST name, as "Message {first}" does. This
  // took the last word, so "Keep Adeyemi's access" for Folake Adeyemi.
  /*
   * The read's FIRST name (S59, backend b9142de), as L45 asks - else the FULL
   * name, never its first word (Hub, 1 Dec: "never derive a first name on the
   * device"). A teacher entered as "Ms. Folake Adeyemi" read "Keep Ms.'s
   * access" when the first word stood in.
   */
  const shownName = teacher.firstName?.trim() || teacher.name;
  /*
   * D06c's grouping: each subject in the order the server first lists it,
   * with its classes under it. An assignment with no subject recorded (older
   * ones) sits last, under no heading - nothing is guessed for it.
   */
  const subjectGroups = groupBySubject(held);
  const lastSeen = lastActiveCard(teacher.lastActiveAt, now);

  const restoreAccess = () => {
    setRestoring(true);
    setRestoreFailed(null);
    teachersApi
      .restore(teacher.id)
      .then(() => load())
      .catch((err: unknown) =>
        setRestoreFailed(
          (err instanceof ApiError && apiErrorMessage(err.detail)) ||
            "That didn't go through, and nothing has changed. Try again in a moment.",
        ),
      )
      .finally(() => setRestoring(false));
  };
  const invited = isInvited(teacher.status);
  /** A deactivated teacher cannot open a console to teach anything in. */
  const canAssign = teacher.status !== "deactivated";

  return (
    <Wrapper>
      <BackLink back={back} fallback={{ href: "/admin/teachers", label: "Teachers" }} />

      <div className="mt-3 flex items-center gap-4">
        <Avatar name={teacher.name} email={teacher.email} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[26px] font-semibold tracking-[-0.018em] text-nevo-near-black">
            {teacher.name}
          </h2>
          <div className="mt-[3px] truncate text-sm text-nevo-near-black/62">
            {/* D06's header line, now last-active is on the read (8 Oct). */}
            {[teacher.email, "Teacher", activeLine(teacher.lastActiveAt, now)].filter(Boolean).join(" · ")}
          </div>
        </div>
        <StatusPill status={teacher.status} />
      </div>

      {/* Resend and Revoke here, D19's own (backlog 82) - see InviteActions. */}
      {invited ? (
        <InviteActions
          teacher={teacher}
          here={{
            href: back
              ? withBack(`/admin/teachers/${teacher.id}`, back)
              : `/admin/teachers/${teacher.id}`,
            label: teacher.name,
          }}
        />
      ) : null}

      {/* D06's three cards. Last active joined on 8 Oct; with no timestamp
          it is left off rather than drawn empty. */}
      <div className="mt-7 flex gap-3.5 max-xl:flex-col">
        <StatCard
          value={String(activeHeld.length)}
          label="Classes"
          sub={
            archivedCount > 0
              ? `${years.length > 0 ? `across ${years.join(" & ")}, ` : ""}plus ${archivedCount} archived`
              : years.length > 0
                ? `across ${years.join(" & ")}`
                : "none assigned yet"
          }
        />
        <StatCard
          value={String(headcount)}
          label="Students"
          /* A class we cannot see makes this a floor, and the card says so
             rather than presenting a short number as the total. */
          sub={unknown ? "in the classes we could read" : "in their classes"}
        />
        {lastSeen ? <StatCard value={lastSeen.value} label="Last active" sub={lastSeen.sub} /> : null}
      </div>

      <p className="mt-4 flex items-start gap-2 text-[13px] leading-[1.55] text-nevo-near-black/60">
        <LockGlyph />
        <span>
          <span className="font-semibold">What you can see here:</span> how much{" "}
          {teacher.name}{" "}is teaching - not how their individual students are
          doing. A student&rsquo;s learning detail stays between them and their
          teacher.
        </span>
      </p>

      {/* Before Classes, as class detail puts its subjects before its
          teachers: an assignment needs a subject the teacher holds, so this
          list is what makes "Assign to a class" possible. */}
      <div className="mt-[30px]">
        <SectionHeading>Subjects they teach</SectionHeading>
      </div>
      {/* overflow-visible: the subject list opens out over this card, and the
          house CARD clips for its corners - it cut the list off (TO-DO 6). */}
      <div className={cn(CARD, "mt-3.5 overflow-visible px-[22px] py-5")}>
        <TeacherSubjects
          key={(teacher.subjects ?? []).join("\u0000")}
          teacher={teacher}
          editable={canAssign && !writesPaused}
          onSaved={load}
        />
      </div>

      <div className="mt-[30px] flex items-center justify-between gap-4">
        {/*
          * D06c (design 1397ec4): "What {name} teaches", grouped by subject
          * with the classes under each - the admin's own words for an
          * enrolment fact. Built reduced: the frame's footer, "Change a
          * subject or class by editing the class itself", is left out because
          * a class assignment refuses a subject the teacher doesn't hold
          * (422 `subject_not_on_teacher`) - the subject list above is still
          * how one is added (raised to design, 5 Nov). D06c's first name
          * ("What David teaches") is the read's own `firstName` (S59), else
          * the full name - never a first word guessed on the device (AO-133).
          */}
        <SectionHeading>What {shownName} teaches</SectionHeading>
        {/* SCRUM-40's second door onto D5c. This was a link back to Classes,
            leaving the admin to find the class and start again from there. */}
        {/* An invited teacher too (L11, 26 Oct): the assignment waits for
            them to join. */}
        {canAssign ? (
          <button
            type="button"
            onClick={() => setAssigning(true)}
            disabled={writesPaused}
            className={TEXT_ACTION}
          >
            <PlusIcon size={15} />
            Assign to a class
          </button>
        ) : null}
      </div>
      {canAssign ? <PausedNote className="mt-2" /> : null}
      {held.length > 0 ? (
        <p className="m-0 mt-1.5 text-[13.5px] text-nevo-near-black/58">
          {subjectGroups.filter((g) => g.subject).length > 0
            ? `${plural(subjectGroups.filter((g) => g.subject).length, "subject")} · `
            : ""}
          {plural(new Set(held.map((h) => h.classId)).size, "class", "classes")}
        </p>
      ) : null}

      <div className={cn(CARD, "mt-3.5")}>
        {held.length === 0 ? (
          <div className="px-[22px] py-6">
            <p className="m-0 text-sm text-nevo-near-black/62">
              {teacher.name}{" "}doesn&rsquo;t hold any classes yet.
              {invited ? " Classes you assign take effect when they join." : null}
            </p>
          </div>
        ) : (
          subjectGroups.flatMap((g, gi) => [
            ...(g.subject
              ? [
                  <div
                    key={`subject-${g.subject}`}
                    className={cn(
                      "flex items-baseline justify-between gap-3 px-[22px] pt-4 pb-1.5",
                      gi > 0 && ROW_DIVIDER,
                    )}
                  >
                    <span className="text-[13.5px] font-semibold text-nevo-near-black">{g.subject}</span>
                    <span className="text-[12.5px] text-nevo-near-black/55">
                      {plural(g.rows.length, "class", "classes")}
                    </span>
                  </div>,
                ]
              : []),
            ...g.rows.map((h, i) => {
            const info = byId.get(h.classId);
            // The card counts ACTIVE classes; without this the list below it
            // shows more rows than the card admits to, and nothing says which
            // of them the card left out.
            const started = longDate(h.assignedAt);
            const meta = [
              info?.archivedAt ? "Archived" : null,
              // The subject is the group's heading now (D06c), so not repeated.
              yearGroupLabel(info?.yearGroup),
              info ? `${info.studentCount} ${info.studentCount === 1 ? "student" : "students"}` : null,
              started ? `assigned ${started}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <Link
                key={h.assignmentId}
                // Back on the class returns to this teacher.
                href={withBack(`/admin/classes/${h.classId}`, {
                  href: back ? withBack(`/admin/teachers/${teacher.id}`, back) : `/admin/teachers/${teacher.id}`,
                  label: teacher.name,
                })}
                className={cn(
                  "flex items-center gap-3.5 px-[22px] py-[15px] transition-colors hover:bg-nevo-navy/[0.03]",
                  // Under a subject, rows run on; an unheaded group (no
                  // subject recorded) is divided from what came before.
                  (g.subject ? i < g.rows.length - 1 : i > 0 || gi > 0) && ROW_DIVIDER,
                )}
              >
                <span className="flex-1 truncate text-[15px] font-semibold text-nevo-near-black">
                  {h.className}
                </span>
                {meta ? (
                  <span className="text-[13.5px] text-nevo-near-black/60">{meta}</span>
                ) : null}
                <RolePill role={h.role} />
              </Link>
            );
            }),
          ])
        )}
      </div>
      {/* NOT A HISTORY, AND IT SAYS SO. SCRUM-40 asks for a collapsed
          ASSIGNMENT HISTORY on both detail screens - date, teacher, class,
          role, and who made the change - and its "done when" requires the log
          to be append-only. Two of those five have no contract: no schema
          carries an actor, and an ended assignment leaves no record at all
          (the DELETE returns no body, and nothing has an `endedAt`). A
          collapsed second list of the SAME rows differing only by a date would
          be a duplicate under the one heading we cannot honestly use, so the
          date sits on the row and this states the limit instead. */}
      <p className="mt-2.5 text-[13px] leading-[1.5] text-nevo-near-black/50">
        Dates show when each assignment started. We can&rsquo;t show who made
        the change, or assignments that have ended.
      </p>

      {/* Not for an invitation still open: there is nobody to hold it yet. */}
      {ls && !invited ? (
        <>
          <div className="mt-[30px]">
            <SectionHeading>Permissions</SectionHeading>
          </div>
          <div className={cn(CARD, "mt-3.5")}>
            <LearningSupportLine
              className="px-5 py-4 max-xl:px-[18px] max-xl:py-3.5"
              person={{ userId: teacher.id, name: teacher.name }}
              holders={ls}
              you={teacher.id === me}
              me={me}
              canGive={canAssign && !writesPaused}
              canRemove={!writesPaused}
              onChange={setLs}
            />
          </div>
        </>
      ) : null}

      {/* Removing access is quiet, below a rule, and never a red button. */}
      <div className="mt-[26px] border-t border-nevo-near-black/10 pt-5">
        {teacher.status === "deactivated" ? (
          /* A deactivated teacher's page used to offer "Remove admin-side
             access" again - an action that had already happened. */
          <>
            <p className="m-0 max-w-[520px] text-[13.5px] leading-[1.55] text-nevo-near-black/62">
              {shownName}&rsquo;s console access has been removed. Their classes
              and notes stay with the school.
            </p>
            {/* The undo that could not be offered until 8 Oct, when
                `POST /teachers/{id}/restore` landed. Access comes back; any
                classes handed over stay with whoever has them now. */}
            <button
              type="button"
              onClick={restoreAccess}
              disabled={writesPaused || restoring}
              className={cn(TEXT_ACTION, "mt-3")}
            >
              {restoring ? "Restoring…" : "Restore access"}
            </button>
            {restoreFailed ? (
              <p role="status" className="mt-1.5 max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/62">
                {restoreFailed}
              </p>
            ) : null}
          </>
        ) : (
          <>
            {/* The paused note sits once, under Classes, as class detail's
                sits once under its header. */}
            <button
              type="button"
              onClick={() => setRemoving(true)}
              disabled={writesPaused || onlyHolder}
              className={TEXT_ACTION}
            >
              Remove admin-side access
            </button>
            {onlyHolder ? (
              <p className="mt-1.5 max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/62">
                {lastHolderAccessLine(teacher.name)}
              </p>
            ) : null}
            {/* D06b's promise is back: `POST /teachers/{id}/restore` landed
                on 8 Oct, so the undo exists. */}
            <p className="mt-1.5 max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/55">
              {shownName} will no longer be able to open their Nevo console.
              Their classes and notes stay with the school, and you can restore
              their access whenever you need to.
            </p>
          </>
        )}
      </div>

      {assigning ? (
        <AssignTeachingSheet
          door={{ kind: "teacher", teacher: { id: teacher.id, name: teacher.name }, held }}
          classes={allClasses}
          onClose={() => setAssigning(false)}
          onAssigned={() => {
            setAssigning(false);
            load();
          }}
        />
      ) : null}

      {removing ? (
        <RemoveAccessSheet
          teacher={teacher}
          held={held}
          classes={allClasses}
          onClose={(changed) => {
            setRemoving(false);
            // A partial hand-over moved some classes: re-read, so reopening
            // plans from what is actually left.
            if (changed) load();
          }}
          onRemoved={() => router.push("/admin/teachers")}
        />
      ) : null}
    </Wrapper>
  );
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[820px]">{children}</div>
    </div>
  );
}

function StatCard({
  value,
  label,
  sub,
}: {
  value: string;
  label: string;
  sub: string;
}) {
  return (
    <div className={cn(CARD, "flex-1 px-[22px] py-5")}>
      <div className="text-[34px] font-semibold leading-none tracking-[-0.02em] text-nevo-navy">
        {value}
      </div>
      <div className="mt-2.5 text-sm font-semibold text-nevo-near-black">{label}</div>
      <div className="mt-0.5 text-[12.5px] text-nevo-near-black/58">{sub}</div>
    </div>
  );
}

function LockGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="mt-[3px] flex-none text-nevo-violet/90"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
