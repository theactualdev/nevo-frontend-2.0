"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  useLessonLibrary,
  useLibraryTotals,
  type CardStatus,
} from "@/hooks/useLessonLibrary";
import { cn } from "@/lib/utils";
import { LIBRARY_CEILING } from "@/hooks/useLessonLibrary";
import { MaybeSample } from "@/components/shared/SampleRegion";
import { ReadFailed } from "@/components/teacher/shared/ReadFailed";

/**
 * Lesson Library (C06 / `Nevo Teacher Library` frame). Upload sits level with
 * search - for a new teacher, uploading is the first move, not searching an
 * empty shelf. Desktop: search + upload in one row, 3-column grid; tablet:
 * upload full-width below search, 2-column grid. Empty shelf and no-results
 * are distinct calm states.
 *
 * Live-first from `GET /api/content/lessons` - see `useLessonLibrary` for what
 * that endpoint does and does not carry. The subject pills are built from the
 * subjects the library actually contains: a shelf where nothing carries one
 * shows no pills, and a shelf of Biology, Chemistry and Physics shows those
 * three. Neither the row nor the filter is written from a list in this repo,
 * which is what used to make them fixture-only.
 */

const SEARCH_ICON = (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4-4" />
  </svg>
);

const PLUS_ICON = (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

function statusPillClass(status: CardStatus): string {
  return cn(
    "shrink-0 rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold whitespace-nowrap",
    status === "Assigned" && "bg-nevo-violet/24 text-nevo-navy",
    // Violet is the console's "worth your eye", never alarm.
    status === "Needs review" && "bg-nevo-violet/24 text-nevo-navy",
    status === "Ready" && "bg-nevo-navy/10 text-nevo-near-black/71",
    status === "Preparing" && "bg-nevo-navy/10 text-nevo-near-black/71",
    status === "Draft" && "bg-nevo-near-black/6 text-nevo-near-black/70",
    status === "Didn’t parse" && "bg-nevo-near-black/6 text-nevo-near-black/70",
  );
}

function UploadButton({ className }: { className?: string }) {
  return (
    <Link
      href="/teacher/lessons/upload"
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-[9px] rounded-[10px] bg-nevo-navy text-[15px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-93 active:scale-[0.99]",
        className,
      )}
    >
      {PLUS_ICON}
      Upload a lesson
    </Link>
  );
}

/**
 * Bulk ingestion's secondary entry, per design (31 Aug): "Upload multiple
 * lessons", beside or below the single upload button on C06.
 *
 * The screen existed at `/teacher/lessons/upload/bulk` with nothing anywhere
 * linking to it - a whole flow reachable only by typing the URL.
 */
function BulkUploadLink({ className }: { className?: string }) {
  return (
    <Link
      href="/teacher/lessons/upload/bulk"
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-[7px] rounded-[10px] border-[1.5px] border-nevo-navy/30 text-[14.5px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6",
        className,
      )}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 8V6a2 2 0 0 1 2-2h2" />
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M14 11v6M11 14h6" />
      </svg>
      Upload multiple lessons
    </Link>
  );
}

export function LessonLibrary() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  // `live` is no longer read here: the pills used to be gated on it, and now
  // they are gated on having subjects to show, which is the honest condition.
  const { cards: lessons, live, sample, loading, slow, capped } =
    useLessonLibrary();
  /* C06's stat cards, the server's own totals (backlog item 13). */
  const totals = useLibraryTotals();

  /**
   * "All", then every subject on the shelf, first-seen order.
   *
   * Not sorted and not from a list: these are the subjects teachers gave
   * their own lessons, and a lesson uploaded without one simply is not in
   * the row. A filter that cannot filter is worse than no filter, which is
   * why the row only renders when there is more than one thing to pick.
   */
  const subjects = useMemo(() => {
    const seen: string[] = ["All"];
    for (const l of lessons) {
      if (l.subject && !seen.includes(l.subject)) seen.push(l.subject);
    }
    return seen;
  }, [lessons]);

  const q = query.trim().toLowerCase();
  const shown = lessons.filter(
    (l) =>
      (filter === "All" || l.subject === filter) &&
      (!q ||
        l.title.toLowerCase().includes(q) ||
        l.meta.toLowerCase().includes(q)),
  );
  const hasQuery = q.length > 0;
  /*
   * C06's result line, which the frame draws on every view - not only under a
   * search. Filtered, it says how many and by what; unfiltered, how many are
   * in the library. Not when the read reached its ceiling: the first so many is
   * not the library, and the line under the heading already says so.
   */
  const filtered = hasQuery || filter !== "All";
  const plural = (n: number) => `${n} ${n === 1 ? "lesson" : "lessons"}`;
  const resultLine = filtered
    ? `${plural(shown.length)}${filter !== "All" ? ` in ${filter}` : ""}${hasQuery ? ` matching “${query.trim()}”` : ""}`
    : capped
      ? null
      : `${plural(lessons.length)} in your library`;
  /** C06's no-match card names what found nothing. */
  const noMatchWhat = hasQuery
    ? `“${query.trim()}”${filter !== "All" ? ` in ${filter}` : ""}`
    : filter;

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
        <h1 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
          Lesson Library
        </h1>
        {slow && (
          <p className="mt-2 max-w-[560px] text-[13px] leading-[1.5] text-nevo-near-black/68">
            Still fetching your lessons. The server is taking a moment.
          </p>
        )}
        <div className="mt-[18px] h-12 max-w-[1000px] animate-pulse rounded-[10px] bg-nevo-cream-elevated xl:mt-[22px] xl:h-[50px]" />
        <div className="mt-[18px] grid max-w-[1000px] grid-cols-2 gap-3.5 xl:grid-cols-3 xl:gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="min-h-[158px] animate-pulse rounded-[12px] bg-nevo-cream-elevated"
            />
          ))}
        </div>
      </div>
    );
  }

  /*
   * THE READ FAILED. Signed in, this put eight sample lessons on the shelf
   * under a line saying so - "invented data presented as real" (Lydia,
   * SCRUM-200, 28 Oct). Before the empty shelf, which would claim there are
   * none.
   */
  if (sample) {
    return (
      <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
        <h1 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
          Lesson Library
        </h1>
        <ReadFailed
          as="h2"
          title="We couldn’t load your lessons just now"
          body="They haven’t gone anywhere. Try again in a moment."
          className="mt-6"
        />
      </div>
    );
  }

  // Empty shelf - real for a live teacher with nothing uploaded yet.
  if (lessons.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 xl:p-12">
        <div className="flex max-w-[400px] flex-col items-center text-center xl:max-w-[420px]">
          <div className="flex size-20 items-center justify-center rounded-[12px] bg-nevo-cream-elevated text-nevo-violet shadow-elevation-1 xl:size-[88px]">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-10">
              <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" />
              <path d="M4 19a2 2 0 0 1 2-2h12" />
              <path d="M9 7h6" />
            </svg>
          </div>
          <h1 className="mt-6 text-[21px] font-semibold tracking-[-0.01em] text-nevo-near-black xl:mt-[26px] xl:text-[22px]">
            Nothing here yet
          </h1>
          <p className="mt-[11px] text-[15.5px] leading-[1.6] text-nevo-near-black/68 xl:mt-3 xl:text-base">
            Upload your first lesson and Nevo will get it ready for your
            students. A PDF, Word doc or slides all work.
          </p>
          <UploadButton className="mt-[22px] h-12 px-6 text-[15px] xl:mt-6 xl:h-[50px] xl:px-[22px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <h1 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
        Lesson Library
      </h1>
      {/* The read came back full: there may be lessons it could not return,
          and a library that drops them without saying so is the bug. */}
      {capped && (
        <p className="mt-2 max-w-[560px] text-[13px] leading-[1.5] text-nevo-near-black/68">
          {`Showing the first ${LIBRARY_CEILING.toLocaleString("en-GB")} of your lessons. Search only looks through these.`}
        </p>
      )}

      {/* C06's stat cards: uploaded, live, in review - no trend arrows. The
          SERVER's counts across the whole library (SCRUM-245), so they hold
          past the first page; absent rather than summed when the read did
          not come back.
          AS THE FRAME DRAWS THEM AT EACH WIDTH (SCRUM-347, item 5): a 640 row
          with 16 between at desktop, where it ran the full 936 at 14; the
          whole width at 12 on a tablet, with the tablet card's 16 padding,
          5 gap and 28 number. */}
      {live && totals && (
        <div className="mt-[18px] grid grid-cols-3 gap-3 xl:mt-[22px] xl:max-w-[640px] xl:gap-4">
          {[
            { n: totals.lessonsUploaded, label: "Lessons uploaded" },
            { n: totals.liveToClasses, label: "Live to classes" },
            { n: totals.inReview, label: "In review" },
          ].map((s) => (
            <div
              key={s.label}
              className="flex flex-col gap-[5px] rounded-[12px] bg-nevo-cream-elevated p-4 shadow-elevation-1 xl:gap-1.5 xl:px-[22px] xl:py-5"
            >
              <span className="text-[28px] leading-none font-semibold tracking-[-0.02em] text-nevo-navy xl:text-[34px]">
                {s.n.toLocaleString("en-GB")}
              </span>
              <span className="text-[12.5px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase">
                {s.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Search + upload: one row on desktop, stacked full-width on tablet */}
      <div className="mt-[18px] max-w-[1000px] xl:mt-[22px] xl:flex xl:items-center xl:gap-3.5">
        <div className="relative flex-1">
          <span
            className={cn(
              "absolute top-1/2 left-4 -translate-y-1/2",
              hasQuery ? "text-nevo-navy" : "text-nevo-near-black/68",
            )}
          >
            {SEARCH_ICON}
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lessons"
            aria-label="Search lessons"
            className={cn(
              "h-12 w-full rounded-[10px] border-[1.5px] bg-nevo-cream-elevated pr-10 pl-[42px] text-[15px] text-nevo-near-black outline-none transition-colors placeholder:text-nevo-near-black/68 focus:border-nevo-navy xl:h-[50px] xl:pr-[42px] xl:pl-11 xl:text-[15.5px]",
              hasQuery ? "border-nevo-navy" : "border-nevo-near-black/14",
            )}
          />
          {hasQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-3.5 -translate-y-1/2 cursor-pointer text-nevo-near-black/68 xl:right-[15px]"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-[17px]">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>
        <UploadButton className="mt-3 h-12 w-full shrink-0 xl:mt-0 xl:h-[50px] xl:w-auto xl:px-[22px]" />
      </div>

      {/* Secondary, and below - design's own placement. */}
      <div className="mt-2.5 max-w-[1000px] xl:mt-3">
        <BulkUploadLink className="h-10 w-full xl:h-[42px] xl:w-auto xl:px-[18px]" />
      </div>

      {/*
        Subject pills, from the shelf itself.

        These used to render over fixtures only, on the recorded grounds that
        "a live lesson carries no subject" - true at the time, and true only
        because the upload never sent one. Now they are whatever the lessons
        in hand say they are about, in the order they first appear, with All
        in front. One subject is not a filter, so the row needs two before it
        earns its place.
      */}
      {subjects.length > 2 && (
        <div className="mt-4 flex max-w-[1000px] flex-wrap gap-2 xl:mt-[18px] xl:gap-[9px]">
          {subjects.map((label: string) => (
            <button
              key={label}
              type="button"
              onClick={() => setFilter(label)}
              className={cn(
                "cursor-pointer rounded-full border px-[13px] py-[7px] text-[12.5px] transition-[transform,scale,background-color] active:scale-[0.99] xl:px-[15px] xl:py-2 xl:text-[13.5px]",
                // C06: "violet-tinted (not a solid violet fill - violet stays
                // an accent)". It was a solid navy pill.
                filter === label
                  ? "border-nevo-violet/55 bg-nevo-violet/28 font-semibold text-nevo-navy"
                  : "border-nevo-near-black/8 bg-nevo-cream-elevated font-medium text-nevo-near-black/72",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Not over the signed-in fallback: a count of sample lessons would be
          a claim about this teacher's library. */}
      {resultLine && !sample && (
        <p className="mt-3.5 text-[13.5px] text-nevo-near-black/68 xl:mt-[18px] xl:text-sm">{resultLine}</p>
      )}

      {shown.length > 0 ? (
        <div className="mt-3 grid max-w-[1000px] grid-cols-2 gap-3.5 xl:mt-3.5 xl:grid-cols-3 xl:gap-4">
          {/*
            MARKED WHEN THEY ARE NOT THIS TEACHER'S. Every other teacher
            fallback carries `data-nevo-sample`; this grid did not, so a
            failed library read put eight invented lessons in front of a
            signed-in teacher and the signed-in end-to-end check on
            /teacher/lessons passed anyway - the one assertion written to
            catch exactly this could not see it.
          */}
          <MaybeSample showing={!live} kind="teacher:library">
          {shown.map((lesson) => {
            /* C06's three card states. Parsing and failed are NOT links: the
               frame marks both `cursor:default`, and there is nothing on the
               other side of them - a failed lesson's detail page can only
               repeat that it could not be read. They also used to nest an
               anchor inside an anchor. */
            if (lesson.kind === "parsing") {
              return (
                <div
                  key={lesson.id}
                  className="flex min-h-[132px] cursor-default flex-col rounded-[12px] bg-nevo-cream-elevated p-[18px] shadow-elevation-1 xl:min-h-[158px] xl:p-5"
                >
                  <div className="flex items-center gap-[11px] xl:gap-3">
                    <span className="size-[30px] shrink-0 rounded-full border-[3px] border-nevo-navy/16 border-t-nevo-navy motion-safe:animate-spin motion-safe:[animation-duration:900ms] xl:size-[34px]" />
                    <span className="text-[14.5px] leading-[1.3] font-semibold text-nevo-near-black xl:text-[15.5px]">
                      Processing your lesson&hellip;
                    </span>
                  </div>
                  {/* Each width's own sentence (tl-c06-05): C06's tablet
                      card says it short, its desktop card says the teacher
                      can keep working. */}
                  <p className="mt-[11px] text-[13px] leading-[1.5] text-nevo-near-black/68 xl:mt-[13px] xl:text-[13.5px]">
                    <span className="xl:hidden">
                      Nevo is getting this ready. It will appear here when
                      it&rsquo;s done.
                    </span>
                    <span className="hidden xl:inline">
                      Nevo is getting this ready. You can keep working; it
                      will appear here when it&rsquo;s done.
                    </span>
                  </p>
                  <div className="flex-1" />
                  <div className="mt-3 border-t border-nevo-near-black/8 pt-2.5 text-[12.5px] text-nevo-near-black/68 xl:mt-3.5 xl:pt-3 xl:text-[13px]">
                    {lesson.footer}
                  </div>
                </div>
              );
            }

            if (lesson.kind === "failed") {
              return (
                <div
                  key={lesson.id}
                  className="flex min-h-[132px] cursor-default flex-col rounded-[12px] bg-nevo-cream-elevated p-[18px] shadow-elevation-1 xl:min-h-[158px] xl:p-5"
                >
                  <div className="flex items-start gap-[11px] xl:gap-3">
                    {/* Violet, never red - the frame is explicit. */}
                    <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[10px] bg-nevo-violet/22 text-nevo-navy xl:size-[34px]">
                      <svg width="17" height="17" className="xl:size-[19px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M6 3h9l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
                        <path d="M14 3v6h6" />
                        <path d="M9.5 13.5l5 5M14.5 13.5l-5 5" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] leading-[1.35] font-semibold text-nevo-near-black xl:text-[15.5px]">
                        This lesson couldn&rsquo;t be processed.
                      </div>
                      {/* THE REASON, WHERE THE SERVER GAVE ONE. Until 25 Sep
                          it lived on the parse run and this list has no run
                          id, so this card could only say the failure had
                          happened. Ours still stands where there is none - an
                          older deployment, or a failure with no recognised
                          cause. */}
                      <p className="mt-1 text-[13px] leading-[1.5] text-nevo-near-black/68 xl:text-[13.5px]">
                        {lesson.failureReason ?? "Nothing you did is lost."}
                      </p>
                      {/* "Reference {code}" and nothing around it (Lydia,
                          11 Nov; Hub: the same form in all five places). */}
                      {lesson.incidentId && (
                        <p className="mt-[5px] text-[12px] leading-[1.45] text-nevo-near-black/68">
                          Reference{" "}
                          <span className="font-mono text-nevo-near-black/70">
                            {lesson.incidentId}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex-1" />
                  <Link
                    href="/teacher/lessons/upload"
                    className="mt-3 inline-flex cursor-pointer items-center gap-1.5 border-t border-nevo-near-black/8 pt-2.5 text-[13.5px] font-semibold text-nevo-navy xl:mt-3.5 xl:gap-[7px] xl:pt-3 xl:text-sm"
                  >
                    <svg width="14" height="14" className="xl:size-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M12 16V4M7 9l5-5 5 5" />
                      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                    </svg>
                    Try uploading again
                  </Link>
                </div>
              );
            }

            return (
              <Link
                key={lesson.id}
                href={`/teacher/lessons/${lesson.id}`}
                className="flex min-h-[132px] cursor-pointer flex-col rounded-[12px] bg-nevo-cream-elevated p-[18px] shadow-elevation-1 transition-[filter,transform,scale] hover:brightness-[0.985] active:scale-[0.99] xl:min-h-[158px] xl:p-5"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <span className="text-[15.5px] leading-[1.3] font-semibold tracking-normal text-nevo-near-black xl:text-[16.5px] xl:tracking-[-0.01em]">
                    {lesson.title}
                  </span>
                  {lesson.needsReview ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-nevo-violet/34 py-[3px] pr-2.5 pl-[7px] text-[11px] font-semibold whitespace-nowrap text-nevo-navy xl:gap-[5px] xl:pr-[11px] xl:pl-2 xl:text-[11.5px]">
                      <svg width="11" height="11" className="xl:size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                        <circle cx="12" cy="12" r="2.6" />
                      </svg>
                      Needs review
                    </span>
                  ) : (
                    <span className={statusPillClass(lesson.status)}>
                      {lesson.status}
                    </span>
                  )}
                </div>
                <span className="mt-[7px] text-[13px] text-nevo-near-black/68 xl:mt-2 xl:text-[13.5px]">
                  {lesson.meta}
                </span>
                <div className="flex-1" />
                <div className="mt-3 border-t border-nevo-near-black/8 pt-2.5 text-[12.5px] text-nevo-near-black/68 xl:mt-3.5 xl:pt-3 xl:text-[13px]">
                  {lesson.footer}
                </div>
              </Link>
            );
          })}
          </MaybeSample>
        </div>
      ) : (
        // C06's own no-match card, naming what found nothing.
        <div className="mt-3.5 max-w-none rounded-[12px] bg-nevo-cream-elevated p-[22px] text-sm leading-[1.5] text-nevo-near-black/68 shadow-[0_2px_8px_rgba(0,0,0,0.06)] xl:mt-4 xl:max-w-[520px] xl:p-7 xl:text-[15px] xl:leading-[1.55]">
          {`No lessons match ${noMatchWhat}. Try another subject or clear the search.`}
        </div>
      )}
    </div>
  );
}
