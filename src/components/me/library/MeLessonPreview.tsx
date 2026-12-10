"use client";

import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { Button } from "@/components/shared";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { lessonStatusOf, type MeLesson } from "@/lib/api/me/library";
import { lessonHref } from "@/lib/lessons/lessonHref";

/**
 * One of the learner's own lessons, before it opens: frame 21 as /me can draw
 * it. Shared by the Lessons tab and Home's "Today's lessons" (frame 19), so a
 * lesson previews the same wherever it is opened from.
 */

/**
 * "About 12 min", or the count of parts when nothing was estimated - the rule
 * the school's Lessons tab and Home already keep (`useStudentLessons`,
 * `HomeDashboard`), so a lesson reads the same everywhere. Zero is the
 * schema's default, never a real estimate.
 */
export function timeLine(lesson: Pick<MeLesson, "estimatedMinutes" | "segmentCount">): string {
  const minutes = lesson.estimatedMinutes;
  if (minutes && minutes > 0) return `About ${minutes} min`;
  const count = lesson.segmentCount;
  return `${count} ${count === 1 ? "part" : "parts"}`;
}

/**
 * Frame 21, with what it says about the learner's progress read from the
 * lesson's own `progress` (ME-K18), as the school's sheet draws it:
 *  - in progress: "You're partway through this one" and "Continue" - the
 *    player picks a stopped lesson up where it was left (17h). NO BAR: the
 *    progress row carries no fraction, and a bar is read as an amount;
 *  - finished: 21's navy disc and "You finished this one.", and "Look
 *    again", which opens it from the top (D22, D100);
 *  - not started, or no progress the server sends: "Start", and nothing
 *    said about progress (rule 5).
 *
 * Start goes to /me's player, named outright rather than read from
 * `useLearnerRoute`: a `MeLesson` exists only on /me, so there is no other
 * route it could open on.
 */
export function MeLessonPreview({
  lesson,
  open,
  onOpenChange,
}: {
  lesson: MeLesson | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  if (!lesson) return null;
  const subject = lesson.subject?.trim();
  const description = lesson.description?.trim();
  const status = lessonStatusOf(lesson);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        data-nevo-console="student"
        side="bottom"
        aria-describedby={undefined}
        showCloseButton={false}
        className="gap-0 rounded-t-[16px] border-0! bg-nevo-cream px-6 pt-3 pb-7 text-nevo-near-black shadow-[0_-8px_32px_rgba(0,0,0,0.16)] sm:inset-x-auto! sm:top-1/2 sm:bottom-auto! sm:left-1/2! sm:w-[480px] sm:max-w-[calc(100%-48px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[16px] sm:px-8 sm:pt-5 sm:pb-8 sm:shadow-[0_8px_32px_rgba(0,0,0,0.16)]"
      >
        <div className="-mr-1.5 mb-1 flex shrink-0 justify-end">
          <SheetClose asChild>
            <button
              type="button"
              className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-nevo-navy/8 text-nevo-navy transition-colors hover:bg-nevo-navy/14"
            >
              <XIcon className="size-4" strokeWidth={2.4} />
              <span className="sr-only">Close preview</span>
            </button>
          </SheetClose>
        </div>

        <SheetTitle className="text-[23px] leading-[normal] font-semibold tracking-[-0.01em] text-nevo-near-black sm:text-2xl">
          {lesson.title}
        </SheetTitle>

        <div className="mt-3 flex items-center gap-2.5 sm:mt-3.5">
          {subject && (
            <span className="rounded-full bg-nevo-violet/25 px-3 py-1 text-[13px] text-nevo-navy">
              {subject}
            </span>
          )}
          <span className="text-sm text-nevo-near-black/68">
            {timeLine(lesson).replace(/\bmin\b/, "minutes")}
          </span>
        </div>

        {description && (
          <p className="mt-[18px] text-[15px] leading-[1.6] text-nevo-near-black sm:text-base">
            {description}
          </p>
        )}

        {status === "in_progress" && (
          <p className="mt-5 text-sm font-medium text-nevo-near-black sm:mt-[22px]">
            You&apos;re partway through this one
          </p>
        )}

        {status === "completed" && (
          // 21's completed row: a 34px navy disc with the frame's own check.
          <p className="mt-[22px] flex items-center gap-3 text-[15px] font-medium text-nevo-near-black">
            <span
              aria-hidden
              data-finished-disc
              className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-nevo-navy"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-nevo-cream"
              >
                <path d="M5 13l4 4L19 7" />
              </svg>
            </span>
            You finished this one.
          </p>
        )}

        <Button
          className="mt-7 w-full text-base"
          onClick={() => router.push(lessonHref(lesson.id, undefined, "me"))}
        >
          {status === "in_progress" ? "Continue" : status === "completed" ? "Look again" : "Start"}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
