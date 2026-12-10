"use client";

import { useContext, useState } from "react";
import { IllustrationWrapper } from "@/components/shared";
import { ProfilingShell } from "./ProfilingShell";
import { QuestSegments } from "./QuestMap";

/**
 * Profiling intro + complete (BP-01 / BP-DONE) - the bookends of the baseline
 * flow, one component with two modes per the frame. Fixed copy; never "test",
 * "score" or "ability". No skip, no back. The complete screen shows no results
 * of any kind - a settled figure, not a celebration.
 *
 * The complete copy claims no write. It read "Your learning space has been
 * personalized", a past-tense claim about the engine that was false whenever
 * the submit had not landed; design ruled the replacement on 1 Oct
 * (SCRUM-180), "Nevo has everything it needs to set up your learning space.",
 * which is true the moment it is read. `saved === false` swaps it for the same
 * plain admission the daily warm-up uses.
 *
 * **THAT BRANCH IS CURRENTLY UNREACHABLE, DELIBERATELY - see `saved` below
 * before relying on it.**
 */
export function ProfilingIntro({
  mode,
  onContinue,
  saved = null,
  waiting = false,
}: {
  mode: "intro" | "complete";
  onContinue: () => void;
  /**
   * The roster has not answered yet, so the band is not known. No start: a
   * run begun now would be sized by a guess.
   *
   * PRESSABLE, NOT DISABLED (D211, 13 Oct). The button sat greyed out while
   * the band loaded, which reads as broken. It stays live, and a press says
   * "Nearly ready." in place instead of starting.
   *
   * NO AGE QUESTION, EVER (D153, 8 Oct). It asked "How old are you?" when
   * nothing gave a band. Design: "Name, age and class come from the roster,
   * and a child is never asked for their own details." See `ProfilingFlow`
   * for what a child with no band runs instead.
   */
  waiting?: boolean;
  /**
   * Whether the baseline reached Nevo. Null while it is still resolving, which
   * reads as the settled copy - the child did their part either way and the
   * screen should not flicker a warning at them mid-flight.
   *
   * **NOTHING PASSES THIS TODAY, SO `false` IS UNREACHABLE HERE. Kept on
   * purpose; decided 24 Sep.**
   *
   * The onboarding sequence is the only caller of `mode="complete"`, after
   * Module 4, and renders it without this: the baseline's trials are PARKED
   * (`holdBaseline`) and delivered at the PIN step, and whether onboarding is
   * finished is the server's gate to say, not this screen's. A screen that
   * cannot know must not claim either answer - so null, which reads settled.
   *
   * The branch stays rather than being deleted because the parking is a
   * property of the ONBOARDING path, not of this component: the daily warm-up
   * reaches the same admission through its own done state, and a flow that
   * submits inline would want this copy back unchanged. Deleting it would make
   * the next person write the sentence again, slightly differently, which is
   * how two apologies for the same failure end up in one product.
   *
   * The settled copy no longer runs ahead of the write: design replaced the
   * past-tense "has been personalized" on 1 Oct (SCRUM-180), after it was
   * raised on 24 Sep.
   */
  saved?: boolean | null;
}) {
  const complete = mode === "complete";
  // Every segment the run had, filled: never a count of its own.
  const segments = useContext(QuestSegments) ?? 0;
  const blocked = !complete && waiting;
  /** Pressed while blocked; the line shows only while it still is. */
  const [pressedEarly, setPressedEarly] = useState(false);
  return (
    <ProfilingShell filled={complete ? segments : 0} active={complete ? -1 : 0}>
      <div className="flex min-h-0 w-full max-w-[300px] flex-1 flex-col items-center justify-center text-center sm:max-w-[480px]">
        <IllustrationWrapper
          src={
            complete
              ? "/illustrations/sequence-complete.png"
              : "/illustrations/sequence-intro.png"
          }
          alt={
            complete
              ? "A calm Nevo figure sitting comfortably"
              : "A friendly Nevo figure leaning in"
          }
          width={518}
          height={486}
          priority
          className="h-[160px] w-auto sm:h-[200px]"
        />
        <h1 className="mt-[22px] text-[22px] leading-[1.25] font-semibold tracking-[-0.015em] text-balance text-nevo-navy sm:mt-[26px] sm:text-2xl">
          {complete
            ? "All set. Nevo is ready for you."
            : "Let's set up your learning space"}
        </h1>
        <p className="mt-3 max-w-[400px] text-[15px] leading-[1.55] text-pretty text-nevo-near-black sm:text-base">
          {complete
            ? saved === false
              ? "Thanks for doing that. We couldn’t save it just now - that’s on us, not you."
              : "Nevo has everything it needs to set up your learning space."
            : // The frame's line less "No tests, no scores.": words the
              // architecture keeps from a child, and design ruled the line
              // reworded on 1 Oct (D13) without giving words. Removed, not
              // replaced. The 13 Oct frame deletes "You'll do four quick
              // activities." whole, where 9 Oct had dropped only its number
              // ("nothing states a quantity the backend did not give it").
              "This just helps Nevo work better for you."}
        </p>
        <button
          type="button"
          onClick={() => (blocked ? setPressedEarly(true) : onContinue())}
          className="mt-[30px] h-[52px] w-full cursor-pointer rounded-[10px] bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-109 active:scale-[0.985] sm:mt-[34px]"
        >
          {/*
            D171 (13 Oct): "Start my first lesson" was not true, since the
            learning notice and PIN creation came next. Since Module 4 moved
            after the PIN (SCRUM-244) only You're In follows; the label stands
            until design says otherwise (raised).
          */}
          {complete ? "Let's finish setting up" : "Let's go"}
        </button>
        {/*
          D211's line, in the reference's violet-tinted panel (radius 10,
          padding 13-15px) under the button it answers. A status, so it is
          heard as well as seen.
        */}
        {blocked && pressedEarly && (
          <p
            role="status"
            className="mt-3.5 w-full rounded-[10px] bg-nevo-violet/14 px-[15px] py-[13px] text-[15px] leading-[1.5] text-nevo-violet-text"
          >
            Nearly ready.
          </p>
        )}
      </div>
    </ProfilingShell>
  );
}
