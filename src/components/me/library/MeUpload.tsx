"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { MeField } from "@/components/me/account/MeField";
import { TAB_PAGE, TAB_TITLE } from "@/components/student/Shell/TabPage";
import { resendGuardianInvite } from "@/lib/api/me/account";
import type { UploadRefusal } from "@/lib/api/me/library";
import { lessonHref } from "@/lib/lessons/lessonHref";
import { cn } from "@/lib/utils";
import { LimitPanel, limitPanelFor } from "./LimitPanel";
import { useMeUpload, type MeUploadState } from "./useMeUpload";
import { ME_UPLOAD_WORDS, said, uploadIsRuled, type MeUploadWords } from "./uploadWords";

/**
 * /ME'S UPLOAD SCREEN, THE PLUMBING ONLY (the Hub's rule-10 reduced build,
 * 5 Dec). ME-D1's fallback shape: one centred column with a file control and
 * the optional subject, one "being prepared" line, then into the player.
 *
 * Every word is a slot in `uploadWords`, all null until Lydia words them
 * (ME-D1, ME-C5), and a null slot draws nothing. Until the words the flow
 * needs are in, this draws nothing at all and its route is a 404.
 *
 * WHAT IS BUILT, against `useMeUpload` (check 42), which does the sending,
 * following, confirming and picking back up after a reload:
 *  - choose a file (the types the server reads: PDF, Word, PowerPoint, text)
 *    and, where the slot is worded, a subject;
 *  - Send is never disabled (the Hub's 5 Dec ruling on undrawn states): with
 *    no file chosen it marks the file control and moves focus to it, saying
 *    nothing, since no line is ruled;
 *  - the preparing line, by stage where ME-C5 gives one;
 *  - prepared: a link into the lesson (the player's /me address);
 *  - the two refusals into frame 57's panels as check 39 built them: consent,
 *    whose "Send it again" sends the guardian's link again, and allowance
 *    (upgrade or top tier). A payment still confirming (ME-C9) and a consent
 *    refusal with nobody named have no panel, so nothing is drawn for them;
 *  - could-not-prepare, could-not-reach, and the way back to the file.
 *
 * NO NUMBER ON SCREEN. The 50 MB limit is the server's to enforce (it answers
 * 413), and is not said.
 */

/** The server's own limit on a subject (`subject`, max_length 120, e074d67). */
export const ME_UPLOAD_SUBJECT_MAX = 120;

/**
 * The files the server reads (`_extract_text`, e074d67): txt, md, pdf, docx,
 * pptx. Not .doc or .ppt, which it refuses - so the picker does not offer them.
 */
export const ME_UPLOAD_ACCEPT = ".pdf,.docx,.pptx,.txt,.md";

const BUTTON =
  "inline-flex h-12 cursor-pointer items-center justify-center rounded-[10px] px-[22px] text-[15.5px] font-medium transition-[transform,filter] duration-150 ease-out active:scale-[0.99] motion-reduce:transition-none";
const PRIMARY = cn(BUTTON, "bg-nevo-navy text-nevo-cream hover:brightness-[0.985]");
const QUIET = cn(BUTTON, "text-nevo-navy hover:bg-nevo-navy/6");
const LINE = "m-0 text-[16px] leading-[1.6] text-pretty text-nevo-near-black md:text-[17px]";

/** The line while it prepares: the stage's own where worded, else the one line. */
function preparingLine(words: MeUploadWords, state: MeUploadState): string | null {
  if (state.kind === "preparing" && state.stage) {
    const own = words.stages[state.stage];
    if (said(own)) return own;
  }
  return said(words.preparing) ? words.preparing : null;
}

export function MeUpload() {
  const words = ME_UPLOAD_WORDS;
  const { state, send, resume, reset } = useMeUpload();
  const [file, setFile] = useState<File | null>(null);
  const [subject, setSubject] = useState("");
  const [missing, setMissing] = useState(false);
  /** Set by a Send with no file, so focus moves once per press. */
  const [moveTo, setMoveTo] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const resending = useRef(false);
  const pickerId = useId();

  useEffect(() => {
    if (moveTo) picker.current?.focus();
  }, [moveTo]);

  // Send's button leaves with the form, taking focus with it: catch it on the
  // news rather than drop it to the page. Focus that is elsewhere stays there.
  const news = useRef<HTMLDivElement>(null);
  const was = useRef(state.kind);
  useEffect(() => {
    if (was.current !== state.kind && document.activeElement === document.body) {
      news.current?.focus();
    }
    was.current = state.kind;
  }, [state.kind]);

  /**
   * Frame 57's consent panel. What became of the send has no line yet
   * (ME-C10), so nothing is said either way; a second press while one is on
   * its way sends nothing more.
   */
  const resend = useCallback(() => {
    if (resending.current) return;
    resending.current = true;
    resendGuardianInvite()
      .catch(() => {})
      .finally(() => {
        resending.current = false;
      });
  }, []);

  if (!uploadIsRuled(words)) return null;

  const onSend = () => {
    if (!file) {
      setMissing(true);
      setMoveTo((n) => n + 1);
      return;
    }
    send(file, said(words.subject) ? subject : undefined);
  };

  const form = (
    <div className="flex w-full flex-col items-center gap-4">
      <div className="flex w-full max-w-[420px] flex-col items-start gap-1.5">
        <input
          ref={picker}
          id={pickerId}
          type="file"
          accept={ME_UPLOAD_ACCEPT}
          aria-invalid={missing || undefined}
          onChange={(e) => {
            const chosen = e.target.files?.[0] ?? null;
            setFile(chosen);
            if (chosen) setMissing(false);
          }}
          className="peer sr-only"
        />
        <label
          htmlFor={pickerId}
          data-me-upload-choose=""
          className={cn(
            "flex min-h-14 w-full cursor-pointer items-center rounded-[10px] border-[1.5px] bg-nevo-cream-elevated px-[18px] py-2 text-[16px] font-medium text-nevo-navy transition-[border-color,box-shadow] peer-focus-visible:ring-[3px] md:text-[17px]",
            missing
              ? "border-nevo-violet ring-[3px] ring-nevo-violet/[0.28]"
              : "border-nevo-navy/30 peer-focus-visible:border-nevo-navy peer-focus-visible:ring-nevo-navy/[0.18]",
          )}
        >
          {words.choose}
        </label>
        {file && (
          // The learner's own file, by its own name.
          <p data-me-upload-file="" className="m-0 truncate text-[15px] text-nevo-near-black/72">
            {file.name}
          </p>
        )}
        {said(words.types) && (
          <p className="m-0 text-[14px] leading-[1.5] text-nevo-near-black/68">{words.types}</p>
        )}
      </div>
      {said(words.subject) && (
        <MeField
          label={words.subject}
          value={subject}
          maxLength={ME_UPLOAD_SUBJECT_MAX}
          autoComplete="off"
          onChange={(e) => setSubject(e.target.value)}
        />
      )}
      <button type="button" onClick={onSend} className={cn(PRIMARY, "mt-2 w-full max-w-[420px]")}>
        {words.send}
      </button>
    </div>
  );

  const body = (() => {
    switch (state.kind) {
      case "idle":
        return null;
      case "sending":
      case "preparing":
      case "opening": {
        const line = preparingLine(words, state);
        return line ? <p className={LINE}>{line}</p> : null;
      }
      case "prepared":
        return (
          <div className="flex flex-col items-center gap-5">
            {said(words.ready) && <p className={LINE}>{words.ready}</p>}
            <Link href={lessonHref(state.lessonId, undefined, "me")} className={PRIMARY}>
              {words.open}
            </Link>
          </div>
        );
      case "refused":
        return <Refusal refusal={state.refusal} onResend={resend} />;
      case "could-not-prepare":
        return <Failure line={words.couldNotPrepare} action={words.again} onAction={reset} />;
      case "unreachable":
        return state.canResume ? (
          <Failure line={words.unreachable} action={words.askAgain} onAction={resume} />
        ) : (
          <Failure line={words.unreachable} action={words.again} onAction={reset} />
        );
      case "unshown":
        // A refusal or an ending no screen draws yet: nothing, never a guess.
        return null;
    }
  })();

  return (
    <div data-me-upload={state.kind} className={TAB_PAGE}>
      <div className="mx-auto flex w-full max-w-[520px] flex-col items-center text-center">
        {said(words.heading) && <h1 className={TAB_TITLE}>{words.heading}</h1>}
        {state.kind === "idle" && <div className="mt-8 w-full">{form}</div>}
        {/* Always in the page, so what it comes to hold is announced. */}
        <div
          ref={news}
          tabIndex={-1}
          aria-live="polite"
          className="mt-8 flex w-full flex-col items-center outline-none empty:mt-0"
        >
          {body}
        </div>
      </div>
    </div>
  );
}

/** Frame 57's panel for a refusal, or nothing where no panel says the true thing yet. */
function Refusal({ refusal, onResend }: { refusal: UploadRefusal; onResend: () => void }) {
  const panel = limitPanelFor(refusal, onResend);
  return panel ? <LimitPanel {...panel} /> : null;
}

/** A line and the one way on from it; either is drawn only once worded. */
function Failure({
  line,
  action,
  onAction,
}: {
  line: string | null;
  action: string | null;
  onAction: () => void;
}) {
  if (!said(line) && !said(action)) return null;
  return (
    <div className="flex flex-col items-center gap-5">
      {said(line) && <p className={LINE}>{line}</p>}
      {said(action) && (
        <button type="button" onClick={onAction} className={QUIET}>
          {action}
        </button>
      )}
    </div>
  );
}
