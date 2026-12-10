"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Wordmark } from "@/components/shared/BrandMarks";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { guardianApi, type GuardianLink } from "@/lib/api/me/guardian";
import { invalidFields } from "@/lib/api/me/validation";
import { useStillHere } from "@/hooks/useStillHere";
import { cn } from "@/lib/utils";

/**
 * FRAME 61: the guardian's consent page, `/guardian/<token>`.
 *
 * A parent or guardian opens this from an email, on their phone, having never
 * seen Nevo. No session, no account, no shell. Phone first, one centred column
 * at the student measure at every width (the parent rule, 16 Nov).
 *
 * TWO TICKS, NEVER BUNDLED. Study use and the material leaving Nigeria are two
 * decisions, so they are two controls with two borders, and both must be
 * ticked: the server takes `true` for each and nothing else.
 *
 * EVERY STRING IS FRAME 61'S, VERBATIM (approved), with the learner's first
 * name from the link. Three states are drawn - form, ticked, given - and they
 * are the three this page shows.
 *
 * THE STATES FRAME 61 DOES NOT DRAW, IN LYDIA'S WORDS (8 Dec, M9, her rulings
 * section 14):
 *  - a link opened again after consenting reuses the given state, "Thank you,
 *    that is done.";
 *  - a link replaced by a newer one: "This link has been replaced by a newer
 *    one. Ask {learner} to send it again.";
 *  - no such link: "This link is no longer active.";
 *  - the form's two error lines, "Enter your name." under the name, and "Tick
 *    both boxes to give consent." under the ticks.
 *
 * STILL NOT SHOWN, unworded (rule 5): a link whose learner is gone (no name
 * to fill either line), a read that failed, a link asking for a consent this
 * page does not draw, and an email the server refuses. Each renders the page
 * with its mark and nothing else - never the form over a link that cannot
 * take it. A press with something missing still moves focus to the first
 * thing missing and marks it.
 */

export type GuardianPageState =
  | { kind: "reading" }
  | { kind: "form"; name: string }
  /** Given now, or before: the learner's name when the link still has one. */
  | { kind: "given"; name: string | null }
  | { kind: "replaced"; name: string }
  | { kind: "invalid" }
  /** No words for it yet. */
  | { kind: "unshown"; why: "replaced" | "no-name" | "unread" | "unknown-consent" };

/** Lydia's lines for the states frame 61 does not draw (8 Dec, M9). */
export const GUARDIAN_LINES = {
  replaced: (learner: string) =>
    `This link has been replaced by a newer one. Ask ${learner} to send it again.`,
  invalid: "This link is no longer active.",
  nameEmpty: "Enter your name.",
  tickMissing: "Tick both boxes to give consent.",
} as const;

/**
 * The server's own limits (`GuardianConsentRequest`, 67f0a00). Held here so a
 * name the server would refuse cannot be typed, and a 422 on the name can only
 * mean an empty one - the one thing "Enter your name." says.
 */
const NAME_MAX = 255;
const RELATIONSHIP_MAX = 80;

/** The two consents this page asks for, as the server names them. */
const ASKED = ["cross_border_transfer", "data_processing"];

function fromLink(link: GuardianLink): GuardianPageState {
  const name = link.learnerFirstName?.trim() || null;
  if (link.state === "consented") return { kind: "given", name };
  if (link.state === "replaced") {
    return name ? { kind: "replaced", name } : { kind: "unshown", why: "replaced" };
  }
  if (!name) return { kind: "unshown", why: "no-name" };
  // A server that asks for a consent this page does not draw is not answered
  // with the two it does.
  if ([...link.consentTypes].sort().join() !== ASKED.join()) {
    return { kind: "unshown", why: "unknown-consent" };
  }
  return { kind: "form", name };
}

type Field = "study" | "abroad" | "guardianName" | "guardianContact" | "relationship";

/** The fields a 422 names, by the server's own field names. */
const FIELD_OF: Record<string, Field> = {
  guardianName: "guardianName",
  guardian_name: "guardianName",
  guardianContact: "guardianContact",
  guardian_contact: "guardianContact",
  relationship: "relationship",
  dataProcessing: "study",
  data_processing: "study",
  crossBorderTransfer: "abroad",
  cross_border_transfer: "abroad",
};

/**
 * In the backend's own 422 shape (`invalidFields`). This read FastAPI's stock
 * `detail[].loc`, which e074d67 never sends, so no 422 marked anything.
 */
function fieldsIn(detail: unknown): Field[] {
  return invalidFields(detail)
    .map((name) => FIELD_OF[name])
    .filter((f): f is Field => !!f);
}

const PRESS =
  "cursor-pointer transition-[transform,scale,filter] duration-150 ease-out hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none";

export function GuardianConsentPage({ token }: { token: string }) {
  const [state, setState] = useState<GuardianPageState>({ kind: "reading" });

  useEffect(() => {
    let cancelled = false;
    guardianApi
      .link(token)
      .then((link) => {
        if (!cancelled) setState(fromLink(link));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const invalid =
          e instanceof ApiError && apiErrorCode(e.detail) === "guardian_link_invalid";
        setState(invalid ? { kind: "invalid" } : { kind: "unshown", why: "unread" });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const given = state.kind === "given";
  return (
    <main
      // A learner's canvas: cream to the page's edges (globals.css), never white.
      data-nevo-console="student"
      data-guardian-state={state.kind === "unshown" ? `unshown:${state.why}` : state.kind}
      className={cn(
        "flex min-h-dvh justify-center bg-nevo-cream px-6 py-6 font-sans md:p-14 xl:p-[72px]",
        given ? "items-center" : "items-start",
      )}
    >
      <div className="flex w-full max-w-[420px] flex-col items-start md:max-w-[480px]">
        <Wordmark size="guardian" />
        {state.kind === "form" && (
          <ConsentForm token={token} name={state.name} onDone={setState} />
        )}
        {state.kind === "given" && <Given name={state.name} />}
        {state.kind === "replaced" && <Gone line={GUARDIAN_LINES.replaced(state.name)} />}
        {state.kind === "invalid" && <Gone line={GUARDIAN_LINES.invalid} />}
      </div>
    </main>
  );
}

/** A link that cannot take consent: Lydia's line for why, and nothing to press. */
function Gone({ line }: { line: string }) {
  return (
    <h1 className="mt-[26px] mb-0 text-[20px] leading-[1.4] font-semibold tracking-[-0.01em] text-pretty text-nevo-near-black md:text-[22px]">
      {line}
    </h1>
  );
}

function Given({ name }: { name: string | null }) {
  return (
    <div className="flex w-full flex-col items-center">
      <span className="mt-10 flex size-14 animate-nevo-pop items-center justify-center rounded-full bg-nevo-navy">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="text-nevo-cream" />
        </svg>
      </span>
      <h1 className="mt-[26px] mb-0 text-center text-[22px] leading-[normal] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[25px]">
        Thank you, that is done.
      </h1>
      {/* The line needs the learner's name; a link whose learner is gone keeps the heading. */}
      {name && (
        <p className="mt-3 mb-0 max-w-[380px] text-center text-[16px] leading-[1.62] text-pretty text-nevo-near-black/74 md:text-[16.5px] xl:text-[17px]">
          {`${name} can now upload their own material and carry on with their studying.`}
        </p>
      )}
    </div>
  );
}

function ConsentForm({
  token,
  name,
  onDone,
}: {
  token: string;
  name: string;
  onDone: (s: GuardianPageState) => void;
}) {
  const [study, setStudy] = useState(false);
  const [abroad, setAbroad] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianContact, setGuardianContact] = useState("");
  const [relationship, setRelationship] = useState("");
  const [invalid, setInvalid] = useState<Field[]>([]);
  const sending = useRef(false);
  const here = useStillHere();
  const tickLineId = useId();
  const nameLineId = useId();
  const tickMissing = invalid.includes("study") || invalid.includes("abroad");
  const nameEmpty = invalid.includes("guardianName");
  const refs = {
    study: useRef<HTMLButtonElement>(null),
    abroad: useRef<HTMLButtonElement>(null),
    guardianName: useRef<HTMLInputElement>(null),
    guardianContact: useRef<HTMLInputElement>(null),
    relationship: useRef<HTMLInputElement>(null),
  };

  const mark = (fields: Field[]) => {
    setInvalid(fields);
    if (fields[0]) refs[fields[0]].current?.focus();
  };

  const give = () => {
    if (sending.current) return;
    const missing: Field[] = [];
    if (!study) missing.push("study");
    if (!abroad) missing.push("abroad");
    if (!guardianName.trim()) missing.push("guardianName");
    if (!guardianContact.trim()) missing.push("guardianContact");
    if (missing.length) {
      mark(missing);
      return;
    }
    sending.current = true;
    setInvalid([]);
    guardianApi
      .consent(token, {
        guardianName: guardianName.trim(),
        guardianContact: guardianContact.trim(),
        ...(relationship.trim() ? { relationship: relationship.trim() } : {}),
        dataProcessing: true,
        crossBorderTransfer: true,
      })
      .then(() => {
        // `consented` and `already_consented` are both true of this link now.
        if (here.current) onDone({ kind: "given", name });
      })
      .catch((e: unknown) => {
        if (!here.current) return;
        const code = e instanceof ApiError ? apiErrorCode(e.detail) : null;
        if (code === "guardian_link_replaced") onDone({ kind: "replaced", name });
        else if (code === "guardian_link_invalid") onDone({ kind: "invalid" });
        else if (e instanceof ApiError && e.status === 422) mark(fieldsIn(e.detail));
        // Anything else leaves the form as it was, ready to press again. Its
        // line is not written yet (ME-C4).
      })
      .finally(() => {
        sending.current = false;
      });
  };

  const tick = (
    which: "study" | "abroad",
    on: boolean,
    set: (v: boolean) => void,
    text: string,
  ) => (
    <button
      ref={refs[which]}
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-invalid={invalid.includes(which) || undefined}
      aria-describedby={tickMissing ? tickLineId : undefined}
      onClick={() => {
        set(!on);
        setInvalid((f) => f.filter((x) => x !== which));
      }}
      className={cn(
        "flex w-full items-start gap-[13px] rounded-[10px] border-[1.5px] px-4 py-3.5 text-left",
        PRESS,
        on ? "border-nevo-navy bg-nevo-cream-elevated" : "border-nevo-navy/30 bg-transparent",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-px flex size-[22px] flex-none items-center justify-center rounded-[4px] border-[1.5px]",
          on ? "border-nevo-navy bg-nevo-navy" : "border-nevo-navy/35 bg-nevo-cream",
        )}
      >
        {on && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-nevo-cream" />
          </svg>
        )}
      </span>
      <span className="text-[14.5px] leading-[1.55] text-nevo-near-black md:text-[15px]">{text}</span>
    </button>
  );

  const field = (
    which: "guardianName" | "guardianContact" | "relationship",
    label: string,
    value: string,
    set: (v: string) => void,
    input: { type: string; autoComplete: string; maxLength?: number },
  ) => (
    <label
      className={cn(
        "mt-3 flex min-h-14 w-full flex-col justify-center gap-0.5 rounded-[10px] border-[1.5px] bg-nevo-cream-elevated px-[18px] py-[9px]",
        invalid.includes(which) ? "border-nevo-navy" : "border-nevo-navy/30",
      )}
    >
      <span className="text-[12px] font-medium tracking-[0.02em] text-nevo-violet-text">{label}</span>
      <input
        ref={refs[which]}
        type={input.type}
        autoComplete={input.autoComplete}
        maxLength={input.maxLength}
        value={value}
        aria-invalid={invalid.includes(which) || undefined}
        aria-describedby={which === "guardianName" && nameEmpty ? nameLineId : undefined}
        onChange={(e) => {
          set(e.target.value);
          setInvalid((f) => f.filter((x) => x !== which));
        }}
        className="w-full border-0 bg-transparent p-0 text-[16px] text-nevo-near-black outline-none"
      />
    </label>
  );

  return (
    <>
      <h1 className="mt-[26px] mb-0 text-[23px] leading-[1.3] font-semibold tracking-[-0.014em] text-pretty text-nevo-near-black md:text-[27px] xl:text-[29px]">
        {`${name} would like to use Nevo.`}
      </h1>
      <p className="mt-3.5 mb-0 text-[16px] leading-[1.68] text-pretty text-nevo-near-black/78 md:text-[16.5px] xl:text-[17px]">
        {`Nevo teaches a lesson to one learner at a time, adapting the level, pace and format as it reads how they are working. ${name} uploads the material they are studying and Nevo teaches it to them.`}
      </p>
      <div className="mt-[26px] flex w-full flex-col gap-3">
        {tick("study", study, setStudy, `I agree to ${name} using Nevo to study their own course material.`)}
        {tick(
          "abroad",
          abroad,
          setAbroad,
          "I agree to their material being sent outside Nigeria so that Nevo can prepare their lessons.",
        )}
      </div>
      {tickMissing && <ErrorLine id={tickLineId} line={GUARDIAN_LINES.tickMissing} />}
      {field("guardianName", "Your name", guardianName, setGuardianName, { type: "text", autoComplete: "name", maxLength: NAME_MAX })}
      {nameEmpty && <ErrorLine id={nameLineId} line={GUARDIAN_LINES.nameEmpty} />}
      {field("guardianContact", "Your email", guardianContact, setGuardianContact, { type: "email", autoComplete: "email" })}
      {field("relationship", `Your relationship to ${name}`, relationship, setRelationship, { type: "text", autoComplete: "off", maxLength: RELATIONSHIP_MAX })}
      <button
        type="button"
        onClick={give}
        className={cn(
          "mt-[26px] h-[54px] w-full rounded-[10px] bg-nevo-navy text-[16px] font-medium text-nevo-cream",
          PRESS,
        )}
      >
        Give consent
      </button>
    </>
  );
}

/**
 * One of the form's two error lines (Lydia, 8 Dec, M9). Violet-Ink at full
 * opacity on cream, the house's colour for a field in error and never red, and
 * tied to its control by `aria-describedby`, so the control says it too.
 */
function ErrorLine({ id, line }: { id: string; line: string }) {
  return (
    <p id={id} className="mt-2 mb-0 text-[14px] leading-[1.5] text-nevo-violet-text">
      {line}
    </p>
  );
}
