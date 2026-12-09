"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  analyticsApi,
  type ConceptYearGroups,
  type ReportConcept,
  type YearGroupCountsRow,
  type YearGroupLevelCounts,
} from "@/lib/api/analytics";
import { useStillHere } from "@/hooks/useStillHere";
import { NevoSelect } from "@/components/shared/NevoSelect";
import { cn } from "@/lib/utils";
import { NoAccess, failureKind } from "../NoAccess";
import { ReadFailed } from "../ReadFailed";
import { CARD } from "../Roster/primitives";
import { ReportsViews } from "./ReportsViews";
import { figure } from "./transformationLines";

/**
 * D09d, YEAR GROUP COUNTS, a view of Reports (the Reports frame's "By year
 * group"). One concept at a time, a row per year group, a count of children
 * in each column. Built on Teslim's S122 (live at a5b5804, 9 Dec) to the shape
 * it sends, with Lydia's 8 Dec rulings (§3 to §6) over the frame:
 *
 *   §3  a child counts at EVERY level they have reached, so the heads say
 *       "reached" - not "working at", which means something else;
 *   §4  the reading column counts the children for whom reading is likely in
 *       the way, and its head says so outright;
 *   §5  children with data and no level reached get their own column, "Not
 *       yet at any level" - the frame has none, the ruling adds it;
 *   §6  a withheld row says "Too few to report", the server's own
 *       `withheldLabel`, where the frame wrote "Not reported for this year
 *       group".
 *
 * NOTHING IS COMPUTED HERE. Every count is the server's, drawn as it came - a
 * three and a zero included, because once a row shows every count shows. No
 * total, no share, no comparison. A withheld row carries no number, dash or
 * zero: the server sends none (S37), and the row keeps its place and label.
 * The year groups, their order and which rows are withheld are all the
 * server's; the floor of five is not known here.
 *
 * An empty `rows`, or no concept with data at all, is the frame's empty state
 * - the server's instruction, not a gap to fill.
 */

/**
 * The column heads, in the order the server sends the counts. The level
 * names are the frame's; "Reached" is Lydia's §3 ("The column heading says
 * reached"), and the last two are her §5 and §4 headings word for word.
 */
export const YEAR_GROUP_COUNT_HEADS = [
  "Reached knowing and understanding",
  "Reached application",
  "Reached analysis and evaluation",
  "Not yet at any level",
  "Reading likely in the way",
] as const;

const COUNT_KEYS: readonly (keyof YearGroupLevelCounts)[] = [
  "knowingAndUnderstanding",
  "application",
  "analysisAndEvaluation",
  "notYet",
  "reading",
];

const WHAT = "the year-group counts";

type Phase = "loading" | "ready" | "failed" | "denied";

/** The year-group label's column: 108 on a tablet, 132 from 1280, as D09d draws it. */
const LABEL_COL = "w-[108px] flex-none xl:w-[132px]";
/** One count's column: the rest shared evenly, so a numeral sits under its head. */
const COUNT_COL = "min-w-0 flex-1 basis-0";
/** The heads and a row share their side padding and gap, so the columns line up. */
const ROW_GEOMETRY = "flex gap-3 px-[18px] xl:gap-4 xl:px-[22px]";

export function YearGroupCountsView() {
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing.
  const [phase, setPhase] = useState<Phase>("loading");
  const [concepts, setConcepts] = useState<ReportConcept[]>([]);
  const [chosen, setChosen] = useState("");
  const [counts, setCounts] = useState<{ phase: Phase; data: ConceptYearGroups | null }>({
    phase: "loading",
    data: null,
  });
  // Only the latest concept's answer is drawn: a slow read for the one chosen
  // before must not land over the one chosen after.
  const asked = useRef(0);
  const labelId = useId();

  const readCounts = useCallback(
    (conceptId: string) => {
      const ask = ++asked.current;
      const current = () => mounted.current && ask === asked.current;
      return analyticsApi.getConceptYearGroups(conceptId).then(
        (data) => {
          if (current()) setCounts({ phase: "ready", data });
        },
        (err: unknown) => {
          if (current()) setCounts({ phase: failureKind(err), data: null });
        },
      );
    },
    [mounted],
  );

  const readConcepts = useCallback(
    () =>
      analyticsApi.getReportConcepts().then(
        (r) => {
          if (!mounted.current) return;
          setConcepts(r.concepts);
          setPhase("ready");
          const first = r.concepts[0];
          if (first) {
            setChosen(first.conceptId);
            void readCounts(first.conceptId);
          }
        },
        (err: unknown) => {
          if (mounted.current) setPhase(failureKind(err));
        },
      ),
    [mounted, readCounts],
  );

  useEffect(() => {
    void readConcepts();
  }, [readConcepts]);

  const retryConcepts = () => {
    setPhase("loading");
    void readConcepts();
  };

  const choose = (conceptId: string) => {
    if (conceptId === chosen) return;
    setChosen(conceptId);
    setCounts({ phase: "loading", data: null });
    void readCounts(conceptId);
  };

  const retryCounts = () => {
    setCounts({ phase: "loading", data: null });
    void readCounts(chosen);
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[880px]">
        <ReportsViews current="yearGroups" />
        <h2 className="m-0 mt-6 text-[22px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
          How many children, by year group
        </h2>

        {phase === "loading" ? (
          <div className={cn(CARD, "mt-6 h-[260px] animate-pulse")} />
        ) : phase === "denied" ? (
          <NoAccess className="mt-6" what={WHAT} />
        ) : phase === "failed" ? (
          <ReadFailed className="mt-6" what={WHAT} onRetry={retryConcepts} />
        ) : concepts.length === 0 ? (
          <NothingCounted />
        ) : (
          <>
            <p className="m-0 mt-2 max-w-[620px] text-[13.5px] leading-[1.55] text-nevo-near-black/68 xl:text-[15px]">
              How many children in each year group have reached each level. One concept at a time.
            </p>

            {/* The frame's picker: the list opens under the control, over the
                rows it changes, with the one in view marked. */}
            <div className="mt-[22px] flex items-center gap-3">
              <span
                id={labelId}
                className="text-[12.5px] font-semibold text-nevo-near-black/68 xl:text-[13px]"
              >
                Concept
              </span>
              <NevoSelect
                value={chosen}
                onValueChange={choose}
                options={concepts.map((c) => ({ value: c.conceptId, label: c.conceptName }))}
                aria-labelledby={labelId}
                triggerClassName="h-10 max-w-full gap-[9px] rounded-[10px] border-[1.5px] border-nevo-navy/30 bg-nevo-cream-elevated px-[15px] text-[12.5px] font-semibold whitespace-nowrap text-nevo-near-black xl:h-11 xl:text-[13px]"
                contentClassName="min-w-[310px] xl:min-w-[348px]"
              />
            </div>

            {counts.phase === "loading" ? (
              <div className={cn(CARD, "mt-[22px] h-[260px] animate-pulse")} />
            ) : counts.phase === "denied" ? (
              <NoAccess className="mt-[22px]" what={WHAT} />
            ) : counts.phase === "failed" || !counts.data ? (
              <ReadFailed className="mt-[22px]" what={WHAT} onRetry={retryCounts} />
            ) : counts.data.rows.length === 0 ? (
              <NothingCounted />
            ) : (
              <CountsTable rows={counts.data.rows} conceptName={counts.data.conceptName} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CountsTable({ rows, conceptName }: { rows: YearGroupCountsRow[]; conceptName: string }) {
  return (
    <div role="table" aria-label={`How many children, by year group: ${conceptName}`}>
      {/* The heads: a row's geometry with no card, so each numeral sits under its name. */}
      <div role="rowgroup">
        <div
          role="row"
          data-testid="year-group-count-heads"
          className={cn(ROW_GEOMETRY, "mt-[22px] items-end")}
        >
          <div role="columnheader" className={cn(LABEL_COL, HEAD)}>
            Year group
          </div>
          {YEAR_GROUP_COUNT_HEADS.map((head) => (
            <div key={head} role="columnheader" className={cn(COUNT_COL, HEAD, "leading-[1.35]")}>
              {head}
            </div>
          ))}
        </div>
      </div>
      <div role="rowgroup" className="mt-2.5 flex flex-col gap-2.5">
        {rows.map((row) => (
          <div
            key={row.yearGroup}
            role="row"
            data-year-group
            className={cn(
              ROW_GEOMETRY,
              "items-center rounded-xl bg-nevo-cream-elevated py-[15px] shadow-[0_2px_8px_rgba(0,0,0,0.06)] xl:py-[18px]",
            )}
          >
            <div
              role="rowheader"
              className={cn(LABEL_COL, "text-[14.5px] font-semibold text-nevo-near-black xl:text-[16px]")}
            >
              {row.yearGroup}
            </div>
            {row.suppressed || !row.counts ? (
              <Withheld label={row.withheldLabel} />
            ) : (
              COUNT_KEYS.map((key) => (
                <div
                  key={key}
                  role="cell"
                  className={cn(
                    COUNT_COL,
                    "text-[19px] font-semibold tracking-[-0.01em] text-nevo-near-black tabular-nums xl:text-[22px]",
                  )}
                >
                  {figure(row.counts![key])}
                </div>
              ))
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const HEAD = "text-[11.5px] font-semibold text-nevo-near-black/68 xl:text-[12.5px]";

/**
 * A withheld row: the server's words where the counts would be, and the
 * frame's line saying why. No number, no dash, no zero, nothing on hover and
 * no chip - a chip would turn a correct state into an exception (D09d).
 */
function Withheld({ label }: { label?: string | null }) {
  return (
    <div role="cell" aria-colspan={COUNT_KEYS.length} className="flex min-w-0 flex-auto flex-col gap-1.5">
      <div className="text-[12.5px] font-semibold text-nevo-near-black xl:text-[13px]">
        {label?.trim() || "Too few to report"}
      </div>
      <p className="m-0 max-w-[576px] text-[12.5px] leading-[1.5] text-nevo-near-black/68 xl:max-w-[634px] xl:text-[13px]">
        Nevo reports a year group only where there are enough children for the figure to
        describe the group rather than individuals.
      </p>
    </div>
  );
}

/** D09d's empty state: nothing counted yet. Inside Reports, so no "Back to reports". */
function NothingCounted() {
  return (
    <div className="mt-10 flex justify-center">
      <div className="max-w-[380px] text-center xl:max-w-[440px]">
        <Image
          src="/illustrations/empty-admin-outcomes.png"
          alt=""
          width={320}
          height={200}
          className="mx-auto mb-3.5 h-[150px] w-auto object-contain xl:h-[190px]"
        />
        <h3 className="m-0 text-[18px] font-semibold text-nevo-near-black xl:text-[20px]">
          Counts appear once a class has worked through a concept
        </h3>
        <p className="m-0 mt-2.5 text-[13.5px] leading-[1.6] text-nevo-near-black/68 xl:text-[15px]">
          Each year group gets a row, with how many children reached each level. Nothing to
          prepare in the meantime.
        </p>
      </div>
    </div>
  );
}
