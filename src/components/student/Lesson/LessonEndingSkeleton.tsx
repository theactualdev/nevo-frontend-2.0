"use client";

import { useLearnerRoute } from "../learnerRoute";
import {
  POST_LESSON_COLUMN,
  POST_LESSON_SIDES,
  POST_LESSON_TOP,
} from "./LessonSummaryScreen";

/**
 * What a page after a lesson, its summary or its answers, shows while it
 * loads (the Hub, 9 Dec; 18a). On both routes.
 *
 * These pages loaded under the LESSON's skeleton: "Getting your lesson
 * ready…" over a lesson that was done, its progress bar at nothing, and an
 * "Exit lesson" on a page that is not the lesson, beside the rail. On a /me
 * phone that skeleton was a full screen under the shell's 60px bar, so the
 * page scrolled. A state that is not true is worse than a missing one (Lydia,
 * 4 Nov).
 *
 * This is the summary's own shape, in its column and under its top, inside
 * the shell: the eyebrow, the heading, the recap and the check-in card, as
 * quiet blocks. It says nothing - no Exit, no bar, no line - so it needs no
 * words. It fills the shell's page and no more.
 */
export function LessonEndingSkeleton() {
  const learnerRoute = useLearnerRoute();
  return (
    <div
      data-lesson-ending-skeleton=""
      aria-busy="true"
      className="flex min-h-full flex-1 flex-col bg-nevo-cream"
    >
      <div className={`flex-1 ${POST_LESSON_SIDES} ${POST_LESSON_TOP[learnerRoute]} pb-6`}>
        <div
          data-ending-column=""
          aria-hidden="true"
          className={`${POST_LESSON_COLUMN} motion-safe:animate-pulse`}
        >
          {/* The eyebrow, then the heading at the summary's 24 / 30 / 32. */}
          <div className="h-3 w-32 rounded-md bg-nevo-near-black/[0.08]" />
          <div className="mt-3 h-7 w-[68%] rounded-lg bg-nevo-near-black/[0.08] sm:h-9 xl:h-10" />
          {/* The recap. */}
          <div className="mt-5 flex flex-col gap-3 sm:mt-6 md:mt-4">
            <div className="h-4 w-full rounded-md bg-nevo-near-black/[0.06]" />
            <div className="h-4 w-[92%] rounded-md bg-nevo-near-black/[0.06]" />
            <div className="h-4 w-[74%] rounded-md bg-nevo-near-black/[0.06]" />
          </div>
          {/* The check-in card. */}
          <div className="mt-7 h-[116px] rounded-[12px] bg-nevo-near-black/[0.06] md:mt-6" />
        </div>
      </div>
    </div>
  );
}
