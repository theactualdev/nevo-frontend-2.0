"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { classesApi, type AdminClass } from "@/lib/api/classes";
import { ageChecksApi, type AgeCheckEdit } from "@/lib/api/ageChecks";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { longDate } from "@/lib/dates";
import { timeAgo } from "@/lib/relativeTime";
import {
  studentsApi,
  type AdminStudentDetail,
  type ParentLink,
} from "@/lib/api/students";
import { yearGroupLabel } from "@/lib/constants/yearGroups";
import { cn } from "@/lib/utils";
import { ReadFailed } from "../ReadFailed";
import {
  ConsentPill,
  consentDetailLine,
  mayRequestConsent,
} from "./ConsentPill";
import {
  consentReminderLine,
  consentRequestLine,
  useConsentRequests,
} from "./useConsentRequests";
import { erasable, statusLabel, studentStatus, wasHere } from "./status";
import {
  Avatar,
  CARD,
  GHOST_BTN,
  Modal,
  PausedNote,
  PRIMARY_BTN,
  ROW_DIVIDER,
  Spinner,
  TEXT_ACTION,
} from "../Roster/primitives";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import { AddGuardianForm } from "./AddGuardianForm";
import { AnotherGuardianForm } from "./AnotherGuardianForm";
import { CANNOT_SEND_LINE, useMaySendConsent } from "./consentRole";
import { ConsentFormDownload } from "./ConsentFormDownload";
import { EraseRecordModal } from "./EraseRecordModal";
import { MoveStudentSheet } from "./MoveStudentSheet";
import { NoAccess, failureKind } from "../NoAccess";
import { RecordGone, isRecordGone } from "../RecordGone";
import { BackLink } from "../BackLink";
import { withBack, type Back } from "../back";
import { WriteFailed } from "../WriteFailed";
import { ChildAvatar, useChildLook } from "../Roster/ChildAvatar";

/**
 * D7b Student detail - the admin-scoped record for one student.
 *
 * The spec's test for this page is a good one: A SENCO SHOULD BE ABLE TO SHOW
 * IT TO A PARENT WITHOUT EMBARRASSMENT. It holds enrolment, class, guardians
 * and the two administrative actions, and it holds no learning detail at all.
 * The boundary line at the foot of the enrolment card says so in plain words
 * and stays visible rather than hiding in a tooltip - it is a trust feature.
 *
 * REMOVAL IS TWO STEPS IN TWO SITTINGS. Deactivation is the only action
 * available on an active student; erasing appears only once they are already
 * deactivated, and is gated on the typed name. Nothing goes from live to
 * erased in a single pass.
 *
 * THE CONSENT CARD IS BUILT. `StudentDetailResponse.consent` is a REQUIRED
 * `{status, actorId, actorName, timestamp, channel}`, and the card is the
 * `Consent` section in this file, with `ConsentPill` and `consentDetailLine`.
 * It was absent while the read carried none of that, rather than assembled
 * from `parent-links`' `accountCreated`, which answers a different question.
 *
 * THE ENROLLED DATE AND EACH GUARDIAN'S DETAIL (S31, backend b9142de): the
 * record's `enrolledAt` - in the header and the enrolment card, as D07b puts
 * it - and, per guardian, the relationship they gave, "Primary contact" and
 * when they were last active, matched to `parent-links` by its id. The
 * record's `addedByName` is D07c's "Added by" on a removed child's record
 * (L149), and nothing on D07b; `removedAt` is not drawn.
 */

/** `gone`: the student's own read answered 404 - D28, never a retry. */
type Phase = "loading" | "ready" | "failed" | "denied" | "gone";

/**
 * A restore the server REFUSED for good, in its own words: the learner's
 * records erased (410 `learner_retention_purged`), or a parent's processing
 * consent withdrawn (409 `consent_withdrawn`). Neither changes on a retry, so
 * "try again in a moment" would offer one that can't work (the 2 Nov audit).
 * Null for anything else, which keeps the ordinary try-again line.
 */
function restoreRefusal(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const code = apiErrorCode(err.detail);
  if (code !== "learner_retention_purged" && code !== "consent_withdrawn") return null;
  return apiErrorMessage(err.detail);
}

/** "14 March 2013" from a date-only "2013-03-14", with no timezone shift. */
function birthDate(day: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  if (!m) return day ?? "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function StudentDetailView({
  studentId,
  back = null,
}: {
  studentId: string;
  /** Where the admin came from - see `back.ts`. */
  back?: Back | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [student, setStudent] = useState<AdminStudentDetail | null>(null);
  /** The child's look, from their class roster (`useChildLook`). */
  const look = useChildLook(studentId, student?.classIds);
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [guardians, setGuardians] = useState<ParentLink[]>([]);
  const [guardiansFailed, setGuardiansFailed] = useState(false);
  /**
   * The guardian read has ANSWERED, once. Until then the card says nothing:
   * an empty list before the read returns is not "No guardian on the record"
   * (SCRUM-327, 12 Nov dry run - a cold server takes seconds to answer).
   */
  const [guardiansAnswered, setGuardiansAnswered] = useState(false);
  /**
   * NO GUARDIANS CARD FOR THIS CHILD (Olayinka's TO-DO item 8, 24 Nov). The
   * server keeps a removed child's guardians to itself: `parent-links` answers
   * 404 for a deactivated student (`_require_student` skips them), so straight
   * after Remove the card said "We couldn't read Binta's guardians just now"
   * about a read that had not failed - it had been refused on purpose. D07c's
   * deactivated record draws no guardians card at all, so it isn't drawn, and
   * it isn't asked for. Any other 404 from that read means the same: this is
   * not a child whose guardians the server will give - never a lost read.
   */
  const [guardiansWithheld, setGuardiansWithheld] = useState(false);
  const { stateFor: consentStateFor, send: sendConsent } = useConsentRequests();
  /**
   * Whether the last press was a REMINDER - a request already awaiting an
   * answer - kept from the moment of the press: the record can be read again
   * meanwhile, and a first request that has just gone out reads as pending
   * too, which would turn its outcome into a reminder's.
   */
  const [reminding, setReminding] = useState(false);
  /** Requests, and so adding a guardian, need roster or SENCo access - see `consentRole`. */
  const maySend = useMaySendConsent();
  const [moving, setMoving] = useState(false);
  /** D24 / D01b: every change to a student pauses while setup is unfinished. */
  const { writesPaused } = useSetupGate();
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [working, setWorking] = useState(false);
  /** The deactivate was refused. Hold the dialog and say so. */
  const [deactivateFailed, setDeactivateFailed] = useState(false);
  /** A restore was refused - said, not swallowed, in the server's words when it gave them. */
  const [restoreFailed, setRestoreFailed] = useState<false | { message: string | null }>(false);
  /** The add-a-guardian form is open. */
  const [addingGuardian, setAddingGuardian] = useState(false);
  /** D07d's Add another guardian is open (T18). */
  const [addingAnother, setAddingAnother] = useState(false);
  /** What the request just sent to a new guardian said about delivery. */
  const [guardianAdded, setGuardianAdded] = useState<string | null>(null);
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  /*
   * HELD FOR A DATE OF BIRTH CHECK (SCRUM-243; D07b fixed in 96cd4b4). The
   * frame used to draw a held child as "Active, learning normally", which
   * contradicted the hold in production. On the server's `blocksAccess`, the
   * status reads "On hold" and points at the checks rather than describing
   * the hold in its own words.
   *
   * UNREAD IS NOT "ACTIVE" EITHER (Lydia, 4 Nov: "the product asserting a
   * state that is not true ... is worse than any missing feature"). Null until
   * the checks answer, and null when they can't be read - and then the Status
   * line is left out rather than saying "Active" about a child who may be on
   * hold. A deactivated child is deactivated whatever the checks say.
   */
  const [held, setHeld] = useState<boolean | null>(null);
  /**
   * WHY it holds, in the server's own terms (item 17): the dates DIFFER, a
   * roster GAP (dates agree, no single year group recorded -
   * `enrolled_age_band_unavailable`), or the dates AGREE but fall outside the
   * year group. Only the first may say the parent gave a different date.
   */
  const [holdKind, setHoldKind] = useState<"differs" | "gap" | "agree" | null>(null);
  /**
   * The SCHOOL's date of birth, from the hold's own check - D07b draws it
   * above "The date above is the one your school holds" (30 Nov audit,
   * AO-065). Taken from `schoolDateOfBirth`, never the student read: once a
   * parent confirms, the date in force can be theirs, and a school is never
   * shown the parent's date.
   */
  const [schoolDob, setSchoolDob] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    ageChecksApi
      .held()
      .then((rows) => {
        if (!alive) return;
        const mine = rows.find((r) => r.studentId === studentId);
        setHeld(Boolean(mine));
        setSchoolDob(mine?.schoolDateOfBirth ?? null);
        setHoldKind(
          !mine
            ? null
            : mine.differs === true
              ? "differs"
              : mine.holdReasons?.includes("enrolled_age_band_unavailable")
                ? "gap"
                : "agree",
        );
      })
      .catch(() => {
        if (alive) setHeld(null);
      });
    return () => {
      alive = false;
    };
  }, [studentId]);

  /*
   * WHAT HAPPENED TO THE DATE (Lydia, 2 Nov, item 12): one line per school
   * correction, from each of this child's checks' own history (c268404) -
   * "a line on the child's record is there when someone is actually looking
   * at that child". Only a real change: a confirm writes a row with the same
   * date either side, and "changed from X to X" says nothing. No time window
   * (rule 3). A read that fails, or a viewer the route refuses, shows no line.
   *
   * A PARENT'S DATE TAKING OVER is on the same history since ef7745c
   * (`source: "parent_confirmation"`), and gets Lydia's other line: "A parent's
   * date of birth was confirmed and now applies, from {date}" - the day it
   * took effect. Never the date itself: `dateInForce` on that row IS the
   * parent's date, and a school is never shown it. Nor the parent's name -
   * her line doesn't carry one. One account of what happened, in order.
   */
  const [dobChanges, setDobChanges] = useState<AgeCheckEdit[]>([]);
  useEffect(() => {
    let alive = true;
    ageChecksApi
      .list()
      .then((rows) =>
        Promise.all(
          (Array.isArray(rows) ? rows : [])
            .filter((r) => r.studentId === studentId)
            .map((r) => ageChecksApi.history(r.id).catch(() => [] as AgeCheckEdit[])),
        ),
      )
      .then((lists) => {
        if (!alive) return;
        setDobChanges(
          lists
            .flat()
            .filter(
              (e) =>
                e.source === "parent_confirmation" ||
                (Boolean(e.previousSchoolDateOfBirth) &&
                  Boolean(e.newSchoolDateOfBirth) &&
                  e.previousSchoolDateOfBirth !== e.newSchoolDateOfBirth),
            )
            .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt)),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [studentId]);

  const load = useCallback(() => {
    // Only the student's own 404 says the record is gone (D28).
    let gone = false;
    const record = studentsApi.get(studentId).catch((err: unknown) => {
      gone = isRecordGone(err);
      throw err;
    });
    Promise.all([record, classesApi.list(true)])
      .then(([s, cls]) => {
        if (!mounted.current) return;
        setStudent(s);
        setClasses(cls);
        setPhase("ready");
        // Guardians are their own card and their own failure - a roster record
        // is still worth showing when the parent list does not answer. And a
        // FAILED read is not a child with no guardian on record: this screen
        // exists to be shown to a parent, and the card below states real
        // absences in almost the same shape.
        setGuardiansFailed(false);
        if (studentStatus(s.status) === "deactivated") {
          setGuardians([]);
          setGuardiansWithheld(true);
          setGuardiansAnswered(true);
          return;
        }
        setGuardiansWithheld(false);
        studentsApi
          .parentLinks(studentId)
          .then((links) => {
            if (!mounted.current) return;
            setGuardians(links);
            setGuardiansFailed(false);
            setGuardiansAnswered(true);
          })
          .catch((err: unknown) => {
            if (!mounted.current) return;
            setGuardians([]);
            if (isRecordGone(err)) setGuardiansWithheld(true);
            else setGuardiansFailed(true);
            setGuardiansAnswered(true);
          });
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(gone ? "gone" : failureKind(err));
      });
  }, [studentId, mounted]);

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
        <NoAccess what="this student" />
      </Wrapper>
    );
  }

  if (phase === "gone") {
    return (
      <Wrapper>
        <RecordGone what="student" back={back} />
      </Wrapper>
    );
  }

  if (phase === "failed" || !student) {
    return (
      <Wrapper>
        <div className={cn(CARD, "px-[26px] py-7")}>
          <h3 className="text-[17px] font-semibold text-nevo-near-black">
            We couldn&rsquo;t load this student
          </h3>
          <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/68">
            Nothing has changed - this is only about showing you the record. Try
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
            <Link href="/admin/students" className={GHOST_BTN}>
              Back to students
            </Link>
          </div>
        </div>
      </Wrapper>
    );
  }

  const name =
    [student.firstName, student.lastName].filter(Boolean).join(" ").trim() ||
    student.loginIdentifier ||
    "This student";
  /*
   * The read's first name, or else the FULL name - never its first word (Hub,
   * 1 Dec: "never derive a first name on the device").
   */
  const firstName = student.firstName?.trim() || name;
  const consentState = consentStateFor(studentId);
  const consentLine = reminding
    ? consentReminderLine(consentState, firstName)
    : consentRequestLine(consentState, firstName);
  /*
   * THREE states, not two. `UserStatus` is `active | invited | deactivated`,
   * and this read `!== "active"` - so an INVITED child, who has never signed
   * in, was shown the deactivated screen: described in the past tense, and
   * offered the deactivated-only actions, which include the permanent
   * `DELETE /api/v1/students/{id}`.
   */
  const status = studentStatus(student.status);
  const deactivated = status === "deactivated";
  const invited = status === "invited";
  const canErase = erasable(student);
  const currentClass = classes.find((c) => student.classIds.includes(c.id)) ?? null;
  /** This page, as somewhere to come back to - its own back kept. */
  const here = back ? withBack(`/admin/students/${student.id}`, back) : `/admin/students/${student.id}`;

  return (
    <Wrapper>
      <BackLink back={back} fallback={{ href: "/admin/students", label: "All students" }} />

      <div className="mt-3 flex items-center gap-4">
        <ChildAvatar look={look} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-[26px] font-semibold tracking-[-0.018em] text-nevo-near-black max-xl:text-[22px]">
              {name}
            </h2>
            {deactivated ? (
              <span className="inline-flex items-center rounded-full bg-nevo-near-black/[0.07] px-[11px] py-1 text-[11.5px] font-semibold text-nevo-near-black/68">
                Deactivated
              </span>
            ) : null}
            {/* The consent state at the top, where the frame puts it. It was
                readable only by scrolling to the card further down - on the
                record whose header is the one thing an admin reads before
                deciding anything about this child. */}
            {student.consent ? <ConsentPill consent={student.consent} place="record" /> : null}
          </div>
          <div className="mt-[3px] truncate text-[14.5px] text-nevo-near-black/68">
            {/* D07b: "JSS 2A · enrolled 3 July 2026" (S31). */}
            {[
              currentClass ? `${wasHere(student.status) ? "Was in " : ""}${currentClass.name}` : "No class",
              longDate(student.enrolledAt) ? `enrolled ${longDate(student.enrolledAt)}` : null,
            ]
              .filter(Boolean)
              .join(" \u00b7 ")}
          </div>
        </div>
      </div>

      <SectionLabel>Enrolment</SectionLabel>
      <div className={cn(CARD, "mt-2.5 px-6 py-[22px]")}>
        <dl className="m-0 grid grid-cols-2 gap-x-10 gap-y-[22px] max-xl:grid-cols-1">
          <Field
            label="Class"
            value={
              currentClass
                ? [
                    currentClass.name,
                    currentClass.subjects.length > 0
                      ? currentClass.subjects.join(", ")
                      : yearGroupLabel(currentClass.yearGroup),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Not in a class"
            }
          />
          {/* D07b's Enrolled, where the record says when (S31). */}
          {longDate(student.enrolledAt) ? (
            <Field label="Enrolled" value={longDate(student.enrolledAt)} />
          ) : null}
          <Field label="Username" value={student.loginIdentifier ?? "Not set"} />
          {/* On the read since 8 Oct. The one a child signs back in with
              after a PIN clear, so the school needs to be able to find it. */}
          <Field
            label="Student ID / Admission Number"
            value={student.admissionNumber?.trim() || "Not set"}
          />
          {held === null && !deactivated ? null : (
          <Field
            label="Status"
            value={
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 flex-none rounded-full",
                    held && !deactivated
                      ? "bg-nevo-violet"
                      : deactivated
                        ? "bg-nevo-near-black/35"
                        : "bg-nevo-navy",
                  )}
                />
                {held && !deactivated ? "On hold" : statusLabel(student.status)}
              </span>
            }
          />
          )}
          {/* L149 (Lydia, 8 Dec): D07c's "Added by" is the person the record
              names, and nothing when it names nobody - children added before
              1 Dec 2026 (S31). Not how they were added: the frame's
              "Enrolled by hand" is a method the read does not carry. */}
          {deactivated && student.addedByName?.trim() ? (
            <Field label="Added by" value={student.addedByName.trim()} />
          ) : null}
          <Field label="Age band" value={student.ageBand ?? "Not set"} />
          {held && !deactivated && holdKind === "differs" && longDate(schoolDob) ? (
            <Field label="Date of birth" value={longDate(schoolDob)} />
          ) : null}
        </dl>

        {held && !deactivated ? (
          <div className="mt-[22px] flex items-start gap-2.5 rounded-[10px] bg-nevo-violet/14 px-4 py-3">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 flex-none text-nevo-navy">
              <rect x="3" y="4.5" width="18" height="17" rx="2.5" />
              <path d="M3 9h18M8 2.5v4M16 2.5v4" />
            </svg>
            <span className="text-[13.5px] leading-[1.6] text-nevo-near-black/68">
              {holdKind === "gap" ? (
                // Lydia's 2 Nov line, as Date of birth checks already says it.
                <>
                  {firstName}&rsquo;s date of birth is confirmed, but no year group is recorded
                  for them. Check the enrolment on their record.{" "}
                </>
              ) : holdKind === "agree" ? (
                // Lydia's 31 Oct (Q12) words, from the both-checks card.
                <>
                  The dates now agree, but the date of birth does not match the year group{" "}
                  {firstName} is enrolled in, and the school needs to check the enrolment rather
                  than the date.{" "}
                </>
              ) : (
                <>
                  {firstName}&rsquo;s date of birth differs from the one the parent gave, so this
                  account is on hold and hasn&rsquo;t started yet.{" "}
                  {/* D07b's line, once the school's date is drawn above. */}
                  {longDate(schoolDob)
                    ? "The date above is the one your school holds; the parent’s is never shown. "
                    : "The parent’s date is never shown. "}
                </>
              )}
              Check and resolve it in{" "}
              <Link
                href={withBack("/admin/students/date-of-birth", {
                  href: `/admin/students/${studentId}`,
                  label: firstName,
                })}
                className="font-semibold text-nevo-navy hover:underline"
              >
                Date of birth checks
              </Link>
              .
            </span>
          </div>
        ) : null}

        {dobChanges.length > 0 ? (
          <ul className="m-0 mt-[22px] flex list-none flex-col gap-1.5 p-0">
            {dobChanges.map((e, i) => (
              <li
                key={`${e.changedAt}-${i}`}
                className="text-[13.5px] leading-[1.6] text-nevo-near-black/68"
              >
                {e.source === "parent_confirmation" ? (
                  <>
                    A parent&rsquo;s date of birth was confirmed and now applies, from{" "}
                    {longDate(e.changedAt)}.
                  </>
                ) : (
                  <>
                    {e.actorName} changed this child&rsquo;s date of birth from{" "}
                    {birthDate(e.previousSchoolDateOfBirth)} to{" "}
                    {birthDate(e.newSchoolDateOfBirth)} on {longDate(e.changedAt)}.
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-[22px] border-t border-nevo-near-black/8 pt-4">
          <p className="m-0 flex items-start gap-2 text-[13px] leading-[1.55] text-nevo-near-black/68">
            <LockGlyph />
            {/* One string: the page always had the spaces, but a reader that
                trims each text node made "How Chidi isgetting on" (12 Nov). */}
            <span>
              {`How ${firstName} ${wasHere(student.status) ? "was" : "is"} getting on isn’t shown here. That belongs to their teachers, and to Learning Support where a teacher has shared it.`}
            </span>
          </p>
        </div>
      </div>

      {/* D07c: nor a consent card. A removed child's record is its
          enrolment and its two ways on - Restore, Erase (the Hub, 25 Nov). */}
      {deactivated ? null : (
        <>
          {/* D07b's consent card. The actor and date are the point: SCRUM-40 wants
              "Mrs. Eze withdrew consent on 14 July" rather than a bare state, and a
              withdrawal must be legible as a withdrawal rather than as an absence. */}
          <SectionLabel>Consent</SectionLabel>
          <div className={cn(CARD, "mt-2.5 px-6 py-[22px]")}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                {/* NAMING A CHILD AS BLOCKED IS THE WORST PLACE TO GET THIS
                    WRONG. The line says what is recorded, which is true in every
                    state. (The consent gate is the product - Hub, 2 Nov - so an
                    unconfirmed consent does stop the child; the Overview's row
                    says so.) */}
                <p className="m-0 text-[15px] font-semibold text-nevo-near-black">
                  {student.consent?.status === "confirmed"
                    ? `Consent is recorded for ${firstName}`
                    : student.consent?.status === "withdrawn"
                      ? `A parent has withdrawn consent for ${firstName}`
                      : student.consent?.status === "pending"
                        ? // D07b's card title for a request out and unanswered.
                          "Awaiting parent consent"
                        : `No consent is recorded for ${firstName} yet`}
                </p>
                {student.consent?.status === "withdrawn" ? (
                  /*
                   * WHAT WITHDRAWN ACTUALLY MEANS, which this card never said.
                   *
                   * It named the fact and stopped. Since 15 September the backend
                   * enforces withdrawal on the four processing endpoints with a
                   * 403 `consent_withdrawn`, so the child genuinely cannot start a
                   * lesson - and this is the screen an admin opens when a parent
                   * rings to ask why. Saying only "a parent has withdrawn consent"
                   * leaves them with no answer and no route.
                   *
                   * It states the three things the reader needs: that access is
                   * paused, that nothing of the child's is lost, and that only the
                   * parent can lift it - because SCRUM-80 makes withdrawal the
                   * parent's decision and nothing in this console may override it.
                   */
                  <p className="m-0 mt-1.5 max-w-[62ch] text-[13.5px] leading-[1.55] text-nevo-near-black/70">
                    {firstName}&rsquo;s lessons are paused while this stands, and
                    everything they have done is kept. Only the parent who
                    withdrew can restore it &ndash; there is nothing to change
                    here.
                  </p>
                ) : null}
                {student.consent ? (
                  (() => {
                    const line = consentDetailLine(student.consent);
                    return line ? (
                      <p className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                        {line}
                      </p>
                    ) : (
                      <p className="m-0 mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                        Nevo does not hold a confirmation from a parent yet.
                      </p>
                    );
                  })()
                ) : null}
              </div>
              <ConsentPill consent={student.consent} place="record" />
            </div>

            {/*
              * D07b's card action, and the reason this whole surface existed on
              * paper only: `consentsApi.requestParentConsent` was typed with no
              * caller anywhere, so nothing in Nevo could send a family the link -
              * and the finished parent console had no way to be reached.
              *
              * Offered only where consent is not already confirmed. The frame's
              * own words for the two cases, and it never claims delivery it has
              * not been told about - the receipt's `deliveryStatus` decides.
              */}
            {mayRequestConsent(student.consent) && !maySend ? (
              <p className="m-0 mt-4 max-w-[54ch] border-t border-nevo-near-black/8 pt-4 text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                {CANNOT_SEND_LINE}
              </p>
            ) : null}
            {mayRequestConsent(student.consent) && maySend ? (
              <div className="mt-4 border-t border-nevo-near-black/8 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const reminder = student.consent?.status === "pending";
                    setReminding(reminder);
                    // A reminder asks the same parent again on their link (S61).
                    sendConsent(student.id, { reminder });
                  }}
                  disabled={consentState.kind === "sending"}
                  className="cursor-pointer text-[13.5px] font-semibold text-nevo-navy transition-opacity hover:opacity-75 disabled:cursor-wait disabled:opacity-55"
                >
                  {/*
                    * ONE ACTION, NOT D07b'S TWO. The frame also draws "Resend
                    * request" beside the reminder, but the server has one route
                    * for both: every send issues a new link and revokes the one
                    * before it (backend consent/repositories.py). Two buttons
                    * would offer a choice that does not exist. Lydia dropped
                    * "Resend request" (L72, 25 Nov).
                    */}
                  {consentState.kind === "sending"
                    ? reminding
                      ? "Sending reminder…"
                      : "Sending…"
                    : student.consent?.status === "pending"
                      ? "Send a gentle reminder"
                      : "Send the consent request"}
                </button>
                {consentLine ? (
                  <p
                    role="status"
                    className="m-0 mt-2 max-w-[54ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68"
                  >
                    {consentLine}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/*
              * D25's written route, beside the emailed one: some parents never
              * reply to a link, and a signed paper form is consent too. Not for a
              * withdrawn child - only the parent who withdrew can lift that - nor
              * once consent is recorded. Any admin may record a form; the backend
              * takes it from any school role.
              */}
            {mayRequestConsent(student.consent) ? (
              <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-nevo-near-black/8 pt-4">
                <Link
                  href={withBack(`/admin/students/${student.id}/consent`, { href: here, label: name })}
                  className="text-[13.5px] font-semibold text-nevo-navy transition-opacity hover:opacity-75"
                >
                  Record a signed paper form
                </Link>
                <ConsentFormDownload studentId={student.id} />
              </div>
            ) : null}
          </div>
        </>
      )}

      {/* D07c: a removed child's record has no guardians card (see
          `guardiansWithheld`). */}
      {guardiansWithheld ? null : (
        <>
          <SectionLabel>Parent / guardian accounts</SectionLabel>
          {guardianAdded ? (
            <p
              role="status"
              className="m-0 mt-2 max-w-[60ch] text-[13.5px] leading-[1.55] text-nevo-navy"
            >
              {guardianAdded}
            </p>
          ) : null}
          <div className={cn(CARD, "mt-2.5")}>
            {guardiansFailed ? (
              <ReadFailed
                className="px-6 py-[22px]"
                what={`${firstName}’s guardians`}
                onRetry={load}
              />
            ) : !guardiansAnswered ? (
              // Still asking. Nothing is claimed either way until it answers.
              <div className="px-6 py-[22px]" aria-busy="true">
                <div className="h-4 w-52 animate-pulse rounded bg-nevo-near-black/[0.07]" />
                <div className="mt-2.5 h-3.5 w-72 max-w-full animate-pulse rounded bg-nevo-near-black/[0.05]" />
              </div>
            ) : guardians.length === 0 ? (
              /*
               * WAS A DEAD END: "No guardian on the record. A parent account is
               * created automatically once a guardian confirms consent." - with
               * nothing to press. Consent is a gate, so a child with nobody on
               * record could never start. See `AddGuardianForm`.
               */
              <div className="px-6 py-[22px]">
                <p className="m-0 text-[15px] font-semibold text-nevo-near-black">
                  No guardian on the record
                </p>
                {/*
                  * "CAN'T START" ONLY WHERE IT IS TRUE (12 Nov dry run): it sat
                  * beside "Consent is recorded… Confirmed" on a child who learned
                  * all morning. A guardian row and a consent record are separate
                  * things on the server, so a confirmed child can have no row
                  * here. Said only while consent is outstanding (pending or not
                  * sent); a withdrawal has its own words on the consent card, and
                  * an unread consent claims nothing. One string, so text readers
                  * keep the space after the name.
                  */}
                <p className="m-0 mt-1.5 max-w-[56ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                  {mayRequestConsent(student.consent)
                    ? `${firstName} can’t start until a parent or guardian gives permission. `
                    : null}
                  {maySend ? "Add one and we’ll send them the request." : CANNOT_SEND_LINE}
                </p>
                {/* No other route writes a guardian onto an existing student: the
                    request is the write. So the form follows the request's role. */}
                {!maySend ? null : addingGuardian ? (
                  <div className="mt-4">
                    <AddGuardianForm
                      studentId={student.id}
                      studentFirstName={firstName}
                      onCancel={() => setAddingGuardian(false)}
                      onAdded={(receipt, name) => {
                        setAddingGuardian(false);
                        setGuardianAdded(
                          consentRequestLine(
                            { kind: "done", parentName: name, delivery: receipt.deliveryStatus },
                            firstName,
                          ),
                        );
                        load();
                      }}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingGuardian(true)}
                    disabled={writesPaused}
                    className={cn(TEXT_ACTION, "mt-3")}
                  >
                    Add a parent or guardian
                  </button>
                )}
              </div>
            ) : (
              guardians.map((g, i) => {
                /*
                  * D07b's line under a guardian with no account yet, while the
                  * request is still out: the account is made when they consent,
                  * so there is nothing for the school to do on this row. Never
                  * where consent is recorded or withdrawn - there it would be
                  * untrue - and never once the account exists.
                  */
                const accountComing = !g.accountCreated && mayRequestConsent(student.consent);
                const who = g.parentName.trim();
                /* What the record adds about this guardian (S31), where it has them. */
                const about = student.guardians?.find((r) => r.parentLinkId === g.id) ?? null;
                const relationship = about?.relationship?.trim() ?? "";
                const lastActive =
                  about?.lastActiveAt && !Number.isNaN(Date.parse(about.lastActiveAt))
                    ? `last active ${timeAgo(about.lastActiveAt)}`
                    : null;
                return (
                <div
                  key={g.id}
                  className={cn(
                    "flex gap-3.5 px-6 py-[18px]",
                    accountComing ? "items-start" : "items-center",
                    i < guardians.length - 1 && ROW_DIVIDER,
                  )}
                >
                  {/*
                    * A GUARDIAN RECORDED AT ENROLMENT HAS NO NAME YET, on purpose:
                    * enrolment stores the email alone and the parent gives their
                    * own name at consent. So the address stands in for the name
                    * rather than the row rendering blank.
                    */}
                  <Avatar name={g.parentName.trim() || g.parentContact} size={44} />
                  <div className="min-w-0 flex-1">
                    {/* D07b: the name, the relationship they gave, and
                        "Primary contact" for the one the school entered. */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="min-w-0 truncate text-base font-semibold text-nevo-near-black">
                        {g.parentName.trim() || g.parentContact}
                      </span>
                      {relationship ? (
                        <span className="rounded-full bg-nevo-near-black/[0.06] px-2.5 py-0.5 text-[12px] font-semibold text-nevo-near-black/68">
                          {relationship.charAt(0).toUpperCase() + relationship.slice(1)}
                        </span>
                      ) : null}
                      {about?.primaryContact ? (
                        <span className="rounded-full bg-nevo-navy/10 px-2.5 py-0.5 text-[12px] font-semibold text-nevo-navy">
                          Primary contact
                        </span>
                      ) : null}
                    </div>
                    <div className="truncate text-[13.5px] text-nevo-near-black/68">
                      {g.parentName.trim()
                        ? [g.parentContact, lastActive].filter(Boolean).join(" \u00b7 ")
                        : "They’ll give their own name when they answer the request"}
                    </div>
                    {accountComing ? (
                      <p className="m-0 mt-1 max-w-[60ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                        {`A parent account${who ? ` for ${who}` : ""} is created automatically the moment consent is confirmed. Nothing to do here in the meantime – ${firstName}’s progress is safe.`}
                      </p>
                    ) : null}
                  </div>
                  {/*
                    * NO "ACCOUNT ACTIVE" (30 Nov audit, AO-226). `accountCreated`
                    * is true for EVERY parent who consented - consent links a
                    * parent row that is still INVITED until they set up - so it
                    * cannot say the account is active. With it true, no pill,
                    * until the server can say whether the parent is active
                    * (Teslim, S36). "No account yet" stays: false is true.
                    */}
                  {g.accountCreated ? null : (
                    <span className="inline-flex flex-none items-center gap-2 rounded-full bg-nevo-near-black/[0.07] px-3 py-1 text-[12.5px] font-semibold text-nevo-near-black/68">
                      No account yet
                    </span>
                  )}
                </div>
                );
              })
            )}
          </div>
          {/*
            * D07b's "Add another guardian" and D07d behind it (T18): a further
            * adult on a child who already has one, with their own parent
            * account. The same role as the consent requests (`maySend`).
            */}
          {guardiansAnswered && !guardiansFailed && guardians.length > 0 && maySend ? (
            addingAnother ? (
              <div className="mt-3">
                <AnotherGuardianForm
                  studentId={student.id}
                  childFirstName={firstName}
                  consent={
                    student.consent?.status === "confirmed"
                      ? "confirmed"
                      : mayRequestConsent(student.consent)
                        ? "awaiting"
                        : "other"
                  }
                  onCancel={() => setAddingAnother(false)}
                  onAdded={() => {
                    setAddingAnother(false);
                    load();
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingAnother(true)}
                disabled={writesPaused}
                className="mt-3 flex w-full cursor-pointer items-center gap-[9px] rounded-[10px] border-[1.5px] border-dashed border-nevo-navy/35 px-4 py-[13px] text-[14px] font-semibold text-nevo-navy disabled:cursor-not-allowed disabled:opacity-55"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Add another guardian
              </button>
            )
          ) : null}
        </>
      )}

      {/* THE ACTIONS FOOT. Deactivate is the only action on an active student;
          erase only appears once they are already deactivated. */}
      <div className="mt-8 border-t border-nevo-near-black/10 pt-5">
        <PausedNote className="mb-4" />
        {deactivated ? (
          <>
            <button
              type="button"
              disabled={working || writesPaused}
              onClick={() => {
                setWorking(true);
                setRestoreFailed(false);
                studentsApi
                  .restore(student.id)
                  .then(load)
                  // Was `.catch(() => undefined)`: a refused restore left the
                  // page byte-identical, so it read as a dead button. The
                  // class page's restore was fixed the same way.
                  .catch((err: unknown) => setRestoreFailed({ message: restoreRefusal(err) }))
                  .finally(() => setWorking(false));
              }}
              className={TEXT_ACTION}
            >
              Restore this student
            </button>
            {restoreFailed ? (
              <WriteFailed
                className="mt-2"
                what={`restore ${firstName}`}
                message={restoreFailed.message}
              />
            ) : null}
            <p className="mt-1.5 max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/68">
              They pick up exactly where they left off, in the same class unless
              you move them.
            </p>

            {/* The erase modal's only safeguard is typing the student's name
                back, and that name falls back to the constant "This student"
                on a record with no name and no login identifier. A fence that
                is the same string for every child in the school is not a
                fence, so a record we cannot name is not erasable from here. */}
            {canErase ? (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setErasing(true)}
                  disabled={writesPaused}
                  className={TEXT_ACTION}
                >
                  Erase this record permanently
                </button>
                <p className="mt-1.5 max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/68">
                  Only possible now they&rsquo;re deactivated. This one
                  can&rsquo;t be undone.
                </p>
              </div>
            ) : (
              <div className="mt-6">
                <p className="max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/68">
                  This record can&rsquo;t be erased here: it has no name or
                  login on it, so there is nothing to confirm against.
                </p>
              </div>
            )}
          </>
        ) : invited ? (
          /* An invited child has nothing to deactivate and nothing to erase -
             they have never been here. Saying so beats offering an action
             that does not apply to them. */
          <p className="max-w-[520px] text-[13px] leading-[1.5] text-nevo-near-black/68">
            {firstName}{" "}hasn&rsquo;t joined yet, so there&rsquo;s nothing to
            deactivate. Their invitation is still open.
          </p>
        ) : (
          <div className="flex flex-wrap gap-8">
            <div>
              <button
                type="button"
                onClick={() => setMoving(true)}
                disabled={writesPaused}
                className={TEXT_ACTION}
              >
                Move to another class
              </button>
              <p className="mt-1.5 max-w-[420px] text-[13px] leading-[1.5] text-nevo-near-black/68">
                Nothing about their learning changes.
              </p>
            </div>
            {/*
              * NO PIN CONTROL HERE, deliberately. SCRUM-216 gives clearing a
              * child's PIN to the teachers of that child's classes - the
              * adults who can recognise her - and no ticket asks for an admin
              * one. A child who forgets her PIN asks her teacher (C05).
              */}
            <div>
              <button
                type="button"
                onClick={() => setConfirmDeactivate(true)}
                disabled={writesPaused}
                className={TEXT_ACTION}
              >
                Remove {firstName} from the school
              </button>
              <p className="mt-1.5 max-w-[420px] text-[13px] leading-[1.5] text-nevo-near-black/68">
                {/* L127 (a), Lydia 8 Dec: the 180-day deletion makes "whenever" untrue. */}
                Everything they have built is kept. You can bring them back within 180 days.
              </p>
            </div>
          </div>
        )}
      </div>

      {moving ? (
        <MoveStudentSheet
          studentId={student.id}
          studentName={name}
          firstName={student.firstName}
          currentClass={currentClass}
          classes={classes}
          onClose={() => setMoving(false)}
          onMoved={() => {
            setMoving(false);
            load();
          }}
        />
      ) : null}

      {confirmDeactivate ? (
        <Modal
          busy={working}
          title={`Remove ${firstName} from the school`}
          subtitle={name}
          onClose={() => {
            setConfirmDeactivate(false);
            setDeactivateFailed(false);
          }}
          footer={
            working ? (
              <div className="flex flex-1 items-center justify-center gap-2.5 py-3">
                <Spinner />
                <span className="text-sm text-nevo-near-black/68">Deactivating…</span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setWorking(true);
                    setDeactivateFailed(false);
                    studentsApi
                      .deactivate(student.id)
                      .then(() => {
                        setConfirmDeactivate(false);
                        // The one exit that did not clear this. A later read
                        // showing the student still active reopens the dialog,
                        // and a stale banner would then say the removal failed
                        // about one that succeeded.
                        setDeactivateFailed(false);
                        load();
                      })
                      // Swallowed entirely. The dialog returned to rest under
                      // the words "their seat frees up", having freed nothing.
                      .catch(() => setDeactivateFailed(true))
                      .finally(() => setWorking(false));
                  }}
                  className={cn(PRIMARY_BTN, "flex-1 justify-center")}
                >
                  Deactivate {firstName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeactivate(false);
                    setDeactivateFailed(false);
                  }}
                  className={GHOST_BTN}
                >
                  Keep them active
                </button>
              </>
            )
          }
        >
          <p className="m-0 text-[14.5px] leading-[1.6] text-nevo-near-black/72">
            {firstName} will stop having access, and their seat frees up.
            Everything they have built is kept. You can bring them back within
            180 days.
          </p>
          {deactivateFailed ? (
            <WriteFailed
              className="mt-4"
              what={`remove ${firstName} from the school`}
            />
          ) : null}
        </Modal>
      ) : null}

      {erasing ? (
        <EraseRecordModal
          studentId={student.id}
          studentName={name}
          firstName={student.firstName}
          onClose={() => setErasing(false)}
          /* THE ERASURE SAID NOTHING. Permanently deleting a child's record
             returned to the roster in silence, so the one irreversible action
             on this screen was also the only one that never confirmed it had
             happened. The roster reads this and renders a single plain line. */
          onErased={() =>
            router.push(
              `/admin/students?erased=${encodeURIComponent(firstName)}`,
            )
          }
        />
      ) : null}
    </Wrapper>
  );
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[780px]">{children}</div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-0 mt-7 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-nevo-near-black/68">
      {children}
    </h3>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-[0.03em] text-nevo-near-black/68">
        {label}
      </dt>
      <dd className="m-0 mt-1 text-[15px] font-medium text-nevo-near-black">{value}</dd>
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
