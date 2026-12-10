"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { MeField } from "@/components/me/account/MeField";
import { TAB_PAGE, TAB_TITLE } from "@/components/student/Shell/TabPage";
import { resendGuardianInvite } from "@/lib/api/me/account";
import type { UploadRefusal } from "@/lib/api/me/library";
import { meTiersApi, type MeTiers } from "@/lib/api/me/tiers";
import { lessonHref } from "@/lib/lessons/lessonHref";
import { cn } from "@/lib/utils";
import { LimitPanel, limitPanelFor, refusalNamesTier } from "./LimitPanel";
import { useMeUpload, type MeUploadState } from "./useMeUpload";
import { ME_UPLOAD_WORDS, said, uploadIsRuled, type MeUploadWords } from "./uploadWords";

/**
 * /ME'S UPLOAD SCREEN, IN LYDIA'S FALLBACK (M10, 8 Dec): one centred column
 * with a file control and the optional subject, one "being prepared" line,
 * then straight into the lesson.
 *
 * Every word is a slot in `uploadWords`, filled with Lydia's, and a null slot
 * draws nothing. Until the words the flow needs are in, this draws nothing at
 * all and its route is a 404.
 *
 * WHAT IS BUILT, against `useMeUpload` (check 42), which does the sending,
 * following, confirming and picking back up after a reload:
 *  - choose a file (the types the server reads: PDF, Word, PowerPoint, text)
 *    and, where the slot is worded, a subject;
 *  - Send is never disabled (the Hub's 5 Dec ruling on undrawn states): with
 *    no file chosen it marks the file control and moves focus to it, saying
 *    nothing, since no line is ruled;
 *  - the preparing line, by stage; on coming back to an upload still being
 *    prepared, Lydia's "Still being prepared. You can leave this page.";
 *  - prepared: the ready line, and straight into the lesson (the player's
 *    /me address), replacing this screen so Back does not return to it;
 *  - the two refusals into frame 57's panels as check 39 built them: consent,
 *    whose "Send it again" sends the guardian's link again, and allowance
 *    (upgrade or top tier). A consent refusal with nobody named has no panel,
 *    so nothing is drawn for it;
 *  - after a failure, Lydia's two ways on: "Try this file again" - the same
 *    upload asked about again where there is one, else the same file sent
 *    again, and not offered when the file is no longer in hand - and "Choose
 *    another file", back to the control with nothing chosen.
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
  "inline-flex h-12 cursor-pointer items-center justify-center rounded-[10px] px-[22px] text-[15.5px] font-medium transition-[transform,scale,filter] duration-150 ease-out active:scale-[0.99] motion-reduce:transition-none";
const PRIMARY = cn(BUTTON, "bg-nevo-navy text-nevo-cream hover:brightness-[0.985]");
const QUIET = cn(BUTTON, "text-nevo-navy hover:bg-nevo-navy/6");
const LINE = "m-0 text-[16px] leading-[1.6] text-pretty text-nevo-near-black md:text-[17px]";

/**
 * The line while it prepares. Coming back to an upload says the resumed line;
 * otherwise the stage's own, and the file on its way - or an upload with no
 * stage yet - is `receiving_file`'s, the server's first stage and its
 * default. The lesson being opened says the ready line. A stage with no line
 * says the catch-all, where there is one.
 */
export function preparingLine(words: MeUploadWords, state: MeUploadState): string | null {
  const own =
    state.kind === "opening"
      ? [words.ready]
      : state.kind === "sending"
        ? [words.stages.receiving_file]
        : state.kind === "preparing"
          ? [state.resumed ? words.resumed : null, words.stages[state.stage ?? "receiving_file"]]
          : [];
  return [...own, words.preparing].find(said) ?? null;
}

export function MeUpload() {
  const words = ME_UPLOAD_WORDS;
  const { state, send, resume, reset } = useMeUpload();
  const router = useRouter();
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

  // Prepared: straight into the lesson, in place of this screen.
  const preparedId = state.kind === "prepared" ? state.lessonId : null;
  useEffect(() => {
    if (preparedId && uploadIsRuled(words)) router.replace(lessonHref(preparedId, undefined, "me"));
  }, [preparedId, router, words]);

  if (!uploadIsRuled(words)) return null;

  const onSend = () => {
    if (!file) {
      setMissing(true);
      setMoveTo((n) => n + 1);
      return;
    }
    send(file, said(words.subject) ? subject : undefined);
  };

  /** After a failure: the same file again, while it is still in hand. */
  const sendAgain = file ? () => send(file, said(words.subject) ? subject : undefined) : null;
  /** After a failure: back to the control, with nothing chosen. */
  const chooseAnother = () => {
    setFile(null);
    setMissing(false);
    reset();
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
        // On its way into the lesson.
        return said(words.ready) ? <p className={LINE}>{words.ready}</p> : null;
      case "refused":
        return <Refusal refusal={state.refusal} onResend={resend} />;
      case "could-not-prepare":
        return (
          <Failure
            line={words.couldNotPrepare}
            reach
            again={sendAgain && { label: words.askAgain, run: sendAgain }}
            another={{ label: words.again, run: chooseAnother }}
          />
        );
      case "unreachable": {
        // An upload the server has: ask about it again, never send it twice.
        const ask = state.canResume ? resume : sendAgain;
        return (
          <Failure
            line={words.unreachable}
            again={ask && { label: words.askAgain, run: ask }}
            another={{ label: words.again, run: chooseAnother }}
          />
        );
      }
      case "unshown":
        // A refusal or an ending no screen draws yet: nothing, never a guess.
        return null;
    }
  })();

  return (
    <div data-me-upload={state.kind} className={TAB_PAGE}>
      <div className="mx-auto flex w-full max-w-[520px] flex-col items-center text-center">
        {said(words.heading) && <h1 className={`${TAB_TITLE} leading-[normal]`}>{words.heading}</h1>}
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

/**
 * Frame 57's panel for a refusal, or nothing where no panel says the true
 * thing yet. An upgrade offer names the next tier, and the refusal carries
 * only its key, so it waits for `GET /me/tiers` - the server's own name for
 * that key (the Hub, 10 Dec). Where the read fails or lacks the key, the
 * panel is drawn without the sentence that names it (`limitLine`).
 */
function Refusal({ refusal, onResend }: { refusal: UploadRefusal; onResend: () => void }) {
  const names = refusalNamesTier(refusal);
  const [tiers, setTiers] = useState<{ read: MeTiers | null } | null>(null);
  useEffect(() => {
    if (!names) return;
    let live = true;
    meTiersApi.tiers().then(
      (read) => {
        if (live) setTiers({ read });
      },
      () => {
        if (live) setTiers({ read: null });
      },
    );
    return () => {
      live = false;
    };
  }, [names]);
  if (names && !tiers) return null;
  const panel = limitPanelFor(refusal, onResend, tiers?.read ?? null);
  return panel ? <LimitPanel {...panel} /> : null;
}

interface WayOn {
  label: string | null;
  run: () => void;
}

/**
 * A failure's line and Lydia's two ways on from it, each drawn only once
 * worded: the same file again as the one navy action, choosing another as the
 * quiet one under it.
 */
function Failure({
  line,
  reach = false,
  again,
  another,
}: {
  line: string | null;
  /**
   * The line asks the learner to send it to us: the address goes under it,
   * on its own line at the line's size, as 28, 28b and 28d draw it.
   */
  reach?: boolean;
  again: WayOn | null;
  another: WayOn;
}) {
  const ways = [again, another].filter((w): w is WayOn => !!w && said(w.label));
  if (!said(line) && ways.length === 0) return null;
  return (
    <div className="flex w-full flex-col items-center gap-5">
      {said(line) && (
        <div className="flex flex-col items-center gap-1">
          <p className={LINE}>{line}</p>
          {reach && <MeSupportAddress className="text-[16px] leading-[1.6] md:text-[17px]" />}
        </div>
      )}
      {ways.length > 0 && (
        <div className="flex w-full max-w-[420px] flex-col items-stretch gap-1.5">
          {ways.map((way) => (
            <button
              key={way.label}
              type="button"
              onClick={way.run}
              className={way === again ? PRIMARY : QUIET}
            >
              {way.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
