"use client";

import { NevoSelect } from "@/components/shared/NevoSelect";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { classesApi, type AdminClass } from "@/lib/api/classes";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { onboardingApi, type AdditionQuote } from "@/lib/api/onboarding";
import { consentsApi } from "@/lib/api/consents";
import { studentsApi, type AdminStudentDetail } from "@/lib/api/students";
import { useStillHere } from "@/hooks/useStillHere";
import { formatMoney, formatVatRate } from "@/lib/money";
import { cn } from "@/lib/utils";
import { billingCurrency } from "../Roster/activation";
import { ReadFailed } from "../ReadFailed";
import { isEmail, refusal } from "./useConsentRequests";
import { CANNOT_SEND_LINE, useMaySendConsent } from "./consentRole";
import {
  FailureLine,
  GHOST_BTN,
  PRIMARY_BTN,
  Sheet,
  Spinner,
} from "../Roster/primitives";

/**
 * D24b OB-06, "Add a student" - one child joining mid-term, with what they
 * cost shown before the school confirms.
 *
 * ============================================================================
 * THE FRAME PROMISES A CHARGE AND NOTHING CHARGES.
 *
 * D24b draws *"Charged now ₦59,125"* and a button reading *"Add Zainab &
 * charge ₦59,125"*. Backend, 25 Sep: enrolling has no billing side effect at
 * all, and there is no charge endpoint for an addition. The scheduled invoice
 * run counts whoever is active when it runs, so an addition reaches a school
 * as a BIGGER NEXT INVOICE - not a charge of its own, and not a separate line.
 *
 * So the word "charge" does not appear, and "charged now" does not appear. The
 * button says what will actually happen, in backend's suggested words: *"Add
 * Zainab - ₦59,125 on your next invoice."* A school reading "& charge" would
 * reasonably believe money had left the account.
 *
 * NOT PRORATED, EITHER. The quote is the full per-student rate for a whole
 * term, not the weeks left in this one. The frame's own footnote is right
 * about that - *"no reduction for weeks already passed"* - so it stays.
 *
 * ============================================================================
 * THREE DELIBERATE DIFFERENCES FROM THE FRAME:
 *
 * - **Two name fields, not one "Full name".** The enrol body takes `firstName`
 *   and `lastName` separately. Splitting one field would be guessing where a
 *   Nigerian name divides, and a school would find the wrong half in the
 *   surname column.
 * - ~~**No parent email.** Backend asked for it to be held: the parent record
 *   needs a name as well, and creating one while consent is frozen would mean
 *   storing a parent's address and never sending the request it exists for.~~
 *   BACK, as name and email together - the way design said it would return.
 *   Consent is a gate now, so a student added here with nobody on record
 *   could never start. It is optional (a school may not have it to hand) and
 *   it is NOT sent on the enrol body: it goes through the consent request,
 *   which creates the guardian AND sends them the request, so an address is
 *   never stored with nothing sent - the objection that held it back.
 * - **Date of birth is optional.** Refusing an enrolment over a missing date
 *   would keep a child out of lessons. The server refuses a future date; this
 *   sheet does not second-guess the clock to do that first.
 */

const LABEL = "mb-[7px] block text-[12.5px] font-semibold text-nevo-near-black/60";
const FIELD =
  "h-[50px] w-full rounded-[10px] border-[1.5px] border-nevo-near-black/16 bg-nevo-cream px-[15px] text-[15px] text-nevo-near-black outline-none transition-colors focus:border-nevo-navy";

/**
 * `guardian_failed`: the student WAS added, but sending to their guardian
 * failed. Not "failed" - "Nothing has been added" would be false, and a retry
 * of the whole sheet would enrol the child twice.
 */
type Phase = "idle" | "saving" | "failed" | "guardian_failed" | "added";

export function AddStudentSheet({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (studentId: string) => void;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [admissionNumber, setAdmissionNumber] = useState("");
  /** The ID backend said is taken, and its words - cleared once it is edited. */
  const [taken, setTaken] = useState<{ id: string; note: string } | null>(null);
  const [classId, setClassId] = useState("");
  const [dob, setDob] = useState("");
  const [classes, setClasses] = useState<AdminClass[]>([]);
  /**
   * The class read failed - which is not "this school has no classes"
   * (backlog 39). It used to be swallowed into an empty list, so the Class
   * select sat empty with no word on why, and the admin couldn't add anyone.
   */
  const [classesFailed, setClassesFailed] = useState(false);
  /** Bumped by Try again, to read the classes again. */
  const [classesAttempt, setClassesAttempt] = useState(0);
  const [quote, setQuote] = useState<AdditionQuote | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [failNote, setFailNote] = useState<string | null>(null);
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  /** The student created before the guardian step failed, to point at. */
  const [addedId, setAddedId] = useState<string | null>(null);
  /** Sending needs roster or SENCo access - see `consentRole`. */
  const maySend = useMaySendConsent();
  /** The server's words when it refused because this parent already said no. */
  const [refusedNote, setRefusedNote] = useState<string | null>(null);
  /** The new student as the server now has them - D24b OB-06's added state. */
  const [added, setAdded] = useState<AdminStudentDetail | null>(null);
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  useEffect(() => {
    classesApi
      .list()
      .then((list) => {
        if (!mounted.current) return;
        setClasses(list);
        setClassesFailed(false);
      })
      .catch(() => {
        if (mounted.current) setClassesFailed(true);
      });
  }, [classesAttempt, mounted]);

  useEffect(() => {
    /*
     * ONE STUDENT, QUOTED ONCE. What one child costs does not depend on which
     * child, so this is asked on open rather than on every keystroke - and the
     * contract is explicit that a school asks for the price *"before it asks
     * for the people"*.
     */
    onboardingApi
      .quoteAddition({ students: 1 })
      .then((v) => {
        if (mounted.current) setQuote(v);
      })
      .catch(() => {
        if (mounted.current) setQuoteFailed(true);
      });
  }, [mounted]);

  const currency = billingCurrency(quote?.currency);
  const total = useMemo(
    () => (quote && currency ? formatMoney(quote.totalWithVat, currency) : null),
    [quote, currency],
  );

  /*
   * THE EMAIL IS WHAT MATTERS; THE NAME IS OPTIONAL (backend, 1 Oct). The
   * parent gives their own name at consent, and a blank one reads "Parent or
   * guardian" on their screen. So a name with no email holds the button, and
   * an email with no name does not. An admin who cannot send is asked for the
   * email alone - enrolment records it and has nowhere to keep a name.
   */
  const gName = maySend ? guardianName.trim() : "";
  const gEmail = guardianEmail.trim();
  const guardianGiven = gName.length > 0 || gEmail.length > 0;
  const guardianOk = !guardianGiven || isEmail(gEmail);

  const admission = admissionNumber.trim();
  const admissionTaken = taken !== null && taken.id === admission;

  const canSave =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    admission.length > 0 &&
    !admissionTaken &&
    classId.length > 0 &&
    guardianOk &&
    phase !== "saving";

  const submit = () => {
    if (!canSave) return;
    setPhase("saving");
    setFailNote(null);
    studentsApi
      .enroll({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        classId,
        admissionNumber: admission,
        // Empty is absent, not "": a blank optional field is no answer.
        dateOfBirth: dob || null,
        /*
         * THE GUARDIAN GOES ON THE RECORD WITH THE CHILD, not only on the
         * request after it. Two calls, so a dropped second one used to leave
         * a child with nobody on record; now it leaves a guardian on record
         * and a "Not sent" pill on the roster, which a school can see and fix.
         */
        parentEmail: guardianGiven ? gEmail : null,
      })
      .then((created) => {
        if (!guardianGiven || !maySend) {
          showAdded(created.id);
          return;
        }
        return consentsApi
          .addGuardian(created.id, { name: gName, email: gEmail })
          .then(
            () => showAdded(created.id),
            (err: unknown) => {
              setAddedId(created.id);
              setRefusedNote(refusal(err)?.message ?? null);
              setPhase("guardian_failed");
            },
          );
      })
      .catch((err: unknown) => {
        /*
         * A TAKEN ID IS A FIELD TO FIX, not a save to retry. Said beside the
         * field, in backend's words, and nothing else the school typed is lost.
         */
        if (err instanceof ApiError && apiErrorCode(err.detail) === "admission_number_in_use") {
          setTaken({
            id: admission,
            note: apiErrorMessage(err.detail) ?? "Another student at your school already has this Student ID.",
          });
          setPhase("idle");
          return;
        }
        /*
         * THE SERVER'S REASON WHEN IT GAVE ONE. A future date of birth is
         * refused with a 422, and "That didn't save" over a date the school
         * can fix in two seconds would leave them guessing which field.
         */
        setFailNote(err instanceof ApiError ? apiErrorMessage(err.detail) : null);
        setPhase("failed");
      });
  };

  /*
   * D24b OB-06, "Added, waiting on consent" (30 Nov audit, AO-039), REDUCED:
   * no price panel (ahead of the server) and no "added by you today" (S31).
   * The added state is read back from the server rather than assumed, because
   * what it says depends on it:
   *  - "{first}'s account is active from now" ONLY when the read says active.
   *    Enrolment makes a child active only while the school has no unpaid
   *    invoice past its due date (`covered_by_a_current_invoice`, Lydia 7 Nov);
   *    otherwise INVITED, and the line would be untrue - so it isn't drawn.
   *  - "waits on consent" and the Consent row only while the request is out
   *    (`pending`).
   * The frame's pronouns are the child's name, as everywhere. Its "Resend the
   * request" is not drawn: Lydia dropped it for the one reminder on the
   * student's page (L72), which "Go to {first}'s page" reaches.
   * If the read fails, the sheet closes as it always did.
   */
  const showAdded = (id: string) => {
    studentsApi.get(id).then(
      (detail) => {
        if (!mounted.current) return;
        setAddedId(id);
        setAdded(detail);
        setPhase("added");
      },
      () => {
        if (mounted.current) onAdded(id);
      },
    );
  };

  const first = firstName.trim();
  const onRoster = phase === "added" && added && addedId ? added : null;
  const consentOut = onRoster?.consent?.status === "pending";
  const addedLine = onRoster
    ? [
        onRoster.status === "active" ? `${first}’s account is active from now.` : null,
        consentOut ? `${first}’s first lesson waits on ${first}’s parent’s consent.` : null,
      ]
        .filter(Boolean)
        .join(" ") || null
    : null;

  return (
    <Sheet
      busy={phase === "saving"}
      title={onRoster ? `${first} is on the roster.` : "Add a student"}
      // D24b as redrawn in 1397ec4 (Lydia's item 9): no card is ever charged.
      subtitle={
        onRoster
          ? addedLine
          : "One student joining your school now. Adding them never charges a card - Nevo bills by invoice. You'll see what it adds before you confirm."
      }
      onClose={onRoster && addedId ? () => onAdded(addedId) : onClose}
      footer={
        onRoster && addedId ? (
          <>
            <Link href={`/admin/students/${addedId}`} className={cn(PRIMARY_BTN, "flex-1 justify-center")}>
              Go to {first}&rsquo;s page
            </Link>
            <button type="button" onClick={() => onAdded(addedId)} className={GHOST_BTN}>
              Close
            </button>
          </>
        ) : phase === "saving" ? (
          <div className="flex flex-1 items-center justify-center gap-2.5 py-3">
            <Spinner />
            <span className="text-sm text-nevo-near-black/60">
              Adding the student&hellip;
            </span>
          </div>
        ) : phase === "guardian_failed" && addedId ? (
          <>
            <FailureLine>
              {/* A refusal is not a failure to retry: this parent said no, and
                  Nevo does not ask them again. Backend's own words. */}
              {refusedNote
                ? `${first} is added and ${gEmail} is on their record. ${refusedNote}`
                : `${first} is added and ${gEmail} is on their record, but the request to ${gName || gEmail} didn’t go. You can send it from ${first}’s page.`}
            </FailureLine>
            <Link href={`/admin/students/${addedId}`} className={cn(PRIMARY_BTN, "flex-1 justify-center")}>
              Go to {first}&rsquo;s page
            </Link>
            <button type="button" onClick={() => onAdded(addedId)} className={GHOST_BTN}>
              Close
            </button>
          </>
        ) : (
          <>
            {phase === "failed" ? (
              <FailureLine>
                {failNote ??
                  "That didn’t save. Nothing has been added, and what you typed is still here."}
              </FailureLine>
            ) : null}
            <button
              type="button"
              onClick={submit}
              disabled={!canSave}
              className={cn(PRIMARY_BTN, "flex-1 justify-center")}
            >
              {/*
                * D24b's button (1397ec4): "Add Zainab to the roster" - what
                * happens now - with the amount in the panel above, never on
                * the button and never "& charge". It works without a quote,
                * because adding charges nothing.
                */}
              {first ? `Add ${first} to the roster` : "Add to the roster"}
            </button>
            <button type="button" onClick={onClose} className={GHOST_BTN}>
              Cancel
            </button>
          </>
        )
      }
    >
      {onRoster ? (
        <OnRoster
          student={onRoster}
          first={first}
          className={classes.find((c) => c.id === classId)?.name ?? null}
          admission={admission}
          parent={consentOut ? gName || gEmail || null : null}
        />
      ) : (
      <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="student-first" className={LABEL}>
            First name
          </label>
          <input
            id="student-first"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            autoComplete="off"
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="student-last" className={LABEL}>
            Surname
          </label>
          <input
            id="student-last"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            autoComplete="off"
            className={FIELD}
          />
        </div>
      </div>

      <div>
        <label htmlFor="student-admission" className={LABEL}>
          Student ID / Admission Number
        </label>
        <input
          id="student-admission"
          value={admissionNumber}
          onChange={(e) => setAdmissionNumber(e.target.value)}
          autoComplete="off"
          aria-invalid={admissionTaken || undefined}
          aria-describedby={admissionTaken ? "student-admission-taken" : undefined}
          className={FIELD}
        />
        {admissionTaken ? (
          <p id="student-admission-taken" className="m-0 mt-2 text-[12.5px] text-nevo-near-black/60">
            {taken.note}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="student-class" className={LABEL}>
          Class
        </label>
        <NevoSelect
          id="student-class"
          value={classId}
          onValueChange={setClassId}
          placeholder="Choose a class"
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
          triggerClassName={FIELD}
        />
        {classesFailed ? (
          <ReadFailed
            className="mt-2"
            what="your school's classes"
            onRetry={() => setClassesAttempt((a) => a + 1)}
          />
        ) : null}
      </div>

      <div>
        <label htmlFor="student-dob" className={LABEL}>
          Date of birth <span className="font-normal">(optional)</span>
        </label>
        <input
          id="student-dob"
          type="date"
          value={dob}
          onChange={(e) => setDob(e.target.value)}
          className={FIELD}
        />
      </div>

      <div>
        <p className="m-0 text-[14px] font-semibold text-nevo-near-black">
          Parent or guardian <span className="font-normal text-nevo-near-black/55">(optional)</span>
        </p>
        <p className="m-0 mt-1 text-[12.5px] leading-[1.5] text-nevo-near-black/55">
          {first || "They"}{" "}can&rsquo;t start until a parent or guardian gives
          permission.{" "}
          {maySend
            ? `Add one now and we’ll send them the request, or add one later from ${first ? `${first}’s` : "the student’s"} page.`
            : `Add their email and it stays on the record. ${CANNOT_SEND_LINE}`}
        </p>
        <div className={cn("mt-3 grid gap-4", maySend && "sm:grid-cols-2")}>
          {maySend ? (
            <div>
              <label htmlFor="guardian-name" className={LABEL}>
                Their name <span className="font-normal text-nevo-near-black/45">(optional)</span>
              </label>
              <input
                id="guardian-name"
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                autoComplete="off"
                className={FIELD}
              />
            </div>
          ) : null}
          <div>
            <label htmlFor="guardian-email" className={LABEL}>
              Their email
            </label>
            <input
              id="guardian-email"
              type="email"
              value={guardianEmail}
              onChange={(e) => setGuardianEmail(e.target.value)}
              autoComplete="off"
              className={FIELD}
            />
          </div>
        </div>
        {guardianGiven && !guardianOk ? (
          <p className="m-0 mt-2 text-[12.5px] text-nevo-near-black/60">
            Add a working email for them, or leave this empty.
          </p>
        ) : null}
      </div>

      <CostPanel quote={quote} failed={quoteFailed} total={total} first={first} />
      </>
      )}
    </Sheet>
  );
}

/**
 * What this addition adds to the next invoice.
 *
 * Every figure is the server's - rate, subtotal, VAT and total all arrive
 * pre-computed and rounded from the same pricing function as the billing
 * sheet. Nothing here multiplies, adds or applies a rate.
 */
function CostPanel({
  quote,
  failed,
  total,
  first,
}: {
  quote: AdditionQuote | null;
  failed: boolean;
  total: string | null;
  /** The name typed so far, for "{first} joins the roster now." */
  first: string;
}) {
  const currency = billingCurrency(quote?.currency);

  if (failed || (quote && !currency)) {
    /*
     * No figure rather than a guessed one. Adding still works - it charges
     * nothing - and the next invoice will state what it costs; this panel just
     * cannot say so in advance.
     */
    return (
      <p className="m-0 rounded-[10px] bg-nevo-violet/[0.14] px-4 py-3.5 text-[13.5px] leading-[1.55] text-nevo-navy">
        We couldn&rsquo;t load the cost just now. Adding a student adds them to
        your next invoice &ndash; nothing is taken today.
      </p>
    );
  }

  if (!quote || !currency) {
    return <div className="h-[132px] animate-pulse rounded-[10px] bg-nevo-near-black/[0.04]" />;
  }

  const money = (v: string) => formatMoney(v, currency);
  const vat = formatVatRate(quote.vatRate);

  return (
    <div className="rounded-[10px] border border-nevo-near-black/10 px-4 py-3.5">
      <p className="m-0 text-[12.5px] font-semibold tracking-[0.04em] text-nevo-near-black/50 uppercase">
        {/*
          * The term, when the school has configured one. Null is a real answer
          * - there is genuinely no term to name - and an invented one on a
          * price is worse than none.
          */}
        {quote.appliesTo ? `Joins in ${quote.appliesTo}` : "Cost"}
      </p>
      <dl className="m-0 mt-2.5 space-y-1.5 text-[14px]">
        {/* "term price": the quote is the full per-student rate - what one
            student costs for a whole term (the route's own docstring). */}
        <Line label={`1 student × ${money(quote.perStudentRate)} term price`} value={money(quote.totalBeforeVat)} />
        <Line label={vat ? `VAT at ${vat}` : "VAT"} value={money(quote.vatAmount)} />
        {/* "Total", not D24b's "Added to your invoice": adding a student
            creates no invoice line (enrolment has no billing side effect), and
            the next invoice is the whole-school one for the NEXT period,
            which counts them. A label saying it was added would be untrue
            (Lydia, 4 Nov; the hub's check, 6 Nov). */}
        <Line label="Total" value={total ?? money(quote.totalWithVat)} strong />
      </dl>
      <p className="m-0 mt-3 text-[12.5px] leading-[1.55] text-nevo-near-black/55">
        {/*
          * NO "CHARGE" ANYWHERE, INCLUDING NEGATED. "Nothing is charged now" is
          * true and reassuring, but the test that guards this screen bans the
          * word outright - a regex clever enough to allow the negation is
          * clever enough to let "Charged now £X" back in when somebody edits
          * the "Nothing" out. So the sentence says when instead of what not.
          */}
        {/*
          * D24b's line, reduced to its true part (6 Nov). "The full term price
          * goes on your next invoice, with no reduction for weeks already
          * passed" read as billing THIS term - but nothing bills the rest of
          * this term: the next invoice is the next period's, counting the
          * student then. "...and becomes active once that invoice is paid"
          * isn't reliable either (first sign-in activates; raised to Teslim).
          * What is true is that they're on the roster now.
          */}
        {first ? `${first} joins the roster now.` : null}
      </p>
    </div>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn("text-nevo-near-black/62", strong && "font-semibold text-nevo-near-black")}>
        {label}
      </dt>
      <dd className={cn("m-0 text-nevo-near-black", strong && "text-[15.5px] font-semibold")}>
        {value}
      </dd>
    </div>
  );
}

/**
 * D24b OB-06's added card and "Before {first}'s first lesson" rows, from the
 * server's read of the new student. A row whose fact the read doesn't give is
 * not drawn.
 */
function OnRoster({
  student,
  first,
  className,
  admission,
  parent,
}: {
  student: AdminStudentDetail;
  first: string;
  className: string | null;
  admission: string;
  /** Who the consent request went to, while it is out; null draws no row. */
  parent: string | null;
}) {
  const full = [student.firstName, student.lastName].filter(Boolean).join(" ") || first;
  const meta = [className, admission || null].filter(Boolean).join(" · ");
  return (
    <div data-on-roster>
      <div className="rounded-[14px] bg-nevo-cream-elevated px-5 py-4 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        <div className="text-base font-semibold text-nevo-near-black">{full}</div>
        {meta ? <div className="mt-0.5 text-[13.5px] text-nevo-near-black/62">{meta}</div> : null}
      </div>
      <p className="m-0 mt-6 text-[12.5px] font-semibold tracking-[0.04em] text-nevo-near-black/50 uppercase">
        Before {first}&rsquo;s first lesson
      </p>
      <dl className="m-0 mt-2.5 divide-y divide-nevo-near-black/8 rounded-[14px] bg-nevo-cream-elevated px-5 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
        {parent ? (
          <div className="py-3.5">
            <dt className="text-[14px] font-semibold text-nevo-near-black">Consent</dt>
            <dd className="m-0 mt-0.5 text-[13.5px] text-nevo-near-black/62">
              Waiting on {parent}, {first}&rsquo;s parent
            </dd>
          </div>
        ) : null}
        <div className="py-3.5">
          <dt className="text-[14px] font-semibold text-nevo-near-black">{first}&rsquo;s own set-up</dt>
          <dd className="m-0 mt-0.5 text-[13.5px] text-nevo-near-black/62">
            {student.firstUse
              ? `Begins the first time ${first} signs in`
              : `Finished, on ${first}’s first sign-in`}
          </dd>
        </div>
      </dl>
    </div>
  );
}
