"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/shared";

/**
 * Lesson error state (Lesson Player frame) — a failed load, handled in the house
 * style: never red, never an alarm icon. It says what happened ("This lesson
 * didn't load."), absolves the learner ("Nothing you did caused it"), and
 * always offers a forward path. Nothing about us: "We're on it" was retired
 * by design on 4 Dec, and the frame's lines replaced it.
 *
 * NO "AND YOUR PROGRESS IS SAVED" (design D89, 6 Oct): "Only where it is
 * actually saved. If the player cannot confirm the save, the line comes out."
 * A screen for a load that failed has no write to confirm.
 */
export function LessonError({
  onRetry,
  onGoBack,
}: {
  onRetry: () => void;
  onGoBack: () => void;
}) {
  return (
    <div className="flex min-h-[calc(100dvh/var(--nevo-text-zoom,1))] flex-col items-center justify-center bg-nevo-cream px-6 text-center text-nevo-near-black">
      <span className="flex size-20 items-center justify-center rounded-full bg-nevo-violet/20">
        <RotateCcw className="size-9 text-nevo-navy" strokeWidth={2} />
      </span>

      <h2 className="mt-6 text-[22px] font-semibold tracking-[-0.01em] sm:text-[26px] xl:text-[28px]">
        This lesson didn&apos;t load.
      </h2>
      <p className="mt-3 max-w-[320px] text-base leading-[1.6] text-nevo-near-black/72 sm:text-[18px] xl:text-[19px]">
        Nothing you did caused it. Try again in a moment.
      </p>

      <Button className="mt-7 w-full max-w-[300px]" onClick={onRetry}>
        Try again
      </Button>
      <Button
        variant="ghost"
        className="mt-2 h-[46px] w-full max-w-[300px] text-[15px]"
        onClick={onGoBack}
      >
        Go back
      </Button>
    </div>
  );
}
