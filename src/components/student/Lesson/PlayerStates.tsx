"use client";

import { useContext, useEffect, useState } from "react";
import { LessonContext } from "@/context/LessonContext";
import { cn } from "@/lib/utils";

/**
 * Two of the lesson player's quieter states, as the Lesson Player Frame draws
 * them inside its own chrome (design handoff, 28 Nov: "Build one player ...
 * and switch state"). The player draws the chrome - its exit, the title, the
 * position line and the progress bar - and these the body under it. See
 * `inPlayerChrome` in `LessonPlayer`.
 */

/**
 * `resume` (17h): a lesson reopened at the child's own place, part way in.
 * "The lesson is open, so the player chrome is the player's, and the body
 * carries the one decision before the content." The frame's mark - the
 * soft violet disc with the turn-back arrow - its heading and its navy
 * "Carry on from here".
 *
 * IN FULL SINCE S48 (Teslim, b9142de, 1 Dec; Lydia's L112 c had it reduced
 * until then): the frame's line with the server's own label for the part -
 * "You stopped at Part 2 of 5: Fractions last time." - and "Start this
 * lesson again" under Carry on. Each only where it is true: no line until
 * the session has said where the child stopped (`partLabel`), and no start
 * again where nothing can start one (`onStartAgain`, a live lesson).
 */
export function ResumeState({
  onCarryOn,
  partLabel = null,
  onStartAgain,
  startingAgain = false,
}: {
  onCarryOn: () => void;
  /** `resumePoint.label`, where the session gave one for this part. */
  partLabel?: string | null;
  onStartAgain?: () => void;
  /** The start again is on its way: its button holds. */
  startingAgain?: boolean;
}) {
  return (
    <div className="flex w-full max-w-[440px] flex-col items-center">
      <span
        aria-hidden
        data-resume-mark
        className="flex size-[60px] items-center justify-center rounded-full bg-nevo-violet/22 text-nevo-navy"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 4v4h4" />
        </svg>
      </span>
      <h2 className="mt-5 text-[22px] leading-[1.3] font-semibold tracking-[-0.012em] text-pretty text-nevo-near-black sm:text-[26px] xl:text-[28px]">
        Welcome back
      </h2>
      {partLabel && (
        <p className="mt-2.5 text-base leading-[1.55] text-pretty text-nevo-near-black/70 sm:text-[18px] xl:text-[19px]">
          You stopped at{" "}
          <strong className="font-semibold text-nevo-near-black">{partLabel}</strong>{" "}
          last time. Stopping partway is fine - it&rsquo;s right where you left it.
        </p>
      )}
      <div className="mt-6 flex w-full flex-col gap-3">
        <button
          type="button"
          onClick={onCarryOn}
          className="h-14 w-full cursor-pointer rounded-xl bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-108 active:scale-[0.99]"
        >
          Carry on from here
        </button>
        {onStartAgain && (
          <button
            type="button"
            onClick={onStartAgain}
            disabled={startingAgain}
            aria-busy={startingAgain || undefined}
            className="h-[52px] w-full cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/30 text-[15px] font-semibold text-nevo-navy transition-transform active:scale-[0.99] disabled:cursor-default"
          >
            Start this lesson again
          </button>
        )}
      </div>
    </div>
  );
}

/** How long the rest holds before its Continue surfaces (37c, "about four seconds"). */
export const REST_REVEAL_MS = 4_000;

/**
 * `rest` (37c): the attention accommodation's pause between parts, as the
 * Lesson Player Frame draws it inside its chrome - the quiet ring, the line,
 * and Continue, which surfaces after about four seconds. No countdown and no
 * timer pressure.
 *
 * Its line is at /82, not the frame's /55 (Hub, 30 Nov): 3.2:1 on cream is
 * under AA for the one sentence on the screen.
 *
 * Continue is inert until it surfaces, not merely invisible: `opacity-0` with
 * `pointer-events-none` stops a mouse and nothing else, so it stayed in the
 * tab order and a screen reader announced a live Continue the moment the
 * rest began. `disabled` closes both and leaves the fade alone.
 */
export function RestState({ onContinue }: { onContinue: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), REST_REVEAL_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="flex w-full flex-col items-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
      <span
        aria-hidden
        data-rest-ring
        className="mb-6 size-10 rounded-full border-2 border-nevo-violet/40"
      />
      <p className="text-base leading-[1.6] text-nevo-near-black/82 sm:text-[18px] xl:text-[19px]">
        Take a breath. Ready when you are.
      </p>
      <button
        type="button"
        disabled={!ready}
        onClick={onContinue}
        className={cn(
          "mt-7 flex h-12 cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy px-7 text-[15px] font-semibold text-nevo-cream transition-opacity duration-500",
          ready ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        Continue
      </button>
    </div>
  );
}

/**
 * `ended` (17i): the lesson was taken back while the child was in it. "The
 * mark is a plain rule rather than a tick or a cross: nothing was achieved
 * and nothing went wrong, the thing simply stopped." One control, Back to my
 * lessons. The heading and the line are Lydia's (19 Nov, L14).
 *
 * NO ASK NEVO OVER IT (Hub, 24 Nov): the drawer here would be scoped to the
 * lesson just withdrawn, and the server's lesson overview reads every
 * section's title back, held ones included (S11) - so, unlike the review's
 * states, this one never allows it.
 */
export function EndedState({
  heading,
  note,
  onDone,
}: {
  heading: string;
  /** The line under it; none where nothing true was given (S52). */
  note?: string | null;
  onDone: () => void;
}) {
  return (
    // The frame holds the line and the button to 440 and leaves the heading
    // the column's width, so it keeps to one line on a desktop (QA 30).
    <div className="flex w-full flex-col items-center">
      <span
        aria-hidden
        data-ended-mark
        className="flex size-[60px] items-center justify-center rounded-full bg-nevo-violet/22 text-nevo-navy"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14" />
        </svg>
      </span>
      <h2 className="mt-5 text-[22px] leading-[1.3] font-semibold tracking-[-0.012em] text-pretty text-nevo-near-black sm:text-[26px] xl:text-[28px]">
        {heading}
      </h2>
      {note && (
        <p className="mt-2.5 max-w-[440px] text-base leading-[1.55] text-pretty text-nevo-near-black/70 sm:text-[18px] xl:text-[19px]">
          {note}
        </p>
      )}
      <button
        type="button"
        onClick={onDone}
        className="mt-[26px] h-14 w-full max-w-[440px] cursor-pointer rounded-xl bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-108 active:scale-[0.99]"
      >
        Back to my lessons
      </button>
    </div>
  );
}

/**
 * `review-done` (37d): a review session's ending, in the player it ran in.
 * The frame's mark - a navy disc with a tick - its heading, its line and one
 * control, Done.
 *
 * THE WORDS ARE ONLY WHAT THE SCHEDULER CONFIRMED (D40; Lydia, 26 Oct #8),
 * passed in from `reviewCompletionCopy`: the frame's level-aware headings
 * need a level the review's write does not return (raised, 30 Nov). A
 * heading that waits on that write keeps its space, hidden, until it lands;
 * the line under it is live, so a reader hears it arrive.
 *
 * Its line is at the house's /70, not the frame's /60: 3.7:1 on cream is
 * under AA for the one sentence on the screen (as the rest's, 30 Nov).
 *
 * Ask Nevo may sit over it, as over any ending (IA 31; Lydia, 17 Oct).
 */
export function ReviewDoneState({
  heading,
  headingHeld = false,
  note,
  onDone,
}: {
  heading: string;
  headingHeld?: boolean;
  note?: string;
  onDone: () => void;
}) {
  const allowAskNevo = useContext(LessonContext)?.setAskNevoAllowed;
  useEffect(() => {
    if (!allowAskNevo) return;
    allowAskNevo(true);
    return () => allowAskNevo(false);
  }, [allowAskNevo]);

  return (
    <div className="flex w-full max-w-[440px] flex-col items-center">
      <span
        aria-hidden
        data-review-done-mark
        className="mb-6 flex size-16 items-center justify-center rounded-full bg-nevo-navy text-nevo-cream motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-300"
      >
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </span>
      <h2
        aria-hidden={headingHeld || undefined}
        className={cn(
          "text-[22px] leading-[1.3] font-semibold tracking-[-0.01em] text-pretty text-nevo-near-black sm:text-[26px] xl:text-[28px]",
          headingHeld && "invisible",
        )}
      >
        {heading}
      </h2>
      <div aria-live="polite">
        {note && (
          <p className="mt-2.5 text-base leading-[1.55] text-pretty text-nevo-near-black/70 sm:text-[18px] xl:text-[19px]">
            {note}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDone}
        className="mt-7 h-11 cursor-pointer rounded-[10px] bg-nevo-navy px-7 text-[15px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-108 active:scale-[0.98]"
      >
        Done
      </button>
    </div>
  );
}
