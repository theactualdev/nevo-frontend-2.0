"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/shared";
import type { DashboardProgressRow } from "@/lib/api/students";
import {
  checkOutcomeFrom,
  type CheckOutcome,
} from "@/lib/lessons/checkOutcome";
import type { Lesson } from "@/lib/types";
import { loadCheckOutcome } from "./reviewStore";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";
import { useLearnerRoute } from "../learnerRoute";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { meCalibrationNext } from "@/components/me/calibration/meCalibrationNext";
import { said } from "@/components/me/library/uploadWords";

/**
 * The space above the page after a lesson, its summary or its answers. /me
 * draws it as Nevo Post-Lesson Frame does on a phone, 8 under the shell's 56
 * bar (the Hub, 6 Dec); the school route keeps its own 32 on a phone. From the
 * tablet, where neither shell draws a bar, both take the frame's 56.
 */
export const POST_LESSON_TOP = {
  school: "pt-8 md:pt-14",
  me: "pt-2 md:pt-14",
} as const;

/**
 * The page's sides from the tablet, as Nevo Post-Lesson Frame draws them: 44
 * on a tablet and 52 on a desktop (the Hub, 6 Dec). A phone keeps 24, and 32
 * from `sm`. The pinned actions take the same sides, so they line up with the
 * column above them.
 */
export const POST_LESSON_SIDES = "px-6 sm:px-8 md:px-11 xl:px-13";

/** The frame's column: 600 on a tablet and 640 on a desktop. */
export const POST_LESSON_COLUMN =
  "mx-auto w-full max-w-[560px] md:max-w-[600px] xl:max-w-[640px]";

/**
 * Lesson Summary (frame 18 · Lesson Summary) — the calm after-lesson recap,
 * reached from the completion screen's "See summary". Unlike the immersive
 * player, this renders **inside the app shell** (sidebar / mobile top bar), so
 * this component owns only the content column and its pinned footer actions.
 *
 * Growth framing, never numbers: a warm recap paragraph and a "what you covered"
 * card — no score, no percentile.
 *
 * "FROM THE CHECK-IN" IS THE SERVER'S (B26): the outcome the completion write
 * brought back, kept by the player on this device. Where the device has no
 * copy - the lesson was finished on another visit or another tablet - it is
 * read off the child's progress row for the lesson (B84, 8 Oct), and only a
 * completed one (`checkOutcomeFrom`). With neither, or a dashboard read that
 * failed, the section is not drawn. The signed-out walkthrough keeps its
 * authored lists.
 *
 * A concept to revisit is its name and the revisit mark, without the frame's
 * "· we'll revisit soon": design D96 (6 Oct) renders that promise only where
 * the engine scheduled the return, and nothing this screen reads carries one.
 *
 * THE WAY INTO 58 ON /ME (Lydia's M32; M42 open). 58 follows this summary
 * only when the server says a prediction was made and compared
 * (`meCalibrationNext`). "Back to lessons" would be untrue if it led there,
 * so the button leads to 58 only once Lydia has worded it
 * (`ME_HELD_WORDS.toCalibration`): until then 58 is not asked after, and the
 * button is "Back to lessons" on every lesson. Never on the school's route.
 */
export function LessonSummaryScreen({
  lesson,
  progressRow = null,
}: {
  lesson: Lesson;
  /** The child's newest progress row for this lesson; null when unread. */
  progressRow?: DashboardProgressRow | null;
}) {
  const router = useRouter();
  const learnerRoute = useLearnerRoute();
  const hrefs = learnerHrefs(learnerRoute);
  const summary = lesson.summary;
  // Kept in sessionStorage (client-only) - read after mount. Undefined until
  // it has been, so the row's copy is never drawn and then swapped for it.
  const [kept, setKept] = useState<CheckOutcome | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKept(loadCheckOutcome(lesson.id));
  }, [lesson.id]);
  const toCalibration = learnerRoute === "me" ? ME_HELD_WORDS.toCalibration : null;
  const [calibrationHref, setCalibrationHref] = useState<string | null>(null);
  useEffect(() => {
    if (!said(toCalibration)) return;
    let live = true;
    void meCalibrationNext(lesson.id).then((href) => {
      if (live) setCalibrationHref(href);
    });
    return () => {
      live = false;
    };
  }, [toCalibration, lesson.id]);
  const onward =
    said(toCalibration) && calibrationHref
      ? { label: toCalibration, href: calibrationHref }
      : { label: "Back to lessons", href: hrefs.lessons };
  const outcome =
    kept === undefined ? null : (kept ?? checkOutcomeFrom(progressRow));
  const mastered =
    outcome?.mastered ?? lesson.assessment?.masteredConcepts ?? [];
  const revisit = outcome?.revisit ?? lesson.assessment?.revisitConcepts ?? [];

  return (
    // Grows to the foot of the shell's region, so on a short page the
    // actions sit at the foot as 18a draws them, not under the last card.
    <div className="flex min-h-full flex-1 flex-col bg-nevo-cream text-nevo-near-black">
      <div className={`flex-1 ${POST_LESSON_SIDES} ${POST_LESSON_TOP[learnerRoute]} pb-6`}>
        <div className={POST_LESSON_COLUMN}>
          <span className="font-mono text-[11px] tracking-[0.08em] text-nevo-navy">
            LESSON SUMMARY
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-[-0.01em] text-nevo-near-black sm:text-[30px] xl:text-[32px]">
            {lesson.title}
          </h1>

          {summary?.recap && (
            <p className="mt-5 text-base leading-[1.7] text-nevo-near-black/72 sm:mt-6 sm:text-[17px] md:mt-4 xl:text-lg">
              {summary.recap}
            </p>
          )}

          {/*
            The two halves are gated SEPARATELY now, because they have separate
            sources. `recap` comes off the wire; `covered` is derived from the
            concepts the lesson's checkpoints actually name, and a lesson that
            names none produces nothing.

            Gating them together drew a card headed WHAT YOU COVERED with an
            empty paragraph under it - failure rendered as emptiness, on the
            screen the frame makes most prominent.
          */}
          {summary?.covered && (
            <div className="mt-7 rounded-[12px] bg-nevo-cream-elevated p-[18px] shadow-elevation-1 md:mt-6 md:p-5 xl:p-[22px]">
              <span className="font-mono text-[11px] tracking-[0.06em] text-nevo-near-black/72">
                WHAT YOU COVERED
              </span>
              <p className="mt-2.5 text-[15px] leading-[1.6] text-nevo-near-black sm:text-base">
                {summary.covered}
              </p>
            </div>
          )}

          {(mastered.length > 0 || revisit.length > 0) && (
            <>
              <span className="mt-7 block font-mono text-[11px] tracking-[0.06em] text-nevo-near-black/72">
                FROM THE CHECK-IN
              </span>
              <div className="mt-3 flex flex-col gap-2.5">
                {mastered.map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-3 rounded-[12px] bg-nevo-cream-elevated px-4 py-3.5 shadow-elevation-1"
                  >
                    <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-nevo-navy">
                      <Check
                        className="size-3 text-nevo-cream"
                        strokeWidth={2.8}
                      />
                    </span>
                    <span className="text-[15px] font-medium text-nevo-near-black md:text-base">
                      {item}
                    </span>
                  </div>
                ))}
                {revisit.map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-3 rounded-[12px] bg-nevo-cream-elevated px-4 py-3.5 shadow-elevation-1"
                  >
                    <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-nevo-violet/35">
                      <span className="size-2 rounded-full bg-nevo-violet" />
                    </span>
                    <span className="text-[15px] font-medium text-nevo-near-black md:text-base">
                      {item}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/*
        PINNED, AS 18a DRAWS IT: the actions stay at the foot while a long
        page scrolls under them, rather than flowing below the fold where
        the bottom nav cut them and the launcher sat on them. `bottom-0` is
        the scroll region's content edge, inside the shell's launcher
        clearance (`<main>`'s pb-[68px], md:pb-[76px]), so they clear the
        nav and the launcher at every size, where a short page puts them
        too. The cream shadow, that clearance tall, covers what scrolls in
        the gap below them; it must follow `<main>`'s padding.
      */}
      <div className={`sticky bottom-0 shrink-0 bg-nevo-cream ${POST_LESSON_SIDES} pb-8 shadow-[0_68px_0_0_var(--color-nevo-cream)] md:shadow-[0_76px_0_0_var(--color-nevo-cream)] xl:pb-9`}>
        <div className={`${POST_LESSON_COLUMN} flex flex-col gap-2 sm:flex-row sm:gap-3`}>
          <Button
            className="w-full sm:flex-1"
            onClick={() => router.push(onward.href)}
          >
            {onward.label}
          </Button>
          {/* Only where there is a check-in to look back at. A lesson with
              no questions opened a review screen with nothing on it. */}
          {(lesson.assessment?.questions.length ?? 0) > 0 && (
            <Button
              variant="ghost"
              className="w-full sm:w-auto sm:px-7"
              onClick={() => router.push(hrefs.ending(lesson.id, "review"))}
            >
              Review answers
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
