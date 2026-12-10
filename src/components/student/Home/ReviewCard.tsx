import Link from "next/link";
import type { LearningWork } from "@/lib/api/students";
import { reviewSessionHref } from "@/lib/lessons/reviewHref";
import { subjectSlug } from "@/hooks/useStudentProgress";
import { cn } from "@/lib/utils";

/**
 * THE REVIEW CARD ON HOME (Lydia, 31 Oct Q1 and 2 Nov Q7), drawn as the Home
 * frame's `review` "one" state - which 19b now is (design handoff, 28 Nov:
 * "Home needed nothing new. `review` with `one` and `several` was already
 * there, and `19b` now uses it"). It had been built to 19b's own drawing.
 *
 * "A card, not a chip. A chip is a label and this is a thing a child starts."
 * One review at a time, as the engine names one (`nextWork`), "since a stack
 * of overdue items is a pile of guilt rather than a prompt". And only when
 * there is one: "The card appears when there is a review, otherwise the list
 * is the page" - so no empty state is drawn. "Nothing to do" is also a
 * caught-up claim, which only the server may make (SCRUM-146).
 *
 * THE FRAME'S "one" STATE:
 * - A header row above the card, as Home's other sections draw theirs:
 *   "Review", with "A quick look back" opposite it.
 * - The whole card is the way in, pressable as one: the line, the concept the
 *   engine sent in bold (named, never a bare count), and "Start a review" -
 *   under them on a phone, beside them from tablet width.
 * - The line is the frame's: "Something from last week is ready for a quick
 *   review" - Lydia's L9 sentence (19 Nov) as the frame settled it on 26 Nov.
 * The frame's "several" state is `ReviewsReadyCard`, below (S51).
 *
 * Start a review opens the review session, whose entry screen still lets the
 * child say "Not now"; ending it comes back Home, where it was opened.
 *
 * SUBJECT DETAIL DRAWS THE SAME CARD, one per concept that is due (Lydia,
 * 25 Nov, L61: "Home's review card as it is"; 19 Nov, L11: "a card each"),
 * under its own lead line - so without Home's header row (`header`). The
 * other props are only what a second page needs to place it: where the
 * review comes back to, its own label id, a link name that says which
 * concept (several cards side by side), and its spacing.
 *
 * ON A SUBJECT PAGE ITS BUTTON IS NOT NAVY (Lydia, 28 Nov, L94): "None of
 * the three is a primary action, so none of them is navy. Three due reviews
 * are three equivalent items ... All three take the same non-primary
 * treatment. The one-navy rule holds because a screen has one primary
 * action, and a list of equal items has none." So `secondary` draws the
 * console's secondary button - a navy rule and navy words on the card - for
 * every card in the list alike. Home's one card keeps its navy primary.
 */
export function ReviewCard({
  review,
  back,
  headingId = "home-review",
  linkLabel,
  className = "mt-7",
  secondary = false,
  header = true,
}: {
  review: Pick<LearningWork, "conceptName" | "lessonId" | "conceptId">;
  /** Where the review's ways out return to; Home when not given. */
  back?: string;
  /** Unique per card where a page draws several. */
  headingId?: string;
  /** The link's accessible name, where several cards share its words. */
  linkLabel?: string;
  className?: string;
  /** One of a list of equal reviews: the non-primary button (L94). */
  secondary?: boolean;
  /** Home's "Review / A quick look back" row above the card. */
  header?: boolean;
}) {
  const name = review.conceptName.trim();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 motion-safe:[animation-delay:130ms] motion-safe:fill-mode-both",
        className,
      )}
    >
      {header && (
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id={headingId}
            className="text-[17px] font-semibold tracking-[-0.01em] text-nevo-near-black"
          >
            Review
          </h2>
          <span className="text-[13px] text-nevo-near-black/68">
            A quick look back
          </span>
        </div>
      )}
      <Link
        href={reviewSessionHref(review.lessonId, review.conceptId, back)}
        aria-label={linkLabel}
        className={cn(
          "group flex cursor-pointer flex-col items-stretch gap-3.5 rounded-xl bg-nevo-cream-elevated px-5 py-[18px] no-underline shadow-elevation-1 transition-transform active:scale-[0.99] sm:flex-row sm:items-center sm:gap-4",
          header && "mt-3.5",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-[1.5] text-nevo-near-black/72">
            Something from last week is ready for a quick review
          </p>
          <p
            id={header ? undefined : headingId}
            className="mt-2 text-[17px] font-semibold tracking-[-0.005em] text-nevo-near-black"
          >
            {name}
          </p>
        </div>
        <span
          className={cn(
            "flex h-11 shrink-0 items-center justify-center rounded-[10px] px-5 text-[14.5px] font-medium transition-colors",
            secondary
              ? "border-[1.5px] border-nevo-navy bg-transparent text-nevo-navy group-hover:bg-nevo-navy/6"
              : "bg-nevo-navy text-nevo-cream group-hover:bg-nevo-navy/90",
          )}
        >
          Start a review
        </span>
      </Link>
    </section>
  );
}

/**
 * THE HOME FRAME'S "several" STATE (S51, `GET /students/me/due-concepts`):
 * where two or more concepts are due and they share one subject. Its line is
 * the frame's - "A few things from last week are ready for a quick review" -
 * with no concept named and no count, "because a number there is a queue
 * length and reads as a debt"; its button follows its destination, "See
 * what's ready", and opens 23b, the subject page's due list - "the same place
 * Subject Detail sends them, so the learner reaches one screen from either".
 *
 * DUE ACROSS SUBJECTS (Lydia, 8 Dec, L137 b): the same card, and its button
 * opens the Progress tab, where each subject opens its own due cards. No new
 * screen, and no count anywhere. `subject` is null then: no one subject can
 * be said, including where a due concept names none.
 */
export function ReviewsReadyCard({ subject }: { subject: string | null }) {
  return (
    <section
      aria-labelledby="home-review"
      className="mt-7 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 motion-safe:[animation-delay:130ms] motion-safe:fill-mode-both"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="home-review"
          className="text-[17px] font-semibold tracking-[-0.01em] text-nevo-near-black"
        >
          Review
        </h2>
        <span className="text-[13px] text-nevo-near-black/68">
          A quick look back
        </span>
      </div>
      <Link
        href={
          subject ? `/student/progress/${subjectSlug(subject)}` : "/student/progress"
        }
        className="group mt-3.5 flex cursor-pointer flex-col items-stretch gap-3.5 rounded-xl bg-nevo-cream-elevated px-5 py-[18px] no-underline shadow-elevation-1 transition-transform active:scale-[0.99] sm:flex-row sm:items-center sm:gap-4"
      >
        <p className="min-w-0 flex-1 text-[14px] leading-[1.5] text-nevo-near-black/72">
          A few things from last week are ready for a quick review
        </p>
        <span className="flex h-11 shrink-0 items-center justify-center rounded-[10px] bg-nevo-navy px-5 text-[14.5px] font-medium text-nevo-cream transition-colors group-hover:bg-nevo-navy/90">
          See what&rsquo;s ready
        </span>
      </Link>
    </section>
  );
}
