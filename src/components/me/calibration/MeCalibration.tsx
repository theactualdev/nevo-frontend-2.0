"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/shared";
import { meCalibrationApi } from "@/lib/api/me/calibration";
import type { MeLevel } from "@/lib/api/me/progress";
import { TAB_FILL } from "@/components/student/Shell/TabPage";
import { cn } from "@/lib/utils";
import {
  meCalibrationState,
  type MeCalibrationOutcome,
  type MeCalibrationState,
} from "./calibrationState";

/**
 * 58 CALIBRATION (`Individual Learner/58 Calibration`, Nevo Calibration
 * Frame; approved): what the learner expected to reach in a lesson's check,
 * against what they reached, in plain language. Two named levels and one
 * sentence. "No score, no percentage, no bar, and nothing near it", and none
 * of the three outcomes louder than the others: going further than expected
 * gets the same treatment as falling short, because making one a celebration
 * would make the other a mark.
 *
 * ONLY WHAT THE FRAME DRAWS IS SHOWN, with Lydia's heading for the one case
 * it does not draw (`calibrationState`). Everything else shows nothing but
 * the way on (rule 5): no prediction for the lesson, no check question
 * answered since it, a read that fails, or a shape no frame draws.
 *
 * NOTHING REACHED (M25, Lydia, 8 Dec, §19): a question answered and no level
 * reached. The server sends `reached` null, so "You reached [level]" has
 * nothing to fill it. Her heading, "Not this time.", stands over the
 * comparison as drawn: the expected chip alone, with no arrow and no empty
 * second chip (an empty chip would be filling the gap), then the frame's
 * line for expecting more.
 *
 * THE WAY ON is one control, Back to Home (M33, Lydia, 8 Dec, §19): "A
 * screen with no exit is a trap on a phone", and 58 has no bottom nav there.
 * It stands under the card, and alone once the read has settled with nothing
 * to draw. Not while the read is under way, so nothing moves when the card
 * arrives.
 *
 * HELD: the prompt that makes a prediction (ME-D3), and the way here from the
 * lesson's summary. `meCalibrationNext` says when 58 follows it (M32), and
 * nothing calls it until Lydia words the summary's button for it (M42).
 */

/** 58's three lines, approved and verbatim. */
const LINES: Record<MeCalibrationOutcome, string> = {
  matched: "That is where you expected to land.",
  expectedMore: "You expected to go further on this one.",
  expectedLess: "You went further than you expected.",
};

/** Lydia's heading when a question was answered and no level reached (M25). */
const NOT_THIS_TIME = "Not this time.";

/** 58's one control, in Lydia's words (M33), and where it goes. */
const BACK_TO_HOME = "Back to Home";
const ME_HOME = "/me/home";

/** The page around the card: centred at the frame's three sizes. */
const PAGE = "items-center justify-center px-5 pb-12 md:px-11 md:pb-11 xl:px-[52px] xl:pb-[52px]";

/**
 * The card's measure, with the way on under it. Whatever the read settles
 * into arrives together.
 */
const COLUMN =
  "flex w-full max-w-[460px] flex-col motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-[380ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]";

/** The way on: one navy primary, to Home. */
function BackToHome({ className }: { className?: string }) {
  return (
    <Button asChild className={cn("w-full text-base", className)}>
      <Link href={ME_HOME}>{BACK_TO_HOME}</Link>
    </Button>
  );
}

/**
 * The levels as 58 names them, in the frame's words. ME-R4 asks Lydia to
 * confirm them on /me, so they live here and nowhere else.
 */
export const ME_LEVEL_WORDS: Record<MeLevel, string> = {
  knowing_and_understanding: "Knowing",
  application: "Application",
  analysis_and_evaluation: "Analysis",
};

/** One level in the pair: its caption, then the level as a chip. */
function Level({ caption, word, filled }: { caption: string; word: string; filled: boolean }) {
  return (
    <div className="flex flex-col items-start gap-[7px]">
      <span className="text-xs font-medium tracking-[0.02em] text-nevo-violet-text">{caption}</span>
      <span
        className={cn(
          // Content-box, as the frame's chips are: the outline's border sits
          // outside its 34, so it stands 37 to the filled chip's 34, bottoms
          // aligned, and its caption 3 higher.
          "box-content inline-flex h-[34px] items-center rounded-full px-4 text-[15px] font-medium",
          // Outline for what was expected, fill for what happened: the
          // outline-versus-fill the rest of the product uses.
          filled
            ? "bg-nevo-navy text-nevo-cream"
            : "border-[1.5px] border-nevo-violet text-nevo-near-black",
        )}
      >
        {word}
      </span>
    </div>
  );
}

/**
 * 58 for one lesson, in the shell: the card centred in the page at the
 * frame's three sizes, its measure held above them.
 */
export function MeCalibration({ lessonId }: { lessonId: string }) {
  const [state, setState] = useState<MeCalibrationState>({ kind: "reading" });

  useEffect(() => {
    let cancelled = false;
    meCalibrationApi
      .outcome(lessonId)
      .then((read) => {
        if (!cancelled) setState(meCalibrationState(read));
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "unshown", why: "unread" });
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  if (state.kind === "reading") {
    return <div data-me-calibration="reading" className={TAB_FILL} />;
  }

  if (state.kind === "unshown") {
    return (
      <div data-me-calibration={`unshown:${state.why}`} className={cn(TAB_FILL, PAGE)}>
        <div className={COLUMN}>
          <BackToHome />
        </div>
      </div>
    );
  }

  // The frame's card, or with no level reached, Lydia's heading over the
  // expected chip alone and the frame's line for expecting more (M25).
  const expected = ME_LEVEL_WORDS[state.expected];
  const reached = state.kind === "shown" ? ME_LEVEL_WORDS[state.reached] : null;
  return (
    <div
      data-me-calibration={state.kind === "shown" ? state.outcome : state.kind}
      className={cn(TAB_FILL, PAGE)}
    >
      <div className={COLUMN}>
        <div className="flex w-full flex-col items-start rounded-xl bg-nevo-cream-elevated px-[22px] py-[26px] shadow-elevation-1 md:px-[30px] md:py-8">
          <h1 className="text-[21px] leading-[1.35] font-semibold tracking-[-0.012em] text-pretty text-nevo-near-black md:text-[25px] xl:text-[27px]">
            {reached === null ? NOT_THIS_TIME : `You expected ${expected}. You reached ${reached}.`}
          </h1>
          <div className="mt-6 flex items-end gap-3 md:gap-4">
            <Level caption="You expected" word={expected} filled={false} />
            {reached === null ? null : (
              <>
                <span aria-hidden="true" className="flex items-center pb-2 text-nevo-violet">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5 12h14M13 6l6 6-6 6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <Level caption="You reached" word={reached} filled />
              </>
            )}
          </div>
          <p className="mt-6 text-base leading-[1.62] text-nevo-near-black/76 md:text-[17px] xl:text-lg">
            {LINES[state.kind === "shown" ? state.outcome : "expectedMore"]}
          </p>
        </div>
        <BackToHome className="mt-6" />
      </div>
    </div>
  );
}
