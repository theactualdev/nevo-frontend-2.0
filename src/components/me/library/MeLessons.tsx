"use client";

import { useMemo, useState } from "react";
import { BookOpen, Calculator, Leaf, Search, type LucideIcon } from "lucide-react";
import { NevoKeyboard, useNevoKeyboardDock } from "@/components/shared";
import { EmptyArt, TAB_PAGE, TAB_TITLE } from "@/components/student/Shell/TabPage";
import { isOpenableLesson, isPreparingLesson, type MeLesson } from "@/lib/api/me/library";
import { MeLessonPreview, timeLine } from "./MeLessonPreview";
import { MeUploadEntry } from "./MeUploadEntry";
import { ME_UPLOAD_WORDS, said } from "./uploadWords";
import { useMeLibraryLessons } from "./useMeLibraryLessons";

/**
 * /ME'S LESSONS TAB, REDUCED (plan item 4; the Hub's ruling (c), 3 Dec 22:55Z).
 *
 * Frames 20 and 21 are the school's, and they draw what the learner has done
 * with each lesson: a progress mark on every card, chips for In progress, Not
 * started and Completed, and the preview's partway bar and finished row. /me's
 * `GET /lessons` says none of that - its `status` is the PREPARATION's - so
 * this draws what the contract supports and nothing it would have to guess:
 *
 *  - the learner's own lessons, grouped by subject where the upload named
 *    one, newest first as the server sends them;
 *  - each card with no progress mark, and no status chips; the search kept,
 *    with the frame's own no-match state;
 *  - the preview (21, `MeLessonPreview`, which Home opens too).
 *
 * The richer version is filed with Teslim (the learner's progress on each
 * lesson) and the reduced card goes to Lydia to confirm.
 *
 * A LESSON STILL BEING PREPARED is its card with Lydia's "Being prepared" in
 * place of its time (M10, 8 Dec), and does not open: there is nothing to
 * open yet. The list is read again while one is (`useMeLibraryLessons`, which
 * Home shares), so the card becomes the lesson without the tab reopening.
 * LEFT OUT UNTIL DRAWN (ME-D11): a lesson that could not be prepared. Missing
 * is better than untrue.
 *
 * NO EMPTY LINE YET. 29's /me "Lessons (No lessons)" still carries the
 * school's "Your lessons will show up here soon", which is not true on /me:
 * nothing arrives unless the learner uploads it. Lydia is asked whether it
 * takes Home's /me line; until then the tab says nothing under its heading.
 * The same for a list that cannot be read (rule 5).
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
  const [preview, setPreview] = useState<MeLesson | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const kb = useNevoKeyboardDock();

  const groups = useMemo(() => {
    if (list.kind !== "ready") return [];
    const q = query.trim().toLowerCase();
    const bySubject = new Map<string, MeLesson[]>();
    for (const lesson of list.lessons) {
      if (q && !lesson.title.toLowerCase().includes(q)) continue;
      // Blank is not a subject: no heading rather than an empty or invented one.
      const key = lesson.subject?.trim() ?? "";
      bySubject.set(key, [...(bySubject.get(key) ?? []), lesson]);
    }
    return [...bySubject.entries()];
  }, [list, query]);

  const state =
    list.kind !== "ready" ? list.kind : list.lessons.length === 0 ? "none" : "list";

  return (
    <div data-me-lessons={state} className={TAB_PAGE}>
      <h1 className={`${TAB_TITLE} leading-[normal]`}>Lessons</h1>

      {/* In every state: nothing to list is when the way in matters most.
          Draws nothing until the upload's words are ruled. */}
      <MeUploadEntry />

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

          {groups.length === 0 ? (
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
 * The Lessons frame's card, with no progress mark: the contract carries none.
 * A lesson still being prepared is the same card, not pressable, saying so.
 */
function LessonCard({ lesson, onOpen }: { lesson: MeLesson; onOpen: () => void }) {
  const subject = lesson.subject?.trim();
  const Icon = (subject ? SUBJECT_ICON[subject] : undefined) ?? SUBJECT_ICON.English;
  const inside = (line: string) => (
    <>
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
