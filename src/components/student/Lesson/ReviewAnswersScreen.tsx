"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/shared";
import { lessonsApi } from "@/lib/api/lessons";
import { mergePicks, picksFromAttempts } from "@/lib/lessons/reviewPicks";
import { keyMark } from "@/lib/lessons/verdict";
import type { AssessmentQuestion, Lesson } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LessonEndingSkeleton } from "./LessonEndingSkeleton";
import { LessonMessage } from "./LessonMessage";
import {
  POST_LESSON_COLUMN,
  POST_LESSON_SIDES,
  POST_LESSON_TOP,
} from "./LessonSummaryScreen";
import { loadReviewAnswers, type ReviewAnswer } from "./reviewStore";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";
import { useLearnerRoute } from "../learnerRoute";

/**
 * Review Answers (frame 18a · Review Answers) — the after-lesson assessment
 * result's "Review answers" destination (A5). A calm look-back, never a mark:
 * no score, no red, no error iconography. A correct pick shows a single navy
 * check; a miss shows the violet-dot "you chose" above the navy-check "the idea".
 *
 * NO "REVISIT SOON" TAG (design D96, 6 Oct). It is a promise of a return, and
 * design renders those only where the engine scheduled one. Nothing this
 * screen reads carries a scheduled return, so the miss is the two rows alone.
 *
 * Renders inside the app shell (like the summary). A question with no pick
 * shows just the answer.
 *
 * THE PICKS ARE THE ACCOUNT'S (audit 61). They were read from `reviewStore`
 * alone - this tab's sessionStorage - so the same child opening the same review
 * on another visit or another tablet saw no picks at all. A live lesson now
 * reads them from the answers the account holds (`lessonsApi.attempts`).
 *
 * The tab's copy stays as the first paint, and fills a question whose answer
 * has not reached the account yet (`mergePicks`). It is NEVER shown in place
 * of a failed read (rule 5): a read that failed is not "no answers", and the
 * tab's copy is not the record. That is the route's own failure, in its words,
 * with a way to try again.
 *
 * A signed-out visitor's authored lesson has no account to read: its picks are
 * the tab's, as they always were.
 */
export function ReviewAnswersScreen({
  lesson,
  live = false,
}: {
  lesson: Lesson;
  /** A real lesson with a signed-in child, whose answers the account holds. */
  live?: boolean;
}) {
  const router = useRouter();
  const learnerRoute = useLearnerRoute();
  const hrefs = learnerHrefs(learnerRoute);
  const questions = lesson.assessment?.questions ?? [];

  // This tab's picks live in sessionStorage (client-only) — read after mount.
  const [held, setHeld] = useState<ReviewAnswer[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHeld(loadReviewAnswers(lesson.id));
  }, [lesson.id]);

  /*
   * The account's picks, stamped with the read they answer - this lesson and
   * this try - so a retry or a different lesson is never shown an older
   * answer, with no reset at the top of the effect.
   */
  const [tries, setTries] = useState(0);
  const readKey = `${lesson.id}:${tries}`;
  const [stored, setStored] = useState<{
    key: string;
    picks: ReviewAnswer[] | null;
  } | null>(null);
  const reads = live && (lesson.assessment?.questions.length ?? 0) > 0;
  useEffect(() => {
    if (!reads) return;
    let cancelled = false;
    const key = `${lesson.id}:${tries}`;
    void lessonsApi
      .attempts(lesson.id)
      .then((rows) => {
        if (cancelled) return;
        setStored({
          key,
          picks: picksFromAttempts(rows, lesson.assessment?.questions ?? []),
        });
      })
      .catch(() => {
        if (!cancelled) setStored({ key, picks: null });
      });
    return () => {
      cancelled = true;
    };
  }, [reads, lesson, tries]);

  const answer = stored?.key === readKey ? stored : null;
  if (reads && answer && !answer.picks) {
    return (
      <LessonMessage
        title="We couldn't open this just now"
        body="It hasn't gone anywhere. Give it a moment and try again."
        actionLabel="Try again"
        onAction={() => setTries((n) => n + 1)}
        onBack={() => router.push(hrefs.lessons)}
      />
    );
  }
  // Nothing to show yet: no answer from the account, and nothing in this tab.
  // The page's own skeleton, not the lesson's (18a).
  if (reads && !answer && held.length === 0) return <LessonEndingSkeleton />;
  const answers = answer?.picks ? mergePicks(answer.picks, held) : held;

  const labelFor = (q: AssessmentQuestion, id: string | undefined) =>
    q.options.find((o) => o.id === id)?.label;

  return (
    // Its actions at the foot, as 18a draws them - see the summary screen.
    <div className="flex min-h-full flex-1 flex-col bg-nevo-cream text-nevo-near-black">
      {/* PINNED, as the frame draws the answers: its eyebrow, title and line
          sit above the scroll and only the questions move. The shell's
          <main> is what scrolls, so the heading holds at its top on cream
          and the questions pass beneath it. The summary's heading scrolls
          with it, as that frame's does. */}
      <div className={`sticky top-0 z-10 shrink-0 bg-nevo-cream ${POST_LESSON_SIDES} ${POST_LESSON_TOP[learnerRoute]}`}>
        <div className={POST_LESSON_COLUMN}>
          <span className="font-mono text-[11px] tracking-[0.08em] text-nevo-navy">
            REVIEW ANSWERS
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-[-0.01em] text-nevo-near-black sm:text-[30px] xl:text-[32px]">
            A look back at the check-in
          </h1>
          {/* The frame adds "Your progress is saved." This screen is its own
              route and cannot know that: the completion write leaves the
              player on the same tap that opens it. So the sentence it could
              not stand behind is dropped, not reworded. */}
          <p className="mt-2.5 text-base leading-[1.6] text-nevo-near-black/72 sm:text-[17px]">
            Nothing to fix here - this is just to look back over.
          </p>
        </div>
      </div>

      <div className={`flex-1 ${POST_LESSON_SIDES} pb-6`}>
        <div className={POST_LESSON_COLUMN}>
          <div className="mt-6 flex flex-col gap-3 md:mt-5">
            {questions.map((q, i) => {
              const pick = answers.find((a) => a.questionIndex === i);
              const picked = pick?.selectedId;
              const answered = picked != null;
              /*
               * RIGHT OR WRONG IS THE SERVER'S (test 9): its mark on the
               * stored answer. The lesson's own key decides only for a pick
               * whose mark never came back - one held offline. One it could
               * not mark is never wrong.
               */
              const isCorrect =
                pick?.correct === undefined
                  ? keyMark(picked, q.correctId) !== false
                  : pick.correct !== false;
              /*
               * NO KEY, NO "THE IDEA" OR "THE ANSWER" (rule 5). A question read
               * online carries no key - the server holds it (41c2f83) - so
               * there is no right option here to name. A pick shows as the
               * child's; a question they never answered shows its prompt
               * alone.
               */
              const idea =
                q.correctId === undefined ? undefined : labelFor(q, q.correctId);
              return (
                <div
                  key={i}
                  className="rounded-[12px] bg-nevo-cream-elevated p-[18px] shadow-elevation-1 sm:p-5 xl:p-[22px]"
                >
                  <span className="font-mono text-[10.5px] tracking-[0.06em] text-nevo-near-black/72">
                    QUESTION {i + 1}
                  </span>
                  <p className="mt-2 text-[15px] font-semibold leading-[1.35] text-nevo-near-black sm:text-base">
                    {q.prompt}
                  </p>
                  <div className="mt-3.5 flex flex-col gap-2">
                    {answered && !isCorrect ? (
                      <>
                        <AnswerRow
                          tone="dot"
                          label="YOU CHOSE"
                          text={labelFor(q, picked)}
                        />
                        {idea !== undefined && (
                          <AnswerRow tone="check" label="THE IDEA" text={idea} />
                        )}
                      </>
                    ) : answered || idea !== undefined ? (
                      <AnswerRow
                        tone="check"
                        label={answered ? "YOUR ANSWER" : "THE ANSWER"}
                        // Their own pick where they made one: what the
                        // server marked, whichever option the key names.
                        text={answered ? labelFor(q, picked) : idea}
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pinned at the foot, as the summary's are - see there. */}
      <div className={`sticky bottom-0 shrink-0 bg-nevo-cream ${POST_LESSON_SIDES} pt-2 pb-8 shadow-[0_68px_0_0_var(--color-nevo-cream)] md:shadow-[0_76px_0_0_var(--color-nevo-cream)] xl:pb-9`}>
        <div className={`${POST_LESSON_COLUMN} flex flex-col gap-2 sm:flex-row sm:gap-3`}>
          <Button
            className="w-full sm:flex-1"
            onClick={() => router.push(hrefs.home)}
          >
            Done
          </Button>
          {/* Only where there is a summary to go back to. Without one the
              summary route says "isn't ready yet", which is no way back. */}
          {lesson.summary && (
            <Button
              variant="ghost"
              className="w-full sm:w-auto sm:px-7"
              onClick={() =>
                router.push(hrefs.ending(lesson.id, "summary"))
              }
            >
              Back to summary
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** One answer line: a navy check ("the idea"/correct) or a violet dot ("you chose"). */
function AnswerRow({
  tone,
  label,
  text,
}: {
  tone: "check" | "dot";
  label: string;
  text?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full",
          tone === "check" ? "bg-nevo-navy" : "bg-nevo-violet/35",
        )}
      >
        {tone === "check" ? (
          <Check className="size-3 text-nevo-cream" strokeWidth={2.8} />
        ) : (
          <span className="size-2 rounded-full bg-nevo-violet" />
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-px">
        <span className="font-mono text-[10px] tracking-[0.04em] text-nevo-near-black/72">
          {label}
        </span>
        <span
          className={cn(
            "text-[15px] font-medium leading-[1.4] sm:text-base",
            tone === "dot" ? "text-nevo-near-black/68" : "text-nevo-near-black",
          )}
        >
          {text}
        </span>
      </span>
    </div>
  );
}
