"use client";

import { useState } from "react";
import { useSetupGate } from "@/hooks";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import { studentsApi } from "@/lib/api/students";
import { cn } from "@/lib/utils";
import { PRIMARY_BTN } from "../Roster/primitives";
import { isEmail } from "./useConsentRequests";

/**
 * D07d, ADD A GUARDIAN (T18, backend b29c070), from D07b's "Add another
 * guardian": a further adult on a child who already has one, with their own
 * parent account. It asks nobody to consent and records no consent, so it
 * never stands in for one - and the guardian added can't withdraw the child.
 *
 * D07d's words, the child and the guardian NAMED where it says "her", "him"
 * and "his" (Lydia, 14 Oct: "Naming the child rather than saying 'she' is
 * right" - nothing stores how anyone is referred to). Its two notes: one for
 * a child whose consent is confirmed (G1), one while it is still to come (G3).
 * A child whose consent was withdrawn gets neither, as neither is true.
 *
 * A child with nobody on record is not this form: their first guardian is the
 * one asked for consent (`AddGuardianForm`).
 */
export function AnotherGuardianForm({
  studentId,
  childFirstName,
  consent,
  onAdded,
  onCancel,
}: {
  studentId: string;
  childFirstName: string;
  /** Which of D07d's notes is true: "confirmed" (G1), "awaiting" (G3), or neither. */
  consent: "confirmed" | "awaiting" | "other";
  onAdded: () => void;
  onCancel: () => void;
}) {
  const { writesPaused, note: pausedNote } = useSetupGate();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = Boolean(firstName.trim()) && Boolean(lastName.trim()) && isEmail(email) && !sending && !writesPaused;
  const child = childFirstName;
  const guardian = firstName.trim() || "this guardian";
  const note =
    consent === "confirmed"
      ? `This gives ${guardian} a parent account linked to ${child}. It doesn\u2019t ask anyone to consent again, and ${guardian} can\u2019t withdraw ${child} - only the consenting parent can.`
      : consent === "awaiting"
        ? `${child}\u2019s consent isn\u2019t confirmed yet, so ${child} isn\u2019t active. Adding ${guardian} links ${guardian}\u2019s parent account now; it doesn\u2019t ask ${guardian} to consent and it doesn\u2019t stand in for the consent still needed from ${child}\u2019s consenting parent.`
        : null;

  const submit = () => {
    if (!ready) return;
    setSending(true);
    setError(null);
    studentsApi
      .linkGuardian(studentId, { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() })
      .then(() => onAdded())
      .catch((err: unknown) => {
        const detail = err instanceof ApiError ? err.detail : undefined;
        const code = apiErrorCode(detail);
        // The server's own sentence for what it refused; ours otherwise.
        const known =
          code === "guardian_already_linked" || code === "parent_account_conflict" || code === "invalid_parent_contact";
        setError((known ? apiErrorMessage(detail) : null) ?? "That didn\u2019t save, so nothing has changed.");
      })
      .finally(() => setSending(false));
  };

  const field =
    "mt-[7px] h-12 w-full rounded-[10px] border-[1.5px] border-nevo-near-black/16 bg-[#ede8dc] px-4 text-[15px] text-nevo-near-black outline-none focus:border-nevo-navy";
  const label = "block text-[12.5px] font-semibold text-nevo-near-black/60";

  return (
    <section aria-label={`Add a guardian for ${child}`} className="rounded-xl bg-nevo-cream-elevated px-6 py-[22px]">
      <h3 className="m-0 text-[17px] font-semibold text-nevo-near-black">{`Add a guardian for ${child}`}</h3>
      <div className="mt-4 grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <label className={label}>
          First name
          <input value={firstName} onChange={(e) => setFirstName(e.target.value)} disabled={sending} className={field} />
        </label>
        <label className={label}>
          Last name
          <input value={lastName} onChange={(e) => setLastName(e.target.value)} disabled={sending} className={field} />
        </label>
      </div>
      <label className={cn(label, "mt-4")}>
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={sending}
          className={field}
        />
      </label>
      {note ? <p className="m-0 mt-4 text-[13.5px] leading-[1.55] text-nevo-near-black/62">{note}</p> : null}
      {writesPaused && pausedNote ? <p className="m-0 mt-3 text-[13px] text-nevo-near-black/62">{pausedNote}</p> : null}
      {error ? (
        <p role="alert" className="m-0 mt-3 text-[13px] font-medium text-nevo-navy">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="h-[50px] flex-1 cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/30 text-[15px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6"
        >
          Cancel
        </button>
        <button type="button" onClick={submit} disabled={!ready} className={cn(PRIMARY_BTN, "h-[50px] flex-1 justify-center")}>
          {sending ? "Adding\u2026" : "Add guardian"}
        </button>
      </div>
    </section>
  );
}
