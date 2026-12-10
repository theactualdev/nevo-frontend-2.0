"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { classesApi } from "@/lib/api/classes";
import { useClassSummaries } from "@/hooks/useClassSummaries";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTeacherClasses } from "@/hooks/useTeacherClasses";
import { useTeacherHome } from "@/hooks/useTeacherHome";
import { SampleRegion } from "@/components/shared/SampleRegion";
import {
  listSummary,
  SummaryDot,
  summaryTone,
} from "@/components/teacher/shared/ClassSummary";
import { ReadFailed } from "@/components/teacher/shared/ReadFailed";
import { classesOnce, type MyClass } from "@/lib/classes/classesOnce";
import { SCHOOL_LINE } from "@/lib/mocks/teacherClasses";

/**
 * My Classes list (C05 / `Nevo Teacher Classes` frame). Desktop: a 3-column
 * grid of class cards with the summary row under a divider. Tablet: cards
 * stack to one column as horizontal rows (name + meta left, summary right).
 * No classes yet renders the calm empty state - assignment is the admin's job,
 * never a dead end.
 *
 * Data is live-first via useTeacherClasses, and a real class is never
 * dressed in a fixture: live classes render as their own cards linking to
 * their real id, and the fixture cards appear only when there is no live list
 * at all - in which case the page says so.
 *
 * A live card is C05's: the name, the subjects, the headcount, and the summary
 * line the class page's own header counts give (`useClassSummaries`). One card
 * per CLASS - a class taught for two subjects is two assignments, and showed
 * twice. A class that couldn't be counted has no summary row rather than an
 * "Everyone on track" nobody read.
 */

/** "Mathematics · English", "16 students", or both - whichever are known. */
function metaParts(c: MyClass, headcount: number | undefined): string[] {
  const parts: string[] = [];
  if (c.subjects.length > 0) parts.push(c.subjects.join(" · "));
  if (headcount !== undefined) {
    parts.push(`${headcount} ${headcount === 1 ? "student" : "students"}`);
  }
  return parts;
}

export function ClassesList() {
  const { classes, liveClasses, sample, live, loading } = useTeacherClasses();
  const byClass = classesOnce(liveClasses);
  const summaries = useClassSummaries(byClass.map((c) => c.classId));
  /**
   * HEADCOUNT, from the one read that carries it.
   *
   * `AssignedClassResponse` - what this list is built from - has no
   * studentCount, so the live card said "Synced from your school" where the
   * sample card beside it said "28 students". The count IS on the wire:
   * `ClassLearningPulseResponse.studentCount` is a required integer on
   * `GET /api/v1/teachers/me/home`, keyed by the same `classId`.
   *
   * That is a second request on this page, because `useLiveQuery` has no cache
   * or in-flight dedupe, so the home read this page would otherwise not make is
   * genuinely extra. One request for a number on every card is the right trade;
   * the alternative is `classStudents()` per class, which is N.
   *
   * Deliberately NOT gated on the home read succeeding: a class simply missing
   * from the pulse keeps the old line rather than showing a wrong number.
   */
  const { pulse } = useTeacherHome();
  /*
   * THE TERM ON THE SCHOOL LINE (backlog item 6; Teslim T11, 21 Nov): C05's
   * "Brightgate Academy · Second term". It is the school's, carried on every
   * class's own read, so one of this teacher's classes answers it. Null - no
   * term dates set - and a failed read both leave the line as the school
   * alone: no term guessed at.
   */
  const firstClassId = byClass[0]?.classId ?? null;
  const [term, setTerm] = useState<string | null>(null);
  useEffect(() => {
    if (!firstClassId) return;
    let alive = true;
    classesApi
      .get(firstClassId)
      .then((c) => {
        if (alive) setTerm(c.term?.trim() || null);
      })
      .catch(() => {
        if (alive) setTerm(null);
      });
    return () => {
      alive = false;
    };
  }, [firstClassId]);
  const headcounts = new Map(pulse.map((p) => [p.classId, p.studentCount]));
  const identity = useCurrentUser();

  if (classes.length === 0 && liveClasses.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 xl:p-12">
        <div className="flex max-w-[380px] flex-col items-center text-center xl:max-w-[400px]">
          <div className="flex size-20 items-center justify-center rounded-[12px] bg-nevo-cream-elevated text-nevo-violet shadow-elevation-1 xl:size-[88px]">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="xl:size-10">
              <circle cx="9" cy="8" r="3" />
              <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
              <path d="M17 6.5a3 3 0 0 1 0 6" />
              <path d="M18.5 20a6.5 6.5 0 0 0-3.2-5.6" />
            </svg>
          </div>
          <h1 className="mt-6 text-[21px] font-semibold tracking-[-0.01em] text-nevo-near-black xl:mt-[26px] xl:text-[22px]">
            Your classes will appear here once assigned
          </h1>
          <p className="mt-[11px] text-[15.5px] leading-[1.6] text-nevo-near-black/68 xl:mt-3 xl:text-base">
            This usually happens before your first sign-in. If it&rsquo;s
            taking a while, your school admin can set it up.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[1000px]">
        <h1 className="text-[23px] font-semibold tracking-[-0.015em] text-nevo-near-black xl:text-[26px]">
          My Classes
        </h1>
        {/* The real school from `users/me`; the fixture line, term and all,
            belongs only to the designed screens. Absent beats invented.
            `!loading` is load-bearing, not defensive: `live` is false while the
            read is in flight as well as after it fails, so without it a real
            teacher watched the fixture's "· Second term" school line sit under
            their own heading for the whole window - 1.0-5.6s on this backend -
            before their school replaced it. That is the exact flash
            `useTeacherClasses.loading` was added for, and this was the one
            consumer still reading `live` alone. */}
        {(identity?.school ?? (!live && !loading && !sample && SCHOOL_LINE)) && (
          <p className="mt-[7px] text-sm text-nevo-near-black/68 xl:mt-2 xl:text-[15px]">
            {identity?.school
              ? term
                ? `${identity.school} · ${term}`
                : identity.school
              : SCHOOL_LINE}
          </p>
        )}

        {/* Loading is not failure and is not the designed screen: hold the
            window with skeletons rather than three invented classes. */}
        {loading && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[132px] animate-pulse rounded-[12px] bg-nevo-cream-elevated"
              />
            ))}
          </div>
        )}

        {/* Sample data must never pass for a roster, and signed in it is not
            shown at all now - not even labelled (Lydia, SCRUM-200, 28 Oct). */}
        {sample && (
          <ReadFailed
            as="h2"
            title="We couldn’t load your classes just now"
            body="They haven’t gone anywhere. Try again in a moment."
            className="mt-6"
          />
        )}

        {/* Desktop grid */}
        <div className="mt-6 hidden grid-cols-3 gap-4 xl:grid">
          {!loading && !sample && classes.length > 0 && (
            <SampleRegion kind="teacher:classes-list">
              {classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/teacher/classes/${c.id}`}
                  className="flex cursor-pointer flex-col rounded-[12px] bg-nevo-cream-elevated p-6 shadow-elevation-1 transition-[filter,transform,scale] hover:brightness-[0.985] active:scale-[0.99]"
                >
                  <span className="text-[19px] font-semibold tracking-[-0.01em] text-nevo-near-black">
                    {c.name}
                  </span>
                  <span className="mt-[5px] text-[13.5px] text-nevo-near-black/68">
                    {c.subjects}
                  </span>
                  <span className="mt-0.5 text-[13.5px] text-nevo-near-black/68">
                    {c.count} students
                  </span>
                  <div className="mt-[18px] flex items-center gap-[9px] border-t border-nevo-near-black/8 pt-4">
                    <SummaryDot tone={c.summaryTone} />
                    <span className="text-sm text-nevo-near-black/72">
                      {c.summary}
                    </span>
                  </div>
                </Link>
              ))}
            </SampleRegion>
          )}
          {byClass.map((c) => {
            const counts = summaries.counts.get(c.classId);
            const headcount = headcounts.get(c.classId);
            return (
              <Link
                key={c.classId}
                href={`/teacher/classes/${c.classId}`}
                className="flex cursor-pointer flex-col rounded-[12px] bg-nevo-cream-elevated p-6 shadow-elevation-1 transition-[filter,transform,scale] hover:brightness-[0.985] active:scale-[0.99]"
              >
                <span className="text-[19px] font-semibold tracking-[-0.01em] text-nevo-near-black">
                  {c.className}
                </span>
                {c.subjects.length > 0 && (
                  <span className="mt-[5px] text-[13.5px] text-nevo-near-black/68">
                    {c.subjects.join(" · ")}
                  </span>
                )}
                <span
                  className={
                    c.subjects.length > 0
                      ? "mt-0.5 text-[13.5px] text-nevo-near-black/68"
                      : "mt-[5px] text-[13.5px] text-nevo-near-black/68"
                  }
                >
                  {headcount !== undefined
                    ? `${headcount} ${headcount === 1 ? "student" : "students"}`
                    : "Synced from your school"}
                </span>
                {counts ? (
                  <div className="mt-[18px] flex items-center gap-[9px] border-t border-nevo-near-black/8 pt-4">
                    <SummaryDot tone={summaryTone(counts)} />
                    <span className="text-sm text-nevo-near-black/72">
                      {listSummary(counts)}
                    </span>
                  </div>
                ) : (
                  summaries.loading && (
                    <div className="mt-[18px] border-t border-nevo-near-black/8 pt-4">
                      <div className="h-3.5 w-32 animate-pulse rounded bg-nevo-cream-inset" />
                    </div>
                  )
                )}
              </Link>
            );
          })}
        </div>

        {/* Tablet: stacked horizontal cards */}
        <div className="mt-5 flex flex-col gap-3 xl:hidden">
          {!loading && !sample && classes.length > 0 && (
            <SampleRegion kind="teacher:classes-list">
              {classes.map((c) => (
                <Link
                  key={c.id}
                  href={`/teacher/classes/${c.id}`}
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-[12px] bg-nevo-cream-elevated px-[22px] py-5 shadow-elevation-1 transition-[filter,transform,scale] hover:brightness-[0.985] active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <span className="text-[17px] font-semibold text-nevo-near-black">
                      {c.name}
                    </span>
                    <div className="mt-1 text-[13px] text-nevo-near-black/68">
                      {c.subjects} · {c.count} students
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <SummaryDot tone={c.summaryTone} />
                    <span className="text-[13.5px] text-nevo-near-black/70">
                      {c.summary}
                    </span>
                  </div>
                </Link>
              ))}
            </SampleRegion>
          )}
          {byClass.map((c) => {
            const counts = summaries.counts.get(c.classId);
            const meta = metaParts(c, headcounts.get(c.classId));
            return (
              <Link
                key={c.classId}
                href={`/teacher/classes/${c.classId}`}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-[12px] bg-nevo-cream-elevated px-[22px] py-5 shadow-elevation-1 transition-[filter,transform,scale] hover:brightness-[0.985] active:scale-[0.99]"
              >
                <div className="min-w-0">
                  <span className="text-[17px] font-semibold text-nevo-near-black">
                    {c.className}
                  </span>
                  {/* C05 tablet: subjects and count share the line under the name. */}
                  <div className="mt-1 text-[13px] text-nevo-near-black/68">
                    {meta.length > 0 ? meta.join(" · ") : "Synced from your school"}
                  </div>
                </div>
                {counts ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <SummaryDot tone={summaryTone(counts)} />
                    <span className="text-[13.5px] text-nevo-near-black/70">
                      {listSummary(counts)}
                    </span>
                  </div>
                ) : (
                  summaries.loading && (
                    <div className="h-3.5 w-28 shrink-0 animate-pulse rounded bg-nevo-cream-inset" />
                  )
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
