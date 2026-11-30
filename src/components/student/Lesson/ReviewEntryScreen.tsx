"use client";

import { useContext, useEffect } from "react";
import { Button } from "@/components/shared";
import { LessonContext } from "@/context/LessonContext";

/**
 * Review session entry (37d, Intelligence Layer). Spaced retrieval, timed to
 * reinforce memory just as it starts to fade - not homework, not repetition.
 * A calm landing that names the lesson and why it's back, then hands over to
 * the ordinary player (the session itself reuses it wholesale).
 *
 * THE RECENCY LINE DEFAULTED TO "You worked on this two weeks ago" - a specific
 * claim about the child, hardcoded, and never overridden by any caller. Every
 * child was told two weeks whatever the truth was. It is now derived from the
 * progress row when there is one, and when there is not it says nothing about
 * timing rather than picking a number: the frame's second sentence alone,
 * "Let's see what's stuck." (SL-022; Hub, 30 Nov). It had said "This one's
 * come back around." there - a line of ours in no frame, ruling or copy pass.
 *
 * ASK NEVO IS DOCKED HERE (design D108, 6 Oct: "docked and reachable from
 * anywhere in the student app"). This is a landing, not lesson content - the
 * review has not begun - so IA 31's rule for the player does not reach it.
 * Like the completion screen, it says so while it is up; "Begin review"
 * unmounts it, and the drawer goes as the review starts.
 *
 * A STATE OF THE PLAYER (design handoff, 28 Nov: `review-entry`). The player
 * draws it inside its own chrome - the exit, the REVIEW pill, the title - so
 * this is the body under it, and its title is a second-level heading under
 * the player's. ONE CONTROL, Begin review, as the frame draws it; the way
 * out without starting is the player's exit (D36; Hub, 30 Nov), which this
 * screen's own Leave was.
 */

/** "two weeks ago", "yesterday" - only ever from a real timestamp. */
function agoPhrase(iso: string): string | null {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return "earlier today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.round(days / 7);
  if (weeks === 1) return "a week ago";
  if (days < 60) return `${weeks} weeks ago`;
  return "a while back";
}

export function ReviewEntryScreen({
  lessonTitle,
  lastWorkedAt = null,
  onBegin,
}: {
  lessonTitle: string;
  /** When they last worked on it. Null means we do not know, and say so. */
  lastWorkedAt?: string | null;
  onBegin: () => void;
}) {
  // A tolerant read, as on the completion screen: rendered with no provider,
  // there is no drawer to allow.
  const allowAskNevo = useContext(LessonContext)?.setAskNevoAllowed;
  useEffect(() => {
    if (!allowAskNevo) return;
    allowAskNevo(true);
    return () => allowAskNevo(false);
  }, [allowAskNevo]);

  const ago = lastWorkedAt ? agoPhrase(lastWorkedAt) : null;
  const note = ago
    ? `You worked on this ${ago}. Let's see what's stuck.`
    : "Let's see what's stuck.";
  return (
    <div className="flex flex-col items-center px-4 text-center text-nevo-near-black motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300">
      <span className="flex h-7 items-center rounded-[20px] bg-nevo-violet px-3 text-[11px] font-bold tracking-[0.16em] text-nevo-cream">
        REVIEW SESSION
      </span>
      <h2 className="mt-6 text-2xl font-semibold tracking-[-0.01em] text-nevo-navy sm:text-[28px] xl:text-[30px]">
        {lessonTitle}
      </h2>
      <p className="mt-2 max-w-[340px] text-[15px] leading-[1.55] text-nevo-near-black sm:text-base">
        {note}
      </p>
      <Button className="mt-8 w-auto px-8" onClick={onBegin}>
        Begin review
      </Button>
    </div>
  );
}
