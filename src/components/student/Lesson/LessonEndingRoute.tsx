"use client";

import { useRouter } from "next/navigation";
import { SampleRegion } from "@/components/shared/SampleRegion";
import { useStudentLesson } from "@/hooks/useStudentLesson";
import { useHydrated } from "@/hooks/useHydrated";
import { LessonEndingSkeleton } from "./LessonEndingSkeleton";
import { LessonMessage, SETTING_UP_LINE } from "./LessonMessage";
import { LessonNotOpened } from "./LessonNotOpened";
import { LessonSummaryScreen } from "./LessonSummaryScreen";
import { ReviewAnswersScreen } from "./ReviewAnswersScreen";
import { useLearnerRoute } from "../learnerRoute";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";

/**
 * The two screens that come AFTER a lesson: its summary, and its answers.
 *
 * Both routes resolved `getMockLesson(lessonId)` and `notFound()` on anything
 * else — so they worked for exactly the two authored demo lessons and dropped
 * every real one out of the app onto "This page doesn't exist". That was
 * survivable only because nothing linked to them: `LessonPlayer` gates "See
 * summary" on `lesson.summary`, which no real lesson carried.
 *
 * It carries one now. So this had to be built in the same change as the recap
 * mapping, or the first child to finish a real lesson would have been handed a
 * button that 404s.
 *
 * IT DOES NOT ADAPT. `useAdaptation` posts `mode: "lesson_load"`, and firing
 * that from the summary would tell the engine a child has just started a lesson
 * they have just finished — a fabricated signal about their learning. Gating on
 * `live` would not catch it, because a real lesson's summary is live.
 *
 * The states are `LessonRoute`'s, deliberately: a child who cannot open their
 * summary should meet the same words as a child who cannot open the lesson.
 */

/**
 * The summary gate's line. The school's says the teacher will know; /me has
 * no teacher and no line drawn for it, so there the title stands alone.
 */
const NO_SUMMARY_LINE = {
  school: "There's no summary for it yet. Your teacher will know when there is.",
  me: null,
} as const;

export function LessonEndingRoute({
  lessonId,
  screen,
}: {
  lessonId: string;
  screen: "summary" | "review";
}) {
  const router = useRouter();
  const learnerRoute = useLearnerRoute();
  const hrefs = learnerHrefs(learnerRoute);
  const { lesson, live, loading, failed, empty, progressRow } =
    useStudentLesson(lessonId, { adapt: false });
  const hydrated = useHydrated();

  // The server cannot read the token, so it cannot know whether this lesson
  // resolves. Draw the skeleton rather than deciding wrongly: this page's own,
  // wordless, not the lesson's "Getting your lesson ready…" with its Exit
  // (18a, the Hub, 9 Dec).
  if (!hydrated || loading) return <LessonEndingSkeleton />;

  /*
   * THE SUMMARY ROUTE APPLIES THE PLAYER'S OWN GATE.
   *
   * `LessonPlayer` offers "See summary" only when `lesson.summary` exists, so
   * from inside the app this screen is unreachable without one. The ROUTE had
   * no such gate: typed, bookmarked, or opened from a link, it rendered
   * `LessonSummaryScreen` for any lesson at all - and every block in that
   * screen is `summary?.…`, so a lesson without one drew a page of headings
   * with nothing under them.
   *
   * "Isn't ready yet" is the truthful version of that, and it is the message
   * this route already uses for a lesson with no segments. Review is NOT
   * gated the same way: it reads the child's own answers, not the summary.
   */
  if (lesson && screen === "summary" && !lesson.summary) {
    return (
      <LessonMessage
        title="This lesson isn't ready yet"
        body={NO_SUMMARY_LINE[learnerRoute]}
        actionLabel="Back to my lessons"
        onAction={() => router.push(hrefs.lessons)}
      />
    );
  }

  if (lesson) {
    const view =
      screen === "summary" ? (
        // The row carries the check-in's outcome for a lesson finished on
        // another visit (B84) - see the screen.
        <LessonSummaryScreen lesson={lesson} progressRow={progressRow} />
      ) : (
        <ReviewAnswersScreen lesson={lesson} live={live} />
      );
    /*
     * `live` false means one of the two authored lessons, which only a
     * SIGNED-OUT visitor can now reach. The mark is what an end-to-end run
     * asserts the absence of once signed in.
     */
    return live ? (
      view
    ) : (
      <SampleRegion kind={`student:lesson-${screen}`}>{view}</SampleRegion>
    );
  }

  if (failed) {
    return (
      <LessonMessage
        title="We couldn't open this just now"
        body="It hasn't gone anywhere. Give it a moment and try again."
        actionLabel="Try again"
        onAction={() => window.location.reload()}
        onBack={() => router.push(hrefs.lessons)}
      />
    );
  }

  /*
   * No lesson, and the read did not fail — it 404'd, or it arrived with no
   * segments. Either way there is nothing to summarise, and the child is told
   * that in their own words rather than dropped onto the app's "This page
   * doesn't exist", which is written for a developer and has no way back in.
   * The 404 is the lesson route's own D90 screen, so the two cannot drift.
   */
  if (!empty) {
    return <LessonNotOpened onBack={() => router.push(hrefs.lessons)} />;
  }
  return (
    <LessonMessage
      title="This lesson isn't ready yet"
      body={SETTING_UP_LINE[learnerRoute]}
      actionLabel="Back to my lessons"
      onAction={() => router.push(hrefs.lessons)}
    />
  );
}
