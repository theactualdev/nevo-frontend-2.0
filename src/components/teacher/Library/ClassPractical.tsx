"use client";

import { useState } from "react";
import { lessonsApi, type LessonSegment } from "@/lib/api/lessons";
import { useStillHere } from "@/hooks/useStillHere";
import { cn } from "@/lib/utils";

/**
 * C26: MARKING AN ACTIVITY AS A CLASS PRACTICAL, where the teacher already is.
 *
 * The frame's own note: the control "sits on the activity itself, where the
 * teacher is already looking at the lesson - no separate screen". C06b's
 * section list is that place, in both its states. Once marked, the section
 * carries a quiet tag and the line under it says what that allows.
 *
 * L121 (Lydia, 1 Dec): a bare mark saves and the details stay optional -
 * "Blocking the save turns an optional record into a toll. No new screen."
 * So one tap sends `{suitable: true}` and nothing else, and there is no
 * materials or requirements form.
 *
 * "SAVED TO JSS 2A'S CLASS PRACTICALS" NAMES EVERY CLASS (Lydia, L153, 8
 * Dec). The mark is saved on the lesson SECTION, and each class the lesson is
 * open to reads it as one of its practicals (S63 part 1), so the line is true
 * for every one of them, and names them all. A lesson open to no class says
 * nothing about where it is saved.
 *
 * LEFT OUT: "See class practicals". There is no list screen to open, and L121
 * says no new screen.
 */

/**
 * Whether a section has an activity to run: steps, as the server tests it.
 * Without them the mark is refused (409 `class_practical_requires_activity`),
 * so the control is not drawn at all.
 */
export function hasActivity(segment: Pick<LessonSegment, "interactiveVariant">): boolean {
  const variant = segment.interactiveVariant as { steps?: unknown } | null | undefined;
  return Array.isArray(variant?.steps) && variant.steps.length > 0;
}

/** The frame's line under a marked section, word for word. */
export const PRACTICAL_LINE =
  "Run it with the whole class, or let students do it on their own as usual.";

/**
 * Where a marked section is saved: the frame's "Saved to JSS 2A's class
 * practicals", every class the lesson is open to named in it. Null for none.
 */
export function savedLine(classNames: readonly string[]): string | null {
  const names = classNames.map((name) => name.trim()).filter(Boolean);
  if (names.length === 0) return null;
  const owners = names.map((name) => `${name}'s`);
  const listed =
    owners.length === 1
      ? owners[0]
      : `${owners.slice(0, -1).join(", ")} and ${owners[owners.length - 1]}`;
  return `Saved to ${listed} class practicals`;
}

/** A mark or a removal that did not save. Nothing changed, so it says so. */
export const PRACTICAL_FAILED = "That didn’t save, and nothing has changed. Try again in a moment.";

export interface ClassPracticalState {
  marked: boolean;
  /** Marked in this visit, so the tag arrives rather than simply being there. */
  justMarked: boolean;
  saving: boolean;
  failed: boolean;
  mark: () => void;
  remove: () => void;
}

/**
 * The section's mark: the server's decision until this visit writes one,
 * then what the write returned. Never assumed - a failed write leaves the
 * mark where it was.
 */
export function useClassPractical(lessonId: string, segment: LessonSegment): ClassPracticalState {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [justMarked, setJustMarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const here = useStillHere();

  const save = async (suitable: boolean) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      const result = await lessonsApi.setClassPractical(lessonId, segment.id, { suitable });
      if (!here.current) return;
      setSaved(result.suitable);
      setJustMarked(result.suitable);
    } catch {
      if (!here.current) return;
      setFailed(true);
    } finally {
      if (here.current) setSaving(false);
    }
  };

  return {
    marked: saved ?? segment.classPractical?.suitable === true,
    justMarked,
    saving,
    failed,
    mark: () => void save(true),
    remove: () => void save(false),
  };
}

function PersonGlyph({ size, plus = false }: { size: number; plus?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={plus ? 1.9 : 2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      {plus && <path d="M19 8v6M22 11h-6" />}
    </svg>
  );
}

/** Beside the section's title once it is marked. */
export function ClassPracticalTag({ popped }: { popped: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-nevo-navy px-2.5 py-[3px] text-[11.5px] font-semibold whitespace-nowrap text-nevo-cream",
        popped && "animate-nevo-pop",
      )}
    >
      <PersonGlyph size={11} />
      Class practical
    </span>
  );
}

/**
 * Under the section: the mark, or where it is saved, what a mark allows and
 * the way to take it off.
 */
export function ClassPracticalControl({
  practical,
  classNames = [],
}: {
  practical: ClassPracticalState;
  /** The classes the lesson is open to. */
  classNames?: readonly string[];
}) {
  const { marked, saving, failed, mark, remove } = practical;
  const saved = savedLine(classNames);
  return (
    <div className="mt-3.5">
      {marked ? (
        <>
          <div className="flex items-start gap-[11px] rounded-[10px] bg-nevo-violet/16 px-[15px] py-[13px]">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
              className="mt-px shrink-0 text-nevo-navy"
            >
              <path d="M20 6L9 17l-5-5" />
            </svg>
            <div className="min-w-0">
              {saved && (
                <p className="text-[13.5px] font-semibold text-nevo-near-black">{saved}</p>
              )}
              <p
                className={cn(
                  "text-[13px] leading-[1.5] text-nevo-near-black/70",
                  saved && "mt-[3px]",
                )}
              >
                {PRACTICAL_LINE}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={remove}
            disabled={saving}
            aria-busy={saving || undefined}
            className="mt-3 inline-flex h-9 cursor-pointer items-center text-[13px] font-semibold text-nevo-navy underline-offset-2 hover:underline disabled:cursor-default disabled:opacity-60"
          >
            Remove from class practicals
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={mark}
          disabled={saving}
          aria-busy={saving || undefined}
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border-[1.5px] border-nevo-navy/30 px-[15px] text-[13.5px] font-semibold text-nevo-navy transition-colors hover:bg-nevo-navy/5 disabled:cursor-default disabled:opacity-60"
        >
          <PersonGlyph size={15} plus />
          Mark as a class practical
        </button>
      )}
      {failed && (
        <p role="status" className="mt-2.5 text-[13px] leading-[1.45] text-nevo-violet-text">
          {PRACTICAL_FAILED}
        </p>
      )}
    </div>
  );
}
