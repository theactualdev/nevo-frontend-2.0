"use client";

import { useEffect, useRef, useState } from "react";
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
 * WHAT IS NOT DRAWN IS NOT SHOWN (rule 5; ME-C4 and ME-D5 ask Lydia for each):
 * a link already consented to, a replaced link, no such link, a link whose
 * learner is gone, a read that failed, and the form's own error lines. Each
 * renders the page with its mark and nothing else - never the form over a link
 * that cannot take it, and never words of our own. A press with something
 * missing moves focus to the first thing missing and marks it, which says
 * where without saying anything.
 */

export type GuardianPageState =
  | { kind: "reading" }
  | { kind: "form"; name: string }
  | { kind: "given"; name: string }
  /** No frame and no words yet (ME-C4). */
  | { kind: "unshown"; why: "consented" | "replaced" | "invalid" | "no-name" | "unread" | "unknown-consent" };

/** The two consents this page asks for, as the server names them. */
const ASKED = ["cross_border_transfer", "data_processing"];

function fromLink(link: GuardianLink): GuardianPageState {
  if (link.state === "consented") return { kind: "unshown", why: "consented" };
  if (link.state === "replaced") return { kind: "unshown", why: "replaced" };
  const name = link.learnerFirstName?.trim();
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
  "cursor-pointer transition-[transform,filter] duration-150 ease-out hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none";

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
        setState({ kind: "unshown", why: invalid ? "invalid" : "unread" });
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
        <Wordmark size="corner" />
        {state.kind === "form" && (
          <ConsentForm token={token} name={state.name} onDone={setState} />
        )}
        {state.kind === "given" && <Given name={state.name} />}
      </div>
    </main>
  );
}

function Given({ name }: { name: string }) {
  return (
    <div className="flex w-full flex-col items-center">
      <span className="mt-10 flex size-14 animate-nevo-pop items-center justify-center rounded-full bg-nevo-navy">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="text-nevo-cream" />
        </svg>
      </span>
      <h1 className="mt-[26px] mb-0 text-center text-[22px] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[25px]">
        Thank you, that is done.
      </h1>
      <p className="mt-3 mb-0 max-w-[380px] text-center text-[16px] leading-[1.62] text-pretty text-nevo-near-black/74 md:text-[16.5px] xl:text-[17px]">
        {`${name} can now upload their own material and carry on with their studying.`}
      </p>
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
        if (code === "guardian_link_replaced") onDone({ kind: "unshown", why: "replaced" });
        else if (code === "guardian_link_invalid") onDone({ kind: "unshown", why: "invalid" });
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
    input: { type: string; autoComplete: string },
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
        value={value}
        aria-invalid={invalid.includes(which) || undefined}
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
      {field("guardianName", "Your name", guardianName, setGuardianName, { type: "text", autoComplete: "name" })}
      {field("guardianContact", "Your email", guardianContact, setGuardianContact, { type: "email", autoComplete: "email" })}
      {field("relationship", `Your relationship to ${name}`, relationship, setRelationship, { type: "text", autoComplete: "off" })}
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
