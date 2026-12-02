"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/shared";
import type { TypedPaperStep, TypedPaperWorkResponse } from "@/lib/api/paperWork";
import { MARK_WAIT_LINE, SEND_AGAIN, SLOW_MARK_MS } from "@/lib/lessons/verdict";
import { cn, randomId } from "@/lib/utils";
import { READING_BODY } from "./readingSupport";

/**
 * TYPED FROM THE CHECK (Lydia, 1 Dec, L103 (a); her words, 28 Nov, L94):
 * a child with no camera works the check out on paper and types each step,
 * and a matched submission passes the check - DECIDED ON THE SERVER (S38).
 *
 * - The entry: "Type what you worked out", a quiet secondary under the
 *   check's options, only where the server allows paper work (`paperWork`).
 * - The boxes: one per guided step, named by its prompt, under the server's
 *   own instruction where it sends one; "Check" sends them all, in order -
 *   the route takes every step or none. The wait is the mark wait's
 *   (SCRUM-315): nothing for two seconds, then its one line; "Send again"
 *   only on a real failure, the same submission again.
 * - Needs work: "There's more to do on this one" / "Part of the working is
 *   still missing. Add the rest, or keep going." - "Add the rest" back to the
 *   boxes, what was typed still in them; "Keep going" back to the check's
 *   options, which under the gate is the only way on. P9's layout, the photo
 *   sibling's.
 * - The match: "That's right" / "Your working is all there. Let's carry
 *   on." - P4's layout, the photo version's - ONLY where the server says the
 *   submission passed the check (`countsAsCheckPass`). A match it does not
 *   count says nothing it would make untrue: the child is back at the
 *   check's options, which is where they are.
 */
export const TYPED_COPY = {
  entry: "Type what you worked out",
  check: "Check",
  matchHeading: "That's right",
  matchLine: "Your working is all there. Let's carry on.",
  moreHeading: "There's more to do on this one",
  moreLine: "Part of the working is still missing. Add the rest, or keep going.",
  addTheRest: "Add the rest",
  keepGoing: "Keep going",
} as const;

export interface TypedWork {
  /**
   * Sends every step, in order, under one submission id (a send sent again
   * is the same one), and resolves with the server's word on it.
   */
  submit: (
    steps: TypedPaperStep[],
    clientSubmissionId: string,
  ) => Promise<TypedPaperWorkResponse>;
  /** The server counted it as the check's pass: the check is behind the child. */
  onPassed: () => void;
}

export function TypedWorkInCheck({
  steps,
  instruction,
  reading = false,
  typed,
  onBackToOptions,
  onContinue,
}: {
  steps: { id: string; prompt: string }[];
  /** The server's one sentence for the child, where it sends one. */
  instruction?: string;
  reading?: boolean;
  typed: TypedWork;
  /** "Keep going" from needs work, and a match the server did not count. */
  onBackToOptions: () => void;
  /** The way on after the match: the check's own (`onContinue`). */
  onContinue: () => void;
}) {
  const [after, setAfter] = useState<"boxes" | "more" | "passed">("boxes");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  // One submission however many times it is sent; a fresh one once the
  // child has added to it.
  const submission = useRef(randomId());
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  const ready = steps.every((s) => (answers[s.id] ?? "").trim() !== "");

  const send = async () => {
    if (!ready || sending) return;
    setSending(true);
    setFailed(false);
    setSlow(false);
    slowTimer.current = setTimeout(() => setSlow(true), SLOW_MARK_MS);
    let reply: TypedPaperWorkResponse;
    try {
      reply = await typed.submit(
        steps.map((s) => ({ stepId: s.id, answer: answers[s.id].trim() })),
        submission.current,
      );
    } catch {
      if (alive.current) setFailed(true);
      return;
    } finally {
      if (slowTimer.current) clearTimeout(slowTimer.current);
      if (alive.current) {
        setSlow(false);
        setSending(false);
      }
    }
    if (!alive.current) return;
    if (reply.status !== "matched") {
      setAfter("more");
      return;
    }
    // The pass is the server's word alone (L103, S38).
    if (reply.countsAsCheckPass === true) {
      typed.onPassed();
      setAfter("passed");
      return;
    }
    onBackToOptions();
  };

  const body = cn("text-[14px] leading-[1.5] text-nevo-near-black/72", reading && READING_BODY);

  if (after === "passed") {
    return (
      <div data-typed-work="passed" className="mt-5 flex flex-col items-center text-center">
        <span className="flex size-[52px] items-center justify-center rounded-full bg-nevo-navy text-nevo-cream motion-safe:animate-nevo-pop">
          <Check className="size-[26px]" strokeWidth={2.4} aria-hidden />
        </span>
        <div role="status">
          <p className="mt-4 text-[18px] font-semibold text-nevo-near-black">
            {TYPED_COPY.matchHeading}
          </p>
          <p className={cn("mt-1.5", body)}>{TYPED_COPY.matchLine}</p>
        </div>
        <Button className="mt-5 w-full" onClick={onContinue}>
          {TYPED_COPY.keepGoing}
        </Button>
      </div>
    );
  }

  if (after === "more") {
    return (
      <div data-typed-work="more">
        <div role="status" className="mt-[18px] rounded-xl bg-nevo-violet/18 px-4 py-3.5">
          <p className="text-[15px] font-semibold text-nevo-near-black">
            {TYPED_COPY.moreHeading}
          </p>
          <p className={cn("mt-1.5 text-[13.5px] leading-normal text-nevo-violet-text", reading && READING_BODY)}>
            {TYPED_COPY.moreLine}
          </p>
        </div>
        <div className="mt-3.5 flex gap-3">
          <button
            type="button"
            onClick={() => {
              // What they add is a new submission, not the last one again.
              submission.current = randomId();
              setAfter("boxes");
            }}
            className="h-[52px] flex-1 cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/30 text-[15px] font-semibold text-nevo-navy"
          >
            {TYPED_COPY.addTheRest}
          </button>
          <button
            type="button"
            onClick={onBackToOptions}
            className="flex h-[52px] flex-1 cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy text-[15px] font-semibold text-nevo-cream"
          >
            {TYPED_COPY.keepGoing}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-typed-work="boxes">
      {instruction && <p className={cn("mt-3", body)}>{instruction}</p>}
      <div className="mt-4 flex flex-col gap-4">
        {steps.map((s) => (
          <label key={s.id} className="flex flex-col gap-2">
            <span
              className={cn(
                "text-[14.5px] leading-[1.5] text-pretty text-nevo-near-black",
                reading && READING_BODY,
              )}
            >
              {s.prompt}
            </span>
            <input
              type="text"
              autoComplete="off"
              value={answers[s.id] ?? ""}
              onChange={(e) => setAnswers((prev) => ({ ...prev, [s.id]: e.target.value }))}
              disabled={sending}
              className="h-[52px] w-full rounded-[10px] border-[1.5px] border-nevo-near-black/16 bg-nevo-cream-elevated px-4 text-base text-nevo-near-black outline-none focus:border-nevo-navy focus:bg-nevo-cream"
            />
          </label>
        ))}
      </div>
      <Button
        className="mt-5 w-full"
        disabled={!ready || sending}
        aria-busy={sending || undefined}
        onClick={() => void send()}
      >
        {TYPED_COPY.check}
      </Button>
      <div aria-live="polite">
        {failed ? (
          <Button variant="secondary" className="mt-3 w-full" onClick={() => void send()}>
            {SEND_AGAIN}
          </Button>
        ) : slow ? (
          <p className="mt-3 text-center text-[13.5px] leading-[1.5] text-nevo-near-black/70">
            {MARK_WAIT_LINE}
          </p>
        ) : null}
      </div>
    </div>
  );
}
