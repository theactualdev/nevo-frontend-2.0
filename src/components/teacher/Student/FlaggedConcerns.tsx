"use client";

import { useCallback, type ReactNode } from "react";
import { escalationsApi, type Escalation } from "@/lib/api/escalations";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { seenLine } from "@/components/teacher/shared/seenLine";

/**
 * C20's "Flagged concerns" on a child's profile, for a viewer who holds
 * Learning Support (teacher/C20, 12 Oct; audit tc-161).
 *
 * It waited on a teacher being able to read escalations at all (B-4). They
 * can now: the Learning Support list reads `GET /api/v1/escalations`, and the
 * server scopes it to one child (`studentId`, live 4 Nov) - so this asks for
 * this child's, seen ones included (Lydia, 7 Nov: "acknowledged concerns stay
 * on the list"; nothing closes a concern, SCRUM-304).
 *
 * Each row is C20's: "Flagged by {teacher} · {date}", the teacher's own words
 * in quotes, and - once seen - C08's line, "{name} from learning support saw
 * this on {date}." (`seenLine`, as the list draws it).
 *
 * Rendered only for a holder (the parent decides), so a viewer without the
 * role never makes this read: "no locked panel, no greyed section".
 *
 * A failed read says so under the heading, in the profile's own failure line;
 * with no concern about this child, nothing is drawn - the frame has no empty
 * state for it, and the section's lead then claims none (see the parent).
 */

export interface ConcernsRead {
  concerns: Escalation[] | null;
  failed: boolean;
}

/** This child's concerns, seen ones included, for the section and its lead. */
export function useStudentConcerns(studentId: string): ConcernsRead {
  const run = useCallback(() => escalationsApi.all(10, { studentId }), [studentId]);
  const { data, failed } = useLiveQuery(run, [studentId]);
  return {
    // Newest first, as the list reads them; the server's own filter, so a
    // stray row for another child is dropped rather than drawn here.
    concerns: data
      ? data.concerns
          .filter((e) => e.studentId === studentId)
          .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
      : null,
    failed,
  };
}

const day = (iso: string): string | null => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? null
    : at.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
};

export function FlaggedConcerns({
  read,
  failedLine,
}: {
  read: ConcernsRead;
  /** The profile's own failure line, as its other sections say it. */
  failedLine: string;
}) {
  if (!read.failed && (!read.concerns || read.concerns.length === 0)) return null;
  return (
    <>
      <h4 className="mt-[22px] text-[12.5px] font-semibold tracking-[0.03em] text-nevo-near-black/68 uppercase xl:mt-[26px] xl:text-[13px]">
        Flagged concerns
      </h4>
      {read.failed ? (
        <p className="mt-3 text-[14px] leading-[1.55] text-nevo-near-black/68">{failedLine}</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0 xl:mt-3.5">
          {(read.concerns ?? []).map((e) => {
            const when = day(e.generatedAt);
            return (
              <li
                key={e.id}
                className="relative rounded-[12px] bg-nevo-cream-elevated py-4 pr-5 pl-6 shadow-elevation-1 xl:py-[18px] xl:pr-[22px] xl:pl-[26px]"
              >
                <span
                  aria-hidden
                  className="absolute top-3.5 bottom-3.5 left-0 w-[3px] rounded-full bg-nevo-violet xl:top-4 xl:bottom-4"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  {e.teacherName?.trim() && (
                    <span className="text-[14.5px] font-semibold text-nevo-near-black xl:text-[15px]">
                      {`Flagged by ${e.teacherName.trim()}`}
                    </span>
                  )}
                  {when && (
                    <span className="text-[12px] text-nevo-near-black/68 xl:text-[12.5px]">
                      {e.teacherName?.trim() ? `· ${when}` : when}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[14px] leading-[1.6] text-pretty text-nevo-near-black/82 xl:mt-[9px] xl:text-[14.5px]">
                  {`“${e.note}”`}
                </p>
                {e.acknowledged && (
                  <p className="mt-2 text-[13px] leading-[1.45] text-nevo-near-black/68 xl:mt-[9px]">
                    {seenLine({ by: e.acknowledgedByName?.trim() || null, on: e.acknowledgedAt ?? null })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/**
 * C20's whole "Learning support" section, for a holder: its lead, the
 * adaptation history the profile already draws, and the flagged concerns.
 * Mounted only for a holder, so its read is only ever made for one.
 *
 * THE LEAD. C20's tablet line claims nothing about concerns; its desktop one
 * adds "What Nevo changed and why, and the concern a teacher raised." - said
 * here only where there IS a concern about this child, since over none it
 * would claim one.
 *
 * NOT DRAWN: C20's "Visible to you only". Other holders, and an administrator
 * with the role, see the same record - the frame's own line says so - so the
 * pill is with design.
 */
export function LearningSupportSection({
  studentId,
  first,
  failedLine,
  adaptations,
}: {
  studentId: string;
  first: string;
  failedLine: string;
  /** The adaptation history, as the profile draws it above for a class teacher. */
  adaptations: ReactNode;
}) {
  const read = useStudentConcerns(studentId);
  const anyConcern = (read.concerns?.length ?? 0) > 0;
  return (
    <section
      aria-labelledby="learning-support-heading"
      className="mt-[30px] border-t border-nevo-near-black/10 pt-[22px] xl:mt-10 xl:pt-7"
    >
      <h3
        id="learning-support-heading"
        className="text-[14px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase"
      >
        Learning support
      </h3>
      <p className="mt-2.5 max-w-[640px] text-[14px] leading-[1.55] text-nevo-near-black/68">
        {`The same record an administrator with the role sees for ${first}.`}
        {anyConcern && (
          <span className="hidden xl:inline"> What Nevo changed and why, and the concern a teacher raised.</span>
        )}
      </p>

      <h4 className="mt-[22px] text-[12.5px] font-semibold tracking-[0.03em] text-nevo-near-black/68 uppercase xl:mt-[26px] xl:text-[13px]">
        Adaptation history
      </h4>
      {adaptations}

      <FlaggedConcerns read={read} failedLine={failedLine} />
    </section>
  );
}
