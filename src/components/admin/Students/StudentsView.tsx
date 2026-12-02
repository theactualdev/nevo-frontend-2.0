"use client";

import { NevoSelect } from "@/components/shared/NevoSelect";
import Image from "next/image";
import Link from "next/link";
import { withBack } from "../back";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { classesApi, type AdminClass } from "@/lib/api/classes";
import { studentsApi, type AdminStudentRow } from "@/lib/api/students";
import { ageChecksApi } from "@/lib/api/ageChecks";
import { yearGroupLabel } from "@/lib/constants/yearGroups";
import { cn } from "@/lib/utils";
import {
  ConsentPill,
  mayRequestConsent,
  outstandingConsent,
  withdrawnCount,
  consentDateLine,
  consentGiven,
} from "./ConsentPill";
import {
  bulkConsentLines,
  consentRequestLine,
  useConsentRequests,
  type BulkConsentTally,
} from "./useConsentRequests";
import { useMaySendConsent } from "./consentRole";
import { AddStudentSheet } from "./AddStudentSheet";
import { statusLabel, studentStatus } from "./status";
import { NoAccess, failureKind } from "../NoAccess";
import {
  CARD,
  GHOST_BTN,
  Modal,
  PausedNote,
  PRIMARY_BTN,
  PlusIcon,
  ROW_DIVIDER,
} from "../Roster/primitives";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import { SignInDetailsDownload } from "./SignInDetailsDownload";
import { ERASURE_LINE } from "./EraseRecordModal";
import { ChildAvatar } from "../Roster/ChildAvatar";
import { lookOfChild } from "@/lib/profile/rosterLook";
import { ConsentFormDownload } from "./ConsentFormDownload";

/**
 * D7 Students - the school roster.
 *
 * ============================================================================
 * WHAT THIS SCREEN CANNOT DO YET, AND WHY IT IS BUILT ANYWAY
 * ============================================================================
 * D7's stated purpose is "the roster with consent front and centre", and as of
 * 7 Sep it can be. The list row now carries a typed `consent` object - status,
 * actor, timestamp and channel - in the four states SCRUM-40 asks for, so the
 * column, the count clause and the row action arrive together rather than being
 * guessed at.
 *
 * What this is still NOT derived from is `status`. An active account is a
 * different fact from a parent having agreed, and a school reading this screen
 * is reading a legal position. A row whose read did not carry consent renders
 * "Unknown", never "Not sent" - see `ConsentPill`.
 */

type Phase = "loading" | "ready" | "failed" | "denied";

const SEARCH_BAR =
  "flex h-[42px] w-full max-w-[340px] flex-1 items-center gap-[9px] rounded-[10px] border-[1.5px] border-nevo-near-black/10 bg-nevo-cream-elevated px-[15px] text-[14.5px] text-nevo-near-black outline-none transition-colors placeholder:text-nevo-near-black/50 focus-within:border-nevo-navy";

const FILTER_PILL =
  "flex h-[42px] cursor-pointer items-center gap-[7px] rounded-[10px] border-[1.5px] border-nevo-near-black/16 px-[14px] text-[13.5px] font-medium text-nevo-near-black/72 transition-colors hover:bg-nevo-navy/[0.06]";

function SearchIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-nevo-near-black/50"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4-4" />
    </svg>
  );
}

export function StudentsView() {
  const router = useRouter();
  const {
    stateFor: consentStateFor,
    send: sendConsent,
    sendMany: sendConsentMany,
  } = useConsentRequests();
  /** SENCo admins only - for everyone else the row's "Not sent" pill says it. */
  const maySend = useMaySendConsent();
  const params = useSearchParams();
  const [phase, setPhase] = useState<Phase>("loading");
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [classOf, setClassOf] = useState<Record<string, string>>({});
  /**
   * Whether the per-class reads that fill the Class column have all SETTLED.
   * The column used to show a loading bar until a student's class arrived -
   * so a child in no active class, or in a class whose read failed, showed
   * one forever. `partial` means at least one read failed, so an empty cell
   * is unknown rather than "no class".
   */
  const [classReads, setClassReads] = useState<"pending" | "done" | "partial">("pending");
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState(params.get("class") ?? "");
  /*
   * D07's second filter pill, "Any consent", and the reason the screen exists.
   * SCRUM-40 draws it beside the class pill; the roster shipped with the class
   * one alone, so the one question this page is opened to answer - which
   * families have replied - could be read row by row and never narrowed to.
   */
  const [consent, setConsent] = useState("");
  const [adding, setAdding] = useState(false);
  /** D24 / D01b: enrolling pauses while setup is unfinished. */
  const { writesPaused } = useSetupGate();
  /** Set by student detail when a record was erased - see its `onErased`. */
  const erased = params.get("erased");
  const [includeInactive, setIncludeInactive] = useState(false);
  /*
   * D07's BULK SEND (Lydia, 7 Oct: "D07 wins. Bulk send exists."). Ticked
   * students, by id. What is SENT is always the ticked rows still on screen
   * and still askable - see `chosen` - so a filter changed after ticking can
   * never send to someone the admin can no longer see.
   */
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkResult, setBulkResult] = useState<BulkConsentTally | null>(null);
  /**
   * The last bulk send's students, and whether the roster is narrowed to the
   * ones it could not reach for want of a parent email (D07's
   * `filterNoEmail`, backlog 62). Each row's own request state says which.
   */
  const [lastBulk, setLastBulk] = useState<string[]>([]);
  const [missingEmailOnly, setMissingEmailOnly] = useState(false);
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  const load = useCallback((cid: string, inactive: boolean) => {
    Promise.all([
      studentsApi.list({
        classId: cid || undefined,
        includeInactive: inactive,
      }),
      classesApi.list(),
    ])
      .then(([rows, cls]) => {
        if (!mounted.current) return;
        setStudents(rows);
        setClasses(cls);
        setPhase("ready");
        // One request per class builds studentId -> classId. Skipped entirely
        // when the view is already narrowed to a single class.
        if (cid) {
          setClassOf(Object.fromEntries(rows.map((r) => [r.id, cid])));
          setClassReads("done");
          return;
        }
        setClassReads("pending");
        Promise.allSettled(
          cls.map((c) =>
            studentsApi
              .list({ classId: c.id, includeInactive: inactive })
              .then((inClass) => {
                if (!mounted.current) return;
                setClassOf((prev) => {
                  const next = { ...prev };
                  inClass.forEach((s) => {
                    next[s.id] = c.id;
                  });
                  return next;
                });
              }),
          ),
        ).then((results) => {
          if (!mounted.current) return;
          setClassReads(
            results.some((r) => r.status === "rejected") ? "partial" : "done",
          );
        });
      })
      .catch((err: unknown) => {
        if (mounted.current) setPhase(failureKind(err));
      });
  }, [mounted]);

  useEffect(() => {
    load(classId, includeInactive);
  }, [load, classId, includeInactive]);

  /*
   * THE DATE OF BIRTH HOLD (SCRUM-243 as rewritten 20 Oct; design 96cd4b4).
   * The 7 Oct ruling - a note and nothing more - is superseded: a parent's
   * date that differs from the school's now HOLDS the account. Each held child
   * carries a quiet note, and the header routes to the checks (D30).
   *
   * Held is the server's `blocksAccess`, read on its own: a list we could not
   * read leaves the roster without notes, never with invented ones. The
   * parent's date is never on it.
   */
  const [dobNotes, setDobNotes] = useState<Set<string>>(() => new Set());
  /**
   * Whether the held list answered. Without it, an active child's status pill
   * is left off rather than reading "Active" about a child who may be on hold
   * (Lydia, 4 Nov: an untrue state is worse than a missing one).
   */
  const [holdsRead, setHoldsRead] = useState(false);
  /**
   * The held children whose dates the server says DIFFER (`differs`). Only
   * they carry "Parent gave a different date of birth." A hold can also be a
   * roster gap - the dates agree, but no single year group is recorded
   * (`enrolled_age_band_unavailable`, Teslim's item 17) - and saying the
   * parent gave a different date would be untrue (Lydia, 4 Nov). Those keep
   * the "On hold" pill and no note.
   */
  const [dobDiffers, setDobDiffers] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    ageChecksApi
      .held()
      .then((rows) => {
        if (!mounted.current) return;
        setDobNotes(new Set(rows.map((r) => r.studentId)));
        setDobDiffers(new Set(rows.filter((r) => r.differs === true).map((r) => r.studentId)));
        setHoldsRead(true);
      })
      .catch(() => {
        if (!mounted.current) return;
        setDobNotes(new Set());
        setDobDiffers(new Set());
        setHoldsRead(false);
      });
  }, [mounted]);

  /** Everyone on the roster who is not deactivated - what the header counts. */
  const enrolled = useMemo(
    () => students.filter((s) => studentStatus(s.status) !== "deactivated"),
    [students],
  );

  /*
   * CONSENT, FOLDED INTO THE ROSTER (Lydia 19 Nov, L24, approved by
   * Olayinka): D25's tallies at the top - cleared, outstanding, and how each
   * was given - rather than a page of their own. Counts of the school's own
   * records over everyone enrolled, read as sent; nothing is scored.
   * "Outstanding" is what the school can still chase, and a withdrawn consent
   * is its own tally (L53, 25 Nov) - only the parent can lift it.
   */
  const tallies = useMemo(() => {
    const confirmed = enrolled.filter((s) => s.consent?.status === "confirmed");
    return {
      cleared: confirmed.length,
      outstanding: outstandingConsent(enrolled),
      withdrawn: withdrawnCount(enrolled),
      digital: confirmed.filter((s) => consentGiven(s.consent?.channel ?? null) === "digital").length,
      written: confirmed.filter((s) => consentGiven(s.consent?.channel ?? null) === "written").length,
    };
  }, [enrolled]);

  const classById = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes],
  );

  // The last bulk send's students it could not reach: no parent email.
  const missingEmail = new Set(
    lastBulk.filter((id) => {
      const kind = consentStateFor(id).kind;
      return kind === "noContact" || kind === "needsEmail";
    }),
  );
  const missingEmailKey = [...missingEmail].join(",");

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const onlyIds = missingEmailOnly ? new Set(missingEmailKey.split(",")) : null;
    return students
      .filter((s) => !onlyIds || onlyIds.has(s.id))
      .filter((s) => {
        if (!consent) return true;
        // L24: the school-wide outstanding list is this filter, on this view -
        // and, as its tally, never a withdrawn consent (L53).
        if (consent === "outstanding")
          return Boolean(s.consent) && s.consent.status !== "confirmed" && s.consent.status !== "withdrawn";
        /*
         * NO "no record at all" OPTION, and there was one for a day.
         *
         * It filtered on `!s.consent`, which the contract now rules out:
         * `consent` is required and non-null on `StudentSummaryResponse`, and
         * a student nobody has written to comes back `not_sent` rather than
         * with the object missing. The option could therefore never match a
         * row - a filter that always returns nothing, which is worse than no
         * filter, because it reads as a school with nothing in that state.
         */
        // L24 (Lydia, 25 Nov): how a CONFIRMED consent was given - the
        // tallies' own rule, so the list and its count agree.
        if (consent === "written" || consent === "digital")
          return s.consent.status === "confirmed" && consentGiven(s.consent.channel ?? null) === consent;
        return s.consent.status === consent;
      })
      .filter((s) =>
        needle
          ? s.name.toLowerCase().includes(needle) ||
            (s.loginIdentifier ?? "").toLowerCase().includes(needle) ||
            (s.admissionNumber ?? "").toLowerCase().includes(needle)
          : true,
      );
  }, [students, search, consent, missingEmailOnly, missingEmailKey]);

  /**
   * A row that can be ticked: the same rule as its own "Send request", and
   * never a deactivated child. D07: "responded rows are excluded".
   */
  const askable = useCallback(
    (s: AdminStudentRow) =>
      maySend && mayRequestConsent(s.consent) && studentStatus(s.status) !== "deactivated",
    [maySend],
  );
  const selectable = useMemo(() => visible.filter(askable), [visible, askable]);
  const chosen = useMemo(
    () => selectable.filter((s) => selected.has(s.id)),
    [selectable, selected],
  );
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  const bulkBusy = bulkProgress !== null;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sendChosen = () => {
    const ids = chosen.map((s) => s.id);
    setConfirmingBulk(false);
    setBulkResult(null);
    setLastBulk(ids);
    setMissingEmailOnly(false);
    setBulkProgress({ done: 0, total: ids.length });
    sendConsentMany(ids, (done) => setBulkProgress({ done, total: ids.length })).then((tally) => {
      setBulkProgress(null);
      setBulkResult(tally);
      setSelected(new Set());
    });
  };

  const filtering = Boolean(
    search.trim() || classId || includeInactive || consent || missingEmailOnly,
  );

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[960px]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="m-0 text-[28px] font-semibold tracking-[-0.018em] text-nevo-near-black">
              Students
            </h2>
            {phase === "ready" ? (
              <p className="mt-1.5 text-[14.5px] text-nevo-near-black/60">
                {/* THE SCHOOL'S FIGURES DO NOT MOVE when "Show deactivated"
                    is pressed to LOOK at leavers - the same defect the Classes
                    header had with archived classes. Both counts are over
                    enrolled students only. */}
                {enrolled.length} enrolled
                {/* The consent count moved into D25's tallies below (L24): one
                    number, said once, as "outstanding". */}
                {/* D07 (96cd4b4): the held children, one quiet link to D30. */}
                {dobNotes.size > 0 ? (
                  <>
                    {" · "}
                    <Link
                      href={withBack("/admin/students/date-of-birth", { href: "/admin/students", label: "All students" })}
                      className="font-semibold text-nevo-navy hover:underline"
                    >
                      {dobNotes.size} on hold · date of birth check
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          {/*
            * D07/D24b: "Add a student" (D07's words, 30 Nov audit AO-060 - it
            * read "Enrol a student", which no frame draws) opens the add
            * sheet here. It used to
            * leave for the invitation flow, which is a different mechanism -
            * the child accepts a link - and is still reachable from its own
            * place in the sidebar.
            */}
          {phase === "ready" && students.length > 0 ? (
            <div className="flex flex-none items-start gap-5">
              {/* D24 OB-05's "Download or print them to hand out", kept
                  here too: that screen shows once, on the visit the school
                  is switched on, and a class gets new children all year. A
                  read, so the setup gate does not pause it. */}
              <span className="pt-[11px]">
                <SignInDetailsDownload />
              </span>
              <button
                type="button"
                onClick={() => setAdding(true)}
                disabled={writesPaused}
                className={PRIMARY_BTN}
              >
                <PlusIcon />
                Add a student
              </button>
            </div>
          ) : null}
        </div>

        {/*
          * D25 PC-03's header control, on the roster (backlog 50): the blank
          * consent form, for a family who'd rather sign on paper. D25's other
          * two - Record written consent and Upload signed forms - wait on
          * Lydia (L97): a written consent is recorded from the child's own
          * record, and there is no route to upload forms in bulk.
          */}
        {phase === "ready" && enrolled.length > 0 ? (
          <ConsentFormDownload className="mt-4" />
        ) : null}

        {/* D25 PC-03's tallies, on the roster (Lydia 19 Nov, L24). */}
        {phase === "ready" && enrolled.length > 0 ? (
          <div data-consent-tallies className="mt-5 flex flex-wrap gap-3">
            <Tally n={String(tallies.cleared)} label="cleared" />
            <Tally n={String(tallies.outstanding)} label="outstanding" />
            <Tally n={String(tallies.withdrawn)} label="withdrawn" />
            <Tally
              n={`${tallies.digital} digital · ${tallies.written} written`}
              label="how it was given"
            />
          </div>
        ) : null}

        <PausedNote className="mt-3" />

        {phase === "loading" ? (
          <div className={cn(CARD, "mt-[22px] h-[320px] animate-pulse")} />
        ) : null}

        {phase === "denied" ? (
          <NoAccess what="your students" />
        ) : phase === "failed" ? (
          <div className={cn(CARD, "mt-[22px] px-[26px] py-7")}>
            <h3 className="text-[17px] font-semibold text-nevo-near-black">
              We couldn&rsquo;t load your students
            </h3>
            <p className="mt-2 max-w-[52ch] text-sm leading-[1.55] text-nevo-near-black/62">
              Nothing has changed - this is only about showing you the roster.
              Try again in a moment.
            </p>
            <button
              type="button"
              onClick={() => {
                setPhase("loading");
                load(classId, includeInactive);
              }}
              className={cn(PRIMARY_BTN, "mt-5")}
            >
              Try again
            </button>
          </div>
        ) : null}

        {phase === "ready" && students.length === 0 && !filtering ? (
          <EmptyState onEnrol={() => setAdding(true)} paused={writesPaused} />
        ) : null}

        {adding ? (
          <AddStudentSheet
            onClose={() => setAdding(false)}
            onAdded={() => {
              setAdding(false);
              load(classId, includeInactive);
            }}
          />
        ) : null}

        {phase === "ready" && (students.length > 0 || filtering) ? (
          <>
            <div className="mt-[18px] flex flex-wrap items-center gap-3">
              <label className={SEARCH_BAR}>
                <SearchIcon />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search students"
                  aria-label="Search students"
                  className="min-w-0 flex-1 border-none bg-transparent outline-none"
                />
              </label>

              <NevoSelect
                aria-label="Filter by class"
                value={classId}
                onValueChange={setClassId}
                options={[
                  { value: "", label: "All classes" },
                  ...classes.map((c) => ({ value: c.id, label: c.name })),
                ]}
                triggerClassName={FILTER_PILL}
              />

              <NevoSelect
                aria-label="Filter by consent"
                value={consent}
                onValueChange={setConsent}
                options={[
                  { value: "", label: "Any consent" },
                  /* D25's own word, and Lydia's 19 Nov route for chasing
                     consent across the school (L24). */
                  { value: "outstanding", label: "Outstanding" },
                  /* The pills' own words, so a filter and the rows it narrows
                     say the same thing - D07's options are "Confirmed",
                     "Pending", "Not sent". These read "Recorded", "Asked, no
                     reply yet", "Not asked yet" beside pills that did not. */
                  { value: "confirmed", label: "Confirmed" },
                  { value: "pending", label: "Pending" },
                  { value: "not_sent", label: "Not sent" },
                  { value: "withdrawn", label: "Withdrawn" },
                  // L24 (25 Nov): the tallies' "how it was given", as filters.
                  { value: "written", label: "Written" },
                  { value: "digital", label: "Digital" },
                ]}
                triggerClassName={FILTER_PILL}
              />

              <button
                type="button"
                onClick={() => setIncludeInactive((v) => !v)}
                aria-pressed={includeInactive}
                className={cn(
                  FILTER_PILL,
                  includeInactive &&
                    "border-nevo-navy bg-nevo-navy/[0.06] text-nevo-navy",
                )}
              >
                {includeInactive ? "Showing deactivated" : "Show deactivated"}
              </button>
            </div>

            {/* The erasure confirmation, read off the navigation that brought
                the admin back here. One plain line, above the roster: the
                record is gone and there is nothing to undo, so this states it
                and nothing more.

                IT SAYS WHAT THE ERASE MODAL SAID. This read "Nothing of it is
                kept", one screen after the modal told the same admin "We're
                required to keep a small amount of it for a statutory period".
                The false one is the reassuring one, which is the direction a
                school would repeat to a parent. */}
            {erased ? (
              <p className="m-0 mt-4 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3 text-[13.5px] leading-[1.5] text-nevo-navy">
                {`${erased}'s record has been erased. ${ERASURE_LINE}`}
              </p>
            ) : null}

            {/* What the bulk send came to, every request accounted for. Each
                row also carries its own line, so the ones that did not go
                can be seen where they are. */}
            {bulkResult && bulkConsentLines(bulkResult).length > 0 ? (
              <div
                role="status"
                className="mt-4 rounded-[10px] bg-nevo-violet/[0.18] px-4 py-3 text-[13.5px] leading-[1.55] text-nevo-navy"
              >
                {bulkConsentLines(bulkResult).map((line) => (
                  <p key={line} className="m-0">
                    {line}
                  </p>
                ))}
                {/* D07's way to the ones without an email (backlog 62). */}
                {bulkResult.noEmail > 0 && missingEmail.size > 0 && !missingEmailOnly ? (
                  <button
                    type="button"
                    onClick={() => setMissingEmailOnly(true)}
                    className="mt-1 cursor-pointer text-[13.5px] font-semibold text-nevo-navy underline-offset-2 hover:underline"
                  >
                    View students missing an email address
                  </button>
                ) : null}
              </div>
            ) : null}

            {/*
              * NEVER A NAME SQUEEZED TO ONE LETTER (24 Nov QA). At 768 the fixed
              * consent, status and action tracks left the name about 40px, so
              * every row read "A", "C", "T". Each track now has a floor and the
              * table keeps 980px since D07's Parent / guardian column (L48) -
              * the full width of the card at a desktop, and scrolled sideways
              * inside the card on a narrower screen, never squeezed.
              */}
            <div className={cn(CARD, "mt-[18px] overflow-x-auto")}>
              {/* Four tracks, matching the rows. Consent sits BEFORE status
                  deliberately: it is the question D07 exists to answer, and the
                  two are easy to conflate when read side by side. */}
              <div
                className={cn(
                  "grid min-w-[980px] gap-4 border-b border-nevo-near-black/8 bg-nevo-near-black/[0.03] px-6 py-[13px] text-[11.5px] font-semibold uppercase tracking-[0.05em] text-nevo-near-black/50",
                  maySend
                    ? "grid-cols-[20px_minmax(180px,1.5fr)_minmax(88px,0.9fr)_minmax(96px,1fr)_minmax(120px,1fr)_112px_112px_136px]"
                    : "grid-cols-[minmax(180px,1.5fr)_minmax(88px,0.9fr)_minmax(96px,1fr)_minmax(120px,1fr)_112px_112px_136px]",
                )}
              >
                {maySend ? (
                  <span className="flex items-center">
                    {/* D07's select-all: the visible rows that can still be
                        asked, never a responded one. */}
                    <input
                      type="checkbox"
                      aria-label="Select every student who can be sent a request"
                      checked={allChosen}
                      ref={(el) => {
                        if (el) el.indeterminate = chosen.length > 0 && !allChosen;
                      }}
                      disabled={selectable.length === 0 || bulkBusy}
                      onChange={() =>
                        setSelected(allChosen ? new Set() : new Set(selectable.map((s) => s.id)))
                      }
                      className="size-4 cursor-pointer accent-nevo-navy disabled:cursor-not-allowed"
                    />
                  </span>
                ) : null}
                <span>Student</span>
                {/* D07's column, on the read since 8 Oct. Both words, as SCRUM-208
                    rules for this label everywhere, without exception. */}
                <span>Student ID / Admission Number</span>
                <span>Class</span>
                {/* D07's column (L48, 25 Nov: "they may show"), names only:
                    the read sends no guardian's email (S19). */}
                <span>Parent / guardian</span>
                <span>Consent</span>
                <span>Status</span>
                <span className="sr-only">Consent request</span>
              </div>

              {visible.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  {/* D07's words when the search is the only filter (30 Nov
                      audit, AO-054); with a class, consent or other filter
                      on too, "your search" wouldn't be the whole reason. */}
                  <p className="m-0 text-sm text-nevo-near-black/62">
                    {search.trim() && !classId && !consent && !includeInactive && !missingEmailOnly
                      ? "No students match your search."
                      : "No students match that."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setClassId("");
                      setConsent("");
                      setIncludeInactive(false);
                      setMissingEmailOnly(false);
                    }}
                    className="mt-3 cursor-pointer text-sm font-semibold text-nevo-navy hover:opacity-75"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                visible.map((s, i) => {
                  const cls = classOf[s.id]
                    ? classById.get(classOf[s.id])
                    : undefined;
                  // Three states, not two - an invited child is not a
                  // deactivated one. See ./status.
                  const st = studentStatus(s.status);
                  const deactivated = st === "deactivated";
                  return (
                    /*
                     * A CONTAINER, not one big button, so D07's "Send
                     * request" can be a real sibling. Nesting it inside the
                     * row button would be invalid HTML and its click would
                     * open the student instead of sending anything.
                     *
                     * The button keeps the first four cells and takes its
                     * tracks from the parent through `grid-cols-subgrid`, so
                     * the columns still line up with the header and the row
                     * click still opens the record from anywhere in them.
                     */
                    <div
                      key={s.id}
                      className={cn(
                        "grid min-w-[980px] items-center gap-4 transition-colors hover:bg-nevo-navy/[0.03]",
                        maySend
                          ? "grid-cols-[20px_minmax(180px,1.5fr)_minmax(88px,0.9fr)_minmax(96px,1fr)_minmax(120px,1fr)_112px_112px_136px] pl-6"
                          : "grid-cols-[minmax(180px,1.5fr)_minmax(88px,0.9fr)_minmax(96px,1fr)_minmax(120px,1fr)_112px_112px_136px]",
                        i < visible.length - 1 && ROW_DIVIDER,
                      )}
                    >
                      {maySend ? (
                        <span className="flex items-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${s.name}`}
                            checked={askable(s) && selected.has(s.id)}
                            disabled={!askable(s) || bulkBusy}
                            onChange={() => toggle(s.id)}
                            className="size-4 cursor-pointer accent-nevo-navy disabled:cursor-not-allowed disabled:opacity-35"
                          />
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => router.push(`/admin/students/${s.id}`)}
                        className={cn(
                          "col-span-6 grid cursor-pointer grid-cols-subgrid items-center gap-4 py-[15px] text-left",
                          !maySend && "pl-6",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <ChildAvatar look={lookOfChild(s)} size={34} />
                          <span className="min-w-0">
                            <span className="block truncate text-[15px] font-semibold text-nevo-near-black">
                              {s.name}
                            </span>
                            {s.loginIdentifier ? (
                              <span className="block truncate text-[13px] text-nevo-near-black/60">
                                {s.loginIdentifier}
                              </span>
                            ) : null}
                            {dobDiffers.has(s.id) ? (
                              // The row is a button, so D07's inline "Check
                              // your record" can't sit in it: the row opens the
                              // student, whose page links to the checks, and
                              // the header links there directly.
                              <span className="mt-0.5 block text-[12.5px] leading-[1.45] text-nevo-navy">
                                Parent gave a different date of birth.
                              </span>
                            ) : null}
                          </span>
                        </span>
                        <span className="min-w-0 truncate text-sm text-nevo-near-black/72 tabular-nums">
                          {s.admissionNumber?.trim() ?? ""}
                        </span>
                        <span className="min-w-0 truncate text-sm text-nevo-near-black/66">
                          {cls ? (
                            <>
                              {cls.name}
                              {yearGroupLabel(cls.yearGroup) ? (
                                <span className="text-nevo-near-black/45">
                                  {" "}
                                  · {yearGroupLabel(cls.yearGroup)}
                                </span>
                              ) : null}
                            </>
                          ) : classReads === "pending" ? (
                            <span
                              aria-hidden="true"
                              className="block h-3.5 w-20 rounded bg-nevo-near-black/[0.07]"
                            />
                          ) : classReads === "partial" ? (
                            // A read failed: this cell is unknown, not empty.
                            <span
                              className="text-nevo-near-black/40"
                              title="We couldn't read every class just now"
                            >
                              &mdash;
                            </span>
                          ) : (
                            // Every read answered and none has this child:
                            // not in any active class (archived classes are
                            // not listed).
                            <span className="text-nevo-near-black/45">No active class</span>
                          )}
                        </span>
                        {/* The child's guardians by name (L48), as the
                            school has them; nothing where it has none. */}
                        <span className="min-w-0 truncate text-sm font-semibold text-nevo-near-black">
                          {(s.guardianNames ?? []).map((n) => n.trim()).filter(Boolean).join(", ")}
                        </span>
                        <span className="flex flex-col items-start gap-1">
                          <ConsentPill consent={s.consent} />
                          {consentDateLine(s.consent) ? (
                            <span className="text-[12px] text-nevo-near-black/50">
                              {consentDateLine(s.consent)}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex">
                          {/* A held child is ON HOLD here as on their page -
                              not "Active". And with the held list unread, an
                              active child gets no pill at all. */}
                          {!deactivated && !holdsRead ? null : (
                            <span
                              className={cn(
                                "inline-flex flex-none items-center rounded-full px-3 py-1 text-[12.5px] font-semibold text-nevo-navy",
                                deactivated
                                  ? "bg-nevo-near-black/[0.07] text-nevo-near-black/60"
                                  : dobNotes.has(s.id) || st === "invited"
                                    ? "bg-nevo-violet/24"
                                    : "bg-nevo-navy/12",
                              )}
                            >
                              {!deactivated && dobNotes.has(s.id) ? "On hold" : statusLabel(s.status)}
                            </span>
                          )}
                        </span>
                      </button>
                      <span className="flex justify-end pr-6">
                        {maySend && mayRequestConsent(s.consent) ? (
                          <button
                            type="button"
                            onClick={() => sendConsent(s.id)}
                            disabled={consentStateFor(s.id).kind === "sending"}
                            className="cursor-pointer text-[13px] font-semibold text-nevo-navy transition-opacity hover:opacity-75 disabled:cursor-wait disabled:opacity-55"
                          >
                            {consentStateFor(s.id).kind === "sending"
                              ? "Sending…"
                              : consentStateFor(s.id).kind === "done"
                                ? /* 202 is "queued", not "delivered" - the
                                     line below says which it was. */
                                  "Requested"
                                : "Send request"}
                          </button>
                        ) : null}
                      </span>
                      {consentRequestLine(consentStateFor(s.id), s.name) &&
                      consentStateFor(s.id).kind !== "sending" ? (
                        <p
                          role="status"
                          className="col-span-full m-0 px-6 pb-3 text-[13px] leading-[1.5] text-nevo-near-black/62"
                        >
                          {consentRequestLine(consentStateFor(s.id), s.name)}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            {/* D07's selection bar: what is ticked, a way to clear it, and the
                send - then the progress, so a long send is visibly moving. */}
            {chosen.length > 0 || bulkProgress ? (
              <div className="sticky bottom-4 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-nevo-navy px-5 py-3 text-nevo-cream shadow-[0_8px_28px_rgba(0,0,0,0.24)]">
                {bulkProgress ? (
                  <span role="status" className="text-[14px] font-semibold">
                    {`Sending ${bulkProgress.done} of ${bulkProgress.total}…`}
                  </span>
                ) : (
                  <>
                    <span className="text-[14px] font-semibold">{`${chosen.length} selected`}</span>
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelected(new Set())}
                        className="cursor-pointer rounded-lg px-3.5 py-2 text-[13.5px] font-semibold text-nevo-cream/85 transition-colors hover:bg-nevo-cream/10"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingBulk(true)}
                        className="cursor-pointer rounded-lg bg-nevo-cream px-4 py-2 text-[13.5px] font-semibold text-nevo-navy transition-[filter] hover:brightness-95"
                      >
                        Send consent invitations
                      </button>
                    </span>
                  </>
                )}
              </div>
            ) : null}

            {confirmingBulk ? (
              <Modal
                title={`Send consent invitations to ${chosen.length} ${chosen.length === 1 ? "parent" : "parents"}?`}
                onClose={() => setConfirmingBulk(false)}
                footer={
                  <>
                    <button type="button" onClick={() => setConfirmingBulk(false)} className={GHOST_BTN}>
                      Cancel
                    </button>
                    <button type="button" onClick={sendChosen} className={PRIMARY_BTN}>
                      Send
                    </button>
                  </>
                }
              >
                <p className="m-0 text-[14.5px] leading-[1.6] text-nevo-near-black/72">
                  Each parent will receive a secure link to review and confirm
                  consent for their child.
                </p>
              </Modal>
            ) : null}

            {/*
              * D07's footer line, and SCRUM-40 says to keep it by name: "Keep
              * this: it is where admins learn how parent accounts come into
              * being." It was missing entirely, so the one place the product
              * explains where a parent account comes from said nothing.
              *
              * The count is of what is on screen against what came back, so
              * it stays true under every filter above it.
              */}
            <p className="m-0 mt-3 text-[12.5px] leading-[1.5] text-nevo-near-black/55">
              {`Showing ${visible.length} of ${students.length} · a parent account is created automatically once consent is confirmed.`}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * One of D25's tallies: a figure over its plain label. Navy, never an alarm
 * colour - "outstanding" states a position, it doesn't accuse.
 */
function Tally({ n, label }: { n: string; label: string }) {
  return (
    <div className={cn(CARD, "min-w-[140px] flex-[1_1_140px] px-[18px] py-3.5")}>
      <div className="text-[20px] leading-tight font-semibold tracking-[-0.01em] text-nevo-navy">
        {n}
      </div>
      <div className="mt-1 text-[12.5px] text-nevo-near-black/58">{label}</div>
    </div>
  );
}

function EmptyState({ onEnrol, paused }: { onEnrol: () => void; paused: boolean }) {
  return (
    /*
     * Same definite height as the Classes and Teachers empty states: `flex-1`
     * is inert here too, so this centred inside its own content box and sat
     * directly under the heading. Three files, one defect.
     */
    <div className="flex min-h-[52vh] flex-1 flex-col items-center justify-center py-16 text-center">
      <div className="max-w-[440px]">
        <Image
          src="/illustrations/empty-admin-students.png"
          alt=""
          width={320}
          height={200}
          className="mx-auto mb-3 h-[200px] w-auto object-contain"
          priority
        />
        {/*
          D07's title, and Lydia's line under it (L37, 25 Nov). D07's own -
          "Consent requests come after - nothing goes out to families until
          you're ready." - promised what doesn't hold for a child added
          mid-term: SCRUM-156 sends consent requests at activation.
        */}
        <h3 className="m-0 text-xl font-semibold text-nevo-near-black">
          No students enrolled yet
        </h3>
        <p className="mt-2.5 text-[15px] leading-[1.6] text-nevo-near-black/64">
          Add your students here. Consent requests go to families when your
          school is active.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={onEnrol} disabled={paused} className={PRIMARY_BTN}>
            <PlusIcon />
            Add a student
          </button>
          {/*
            * WAS "Import from SSO", pointing at the IT surface - which came
            * off the sidebar on 24 Sep because provider sign-in is deferred.
            * The same stale link the Classes empty state carried, fixed there
            * in the D05 tidy-up and missed here. D07 draws "Import a roster".
            */}
          <Link href="/admin/roster" className={GHOST_BTN}>
            Import a roster
          </Link>
        </div>
      </div>
    </div>
  );
}
