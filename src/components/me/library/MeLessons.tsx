"use client";

import { useMemo, useState } from "react";
import { BookOpen, Calculator, Check, Leaf, Search, type LucideIcon } from "lucide-react";
import { NevoKeyboard, useNevoKeyboardDock } from "@/components/shared";
import { EmptyArt, TAB_FILL, TAB_PAGE, TAB_TITLE, TabEmpty } from "@/components/student/Shell/TabPage";
import {
  isOpenableLesson,
  isPreparingLesson,
  lessonStatusOf,
  type MeLesson,
  type MeLessonStatus,
} from "@/lib/api/me/library";
import { cn } from "@/lib/utils";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { MeLessonPreview, timeLine } from "./MeLessonPreview";
import { MeUploadEntry } from "./MeUploadEntry";
import { ME_UPLOAD_WORDS, said } from "./uploadWords";
import { useMeLibraryLessons } from "./useMeLibraryLessons";

/**
 * /ME'S LESSONS TAB (plan item 4): frame 20, as the Individual Learner set
 * draws it.
 *
 *  - the learner's own lessons, grouped by subject where the upload named
 *    one, newest first as the server sends them;
 *  - each card marked with where the learner is (ME-K18, 0cc6e3a: each
 *    lesson's own `progress`) - completed, in progress or not started, as
 *    20 draws them - and 20's chips to narrow by it. A lesson the server
 *    sends no progress for, or a status this tab does not know, has no mark
 *    and is under All only (rule 5);
 *  - the search, with the frame's own no-match state, and a chip with
 *    nothing under it in 29's /me words, each clearing what it names;
 *  - the preview (21, `MeLessonPreview`, which Home opens too).
 *
 * NO PARTWAY FILL: the progress row carries no fraction, so the in-progress
 * mark is 20's plain ring, never a fill that reads as an amount.
 *
 * A LESSON STILL BEING PREPARED is its card with Lydia's "Being prepared" in
 * place of its time (M10, 8 Dec), and does not open: there is nothing to
 * open yet. The list is read again while one is (`useMeLibraryLessons`, which
 * Home shares), so the card becomes the lesson without the tab reopening.
 * LEFT OUT UNTIL DRAWN (ME-D11): a lesson that could not be prepared. Missing
 * is better than untrue.
 *
 * NO LESSONS YET: 29's /me "Lessons (No lessons)", its figure and Lydia's
 * line (M49, `ME_HELD_WORDS.lessonsNone`). The frame still carries the
 * school's "Your lessons will show up here soon", which is not true on /me:
 * nothing arrives unless the learner uploads it. Until she gives the line the
 * tab says nothing under its heading - and a list that cannot be read never
 * says it (rule 5).
 */

/**
 * The card's mark for a subject - the school card's own three, and its book
 * for anything else. A /me subject is free text ("Biology"), so most land on
 * the book. Kept here rather than imported from `lessonCatalog`, which
 * carries the school's sample catalogue with it.
 */
const SUBJECT_ICON: Record<string, LucideIcon> = {
  Mathematics: Calculator,
  English: BookOpen,
  Science: Leaf,
};

type Filter = "all" | MeLessonStatus;

/** Frame 20's chips, in sentence case as every place that names a status says it (D127). */
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "in_progress", label: "In progress" },
  { id: "not_started", label: "Not started" },
  { id: "completed", label: "Completed" },
];

/** 29's /me words for a chip with nothing under it. */
const FILTERED_EMPTY: Record<MeLessonStatus, string> = {
  in_progress: "Nothing in progress right now.",
  not_started: "Nothing waiting.",
  completed: "No completed lessons yet",
};

/**
 * Where the learner is with a lesson, for its mark and its chip. A lesson
 * still being prepared has none yet: it cannot be started.
 */
function statusOf(lesson: MeLesson): MeLessonStatus | null {
  return isPreparingLesson(lesson) ? null : lessonStatusOf(lesson);
}

type ListState =
  | { kind: "reading" }
  | { kind: "unread" }
  | { kind: "ready"; lessons: MeLesson[] };

export function MeLessons() {
  const read = useMeLibraryLessons();
  const list = useMemo<ListState>(
    () => (read.kind === "read" ? { kind: "ready", lessons: read.lessons.filter(isListed) } : read),
    [read],
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [preview, setPreview] = useState<MeLesson | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const kb = useNevoKeyboardDock();

  const groups = useMemo(() => {
    if (list.kind !== "ready") return [];
    const q = query.trim().toLowerCase();
    const bySubject = new Map<string, MeLesson[]>();
    for (const lesson of list.lessons) {
      if (q && !lesson.title.toLowerCase().includes(q)) continue;
      if (filter !== "all" && statusOf(lesson) !== filter) continue;
      // Blank is not a subject: no heading rather than an empty or invented one.
      const key = lesson.subject?.trim() ?? "";
      bySubject.set(key, [...(bySubject.get(key) ?? []), lesson]);
    }
    return [...bySubject.entries()];
  }, [list, query, filter]);

  const state =
    list.kind !== "ready" ? list.kind : list.lessons.length === 0 ? "none" : "list";
  // What is narrowing an empty list, named in the frames' words, each with the
  // control that clears exactly that (the school's tab, LessonsTab): a search
  // typed is the search's state; a chip alone is the chip's, centred (29).
  const searching = query.trim().length > 0;
  const chipEmpty = state === "list" && groups.length === 0 && !searching && filter !== "all";
  const noneLine =
    state === "none" && said(ME_HELD_WORDS.lessonsNone) ? ME_HELD_WORDS.lessonsNone : null;

  return (
    <div data-me-lessons={state} className={cn(TAB_PAGE, (chipEmpty || noneLine) && TAB_FILL)}>
      <h1 className={`${TAB_TITLE} leading-[normal]`}>Lessons</h1>

      {/* In every state: nothing to list is when the way in matters most.
          Draws nothing until the upload's words are ruled. */}
      <MeUploadEntry />

      {noneLine && (
        // 29's /me "Lessons (No lessons)": the frame's figure, under the way in.
        <TabEmpty
          art={
            <EmptyArt
              src="/illustrations/empty-lessons-cut.png"
              className="h-[200px] md:h-[240px] xl:h-[250px]"
            />
          }
          line={noneLine}
        />
      )}

      {state === "list" && (
        <>
          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-nevo-near-black/68"
              strokeWidth={2}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={kb.onFocus}
              onBlur={kb.onBlur}
              // A.12: the Nevo Keyboard on touch, as on the school's tab.
              inputMode="none"
              placeholder="Search lessons"
              aria-label="Search lessons"
              className="h-[46px] w-full rounded-[10px] border-[1.5px] border-nevo-near-black/16 bg-nevo-cream-elevated pr-3.5 pl-[42px] text-[15px] text-nevo-near-black outline-none transition-colors focus:border-nevo-navy"
            />
          </div>

          {kb.open && (
            <NevoKeyboard
              layout="qwerty"
              onKey={(c) => setQuery((q) => q + c)}
              onBackspace={() => setQuery((q) => q.slice(0, -1))}
              onReturn={kb.close}
              className="fixed inset-x-0 bottom-0 z-40"
            />
          )}

          {/* Frame 20's chips, as the school's tab draws them. */}
          <div className="mt-3 flex flex-wrap gap-2">
            {FILTERS.map(({ id, label }) => {
              const on = filter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-11 shrink-0 cursor-pointer items-center rounded-full border-[1.5px] px-4 text-[13px] font-medium whitespace-nowrap transition-colors",
                    on
                      ? "border-nevo-navy bg-nevo-navy text-nevo-cream"
                      : "border-nevo-near-black/20 bg-transparent text-nevo-near-black hover:border-nevo-near-black/35",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {chipEmpty ? (
            // 29's /me "Lessons (Filtered)": the heading alone over the
            // thinking figure, and the way back to everything.
            <TabEmpty
              art={<EmptyArt src="/illustrations/empty-search.png" className="h-[210px] md:h-[240px] xl:h-[250px]" />}
              line={FILTERED_EMPTY[filter]}
            >
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="mt-5 h-11 cursor-pointer rounded-[10px] px-5 text-[15px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6 md:mt-[22px]"
              >
                Clear filter
              </button>
            </TabEmpty>
          ) : groups.length === 0 ? (
            // Nevo Lessons Frame, a search that finds nothing, over the frame's
            // own figure (`illustration-empty-search.png`, hand to chin).
            <div className="flex flex-col items-center px-6 pt-11 pb-6 text-center">
              <EmptyArt src="/illustrations/empty-search.png" className="h-[170px]" />
              <h2 className="mt-5 text-lg leading-[normal] font-medium text-nevo-near-black">
                No lessons match your search
              </h2>
              <p className="mt-1.5 max-w-[280px] text-sm leading-[1.5] text-nevo-near-black/68">
                Try a different word, or clear the search to see everything.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-5 h-11 cursor-pointer rounded-[10px] px-[22px] text-[15px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="mt-6">
              {groups.map(([subject, lessons]) => (
                <section key={subject} className="mb-7">
                  {subject && (
                    <h2 className="mb-3 py-1.5 text-lg leading-[normal] font-semibold text-nevo-near-black">
                      {subject}
                    </h2>
                  )}
                  <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3">
                    {lessons.map((lesson) => (
                      <LessonCard
                        key={lesson.id}
                        lesson={lesson}
                        onOpen={() => {
                          setPreview(lesson);
                          setPreviewOpen(true);
                        }}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          <MeLessonPreview lesson={preview} open={previewOpen} onOpenChange={setPreviewOpen} />
        </>
      )}
    </div>
  );
}

/** On the tab: ready to open, or still being prepared while its words are in. */
function isListed(lesson: MeLesson): boolean {
  return isOpenableLesson(lesson) || (isPreparingLesson(lesson) && said(ME_UPLOAD_WORDS.card));
}

const CARD =
  "relative flex flex-col overflow-hidden rounded-[12px] bg-nevo-cream-elevated text-left shadow-elevation-1";

/**
 * The Lessons frame's card, marked with where the learner is (`StatusMark`).
 * A lesson still being prepared is the same card, not pressable, saying so,
 * with no mark.
 */
function LessonCard({ lesson, onOpen }: { lesson: MeLesson; onOpen: () => void }) {
  const subject = lesson.subject?.trim();
  const Icon = (subject ? SUBJECT_ICON[subject] : undefined) ?? SUBJECT_ICON.English;
  const status = statusOf(lesson);
  const inside = (line: string) => (
    <>
      {status && <StatusMark status={status} />}
      <div className="h-[5px] bg-nevo-violet/70" />
      <div className="p-4">
        <span className="flex size-10 items-center justify-center rounded-[10px] bg-nevo-cream text-nevo-navy">
          <Icon className="size-5" strokeWidth={2} />
        </span>
        <p className="mt-3 text-[15px] font-semibold leading-[1.3] text-nevo-near-black">
          {lesson.title}
        </p>
        <p className="mt-1.5 text-[13px] text-nevo-near-black/68">{line}</p>
      </div>
    </>
  );
  if (isPreparingLesson(lesson)) {
    return (
      <div data-lesson-preparing="" className={CARD}>
        {inside(ME_UPLOAD_WORDS.card ?? "")}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CARD} cursor-pointer transition-transform active:scale-[0.98]`}
    >
      {inside(timeLine(lesson))}
    </button>
  );
}

/**
 * Frame 20's mark in the card's corner, as the school's tab draws it: a navy
 * disc with a check for a finished lesson, the violet ring for one in
 * progress, a faint ring for one not started. Named for a screen reader by
 * its chip's words.
 */
function StatusMark({ status }: { status: MeLessonStatus }) {
  if (status === "completed") {
    return (
      <span
        role="img"
        aria-label="Completed"
        className="absolute top-3 right-3 flex size-5 items-center justify-center rounded-full bg-nevo-navy"
      >
        <Check className="size-3 text-nevo-cream" strokeWidth={3} aria-hidden />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={status === "in_progress" ? "In progress" : "Not started"}
      className={cn(
        "absolute top-3 right-3 size-5 rounded-full border-2",
        status === "in_progress" ? "border-nevo-violet" : "border-nevo-near-black/28",
      )}
    />
  );
}
