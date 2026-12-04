"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Calculator, Leaf, Search, XIcon, type LucideIcon } from "lucide-react";
import { Button, NevoKeyboard, useNevoKeyboardDock } from "@/components/shared";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { EmptyArt, TAB_PAGE, TAB_TITLE } from "@/components/student/Shell/TabPage";
import { meLessonHref, meLibraryApi, type MeLesson } from "@/lib/api/me/library";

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
 *  - the preview (21) with its title, subject, time and the lesson's own
 *    description, and its one button, which opens the player at
 *    `/me/lessons/<id>` - the player resumes a lesson stopped part-way itself
 *    (17h).
 *
 * The richer version is filed with Teslim (the learner's progress on each
 * lesson) and the reduced card goes to Lydia to confirm.
 *
 * LEFT OUT UNTIL THEY ARE DRAWN (ME-D11): lessons still being prepared and
 * lessons that could not be. Missing is better than untrue.
 *
 * NO EMPTY LINE YET. 29's /me "Lessons (No lessons)" still carries the
 * school's "Your lessons will show up here soon", which is not true on /me:
 * nothing arrives unless the learner uploads it. Lydia is asked whether it
 * takes Home's /me line; until then the tab says nothing under its heading.
 * The same for a list that cannot be read (rule 5).
 */

/** Ready to open. `completed_with_review` opens the same way: no teacher waits on it. */
const OPENABLE: ReadonlySet<MeLesson["status"]> = new Set(["completed", "completed_with_review"]);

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

type ListState =
  | { kind: "reading" }
  | { kind: "unread" }
  | { kind: "ready"; lessons: MeLesson[] };

export function MeLessons() {
  const [list, setList] = useState<ListState>({ kind: "reading" });
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<MeLesson | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const kb = useNevoKeyboardDock();

  useEffect(() => {
    let cancelled = false;
    meLibraryApi
      .lessons()
      .then((rows) => {
        if (!cancelled) {
          setList({ kind: "ready", lessons: rows.filter((l) => OPENABLE.has(l.status)) });
        }
      })
      .catch(() => {
        if (!cancelled) setList({ kind: "unread" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
      <h1 className={TAB_TITLE}>Lessons</h1>

      {state === "list" && (
        <>
          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-nevo-near-black/42"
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
            // Nevo Lessons Frame, a search that finds nothing.
            <div className="flex flex-col items-center px-6 pt-11 pb-6 text-center">
              <EmptyArt src="/illustrations/empty-lessons.png" className="h-[170px]" />
              <h2 className="mt-5 text-lg font-medium text-nevo-near-black">
                No lessons match your search
              </h2>
              <p className="mt-1.5 max-w-[280px] text-sm leading-[1.5] text-nevo-near-black/60">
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
                    <h2 className="mb-3 py-1.5 text-lg font-semibold text-nevo-near-black">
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

          <PreviewSheet lesson={preview} open={previewOpen} onOpenChange={setPreviewOpen} />
        </>
      )}
    </div>
  );
}

/** The Lessons frame's card, with no progress mark: the contract carries none. */
function LessonCard({ lesson, onOpen }: { lesson: MeLesson; onOpen: () => void }) {
  const subject = lesson.subject?.trim();
  const Icon = (subject ? SUBJECT_ICON[subject] : undefined) ?? SUBJECT_ICON.English;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative flex cursor-pointer flex-col overflow-hidden rounded-[12px] bg-nevo-cream-elevated text-left shadow-elevation-1 transition-transform active:scale-[0.98]"
    >
      <div className="h-[5px] bg-nevo-violet/70" />
      <div className="p-4">
        <span className="flex size-10 items-center justify-center rounded-[10px] bg-nevo-cream text-nevo-navy">
          <Icon className="size-5" strokeWidth={2} />
        </span>
        <p className="mt-3 text-[15px] font-semibold leading-[1.3] text-nevo-near-black">
          {lesson.title}
        </p>
        <p className="mt-1.5 text-[13px] text-nevo-near-black/60">{timeLine(lesson)}</p>
      </div>
    </button>
  );
}

/**
 * Frame 21 without what it says about the learner's progress: no partway
 * line or bar, and no finished row. Its button is the frame's "Start"; the
 * player picks a stopped lesson up where it was left (17h).
 */
function PreviewSheet({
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

        <SheetTitle className="text-[23px] font-semibold tracking-[-0.01em] text-nevo-near-black sm:text-2xl">
          {lesson.title}
        </SheetTitle>

        <div className="mt-3 flex items-center gap-2.5 sm:mt-3.5">
          {subject && (
            <span className="rounded-full bg-nevo-violet/25 px-3 py-1 text-[13px] text-nevo-navy">
              {subject}
            </span>
          )}
          <span className="text-sm text-nevo-near-black/60">
            {timeLine(lesson).replace(/\bmin\b/, "minutes")}
          </span>
        </div>

        {description && (
          <p className="mt-[18px] text-[15px] leading-[1.6] text-nevo-near-black sm:text-base">
            {description}
          </p>
        )}

        <Button className="mt-7 w-full text-base" onClick={() => router.push(meLessonHref(lesson.id))}>
          Start
        </Button>
      </SheetContent>
    </Sheet>
  );
}
