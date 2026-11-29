"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useConceptNames } from "@/hooks/useConceptNames";
import { cn } from "@/lib/utils";
import type { CheckRow, TransferSet } from "./reviewModel";
import { Answer } from "./StepChecks";

/**
 * C25, Transfer Question Review (teacher/, as drawn on 7 Nov, 8d421d3) - and
 * C24's way to it from the checks step.
 *
 * A transfer item has four parts: two application questions that set one
 * concept in unlike situations, a comparison question asking what the two
 * share, and a judgement question asking the learner to find a fault or
 * choose a justified approach and say why. The teacher reads all four
 * TOGETHER, because they only work as a set - so C25 draws them on a screen
 * of their own, reached from C24's "A transfer question is reviewed on its
 * own screen", with "Back to the checks".
 *
 * WHAT IS LEFT OUT, AND WHY (Hub, 28 Nov - the REDUCED build):
 *  - "These work as a set" and "Change one", and the two lines that only
 *    describe them ("Reviewed as a set - ... stand or change together." and
 *    "If you change a situation, the pairing is checked again ..."). No route
 *    approves a set apart or replaces one part: the parts are checks, signed
 *    by the checks step's ONE press with every other check (Lydia, 5 Nov).
 *    Drawing either control would offer an action that does nothing. Filed
 *    with Teslim as S40.
 *
 * WHAT IS ADDED, AND WHY: "Show the answer" on each part. C25 draws no
 * answers, but the checks press accepts the answers Nevo wrote, and a
 * teacher never accepts what they were not shown (Lydia, 2 Nov). With Lydia
 * as L105, to confirm or draw.
 *
 * Nothing here is called a diagnosis, and nothing scores the child.
 */

/** The concept's own name - as the review sends it, else as read - or the section's. Never an id. */
function useSetNames(sets: TransferSet[]): (set: TransferSet) => string {
  const names = useConceptNames(sets.map((s) => s.conceptId));
  return (set) => set.conceptName || (set.conceptId && names[set.conceptId]) || set.label;
}

const LINK =
  "inline-flex cursor-pointer items-center gap-[7px] border-none bg-transparent p-0 text-left text-[13px] font-medium text-nevo-navy no-underline hover:text-nevo-near-black";

/** C24's line, which is the way to C25. */
const TO_THE_SET = "A transfer question is reviewed on its own screen";

/**
 * In the checks step: the way to each set's own screen. C24 draws one link,
 * its line; with more than one set, the line leads and each set is named as
 * C25 heads it, "{concept} · transfer question".
 */
export function TransferLinks({
  sets,
  onOpen,
}: {
  sets: TransferSet[];
  onOpen: (key: string) => void;
}) {
  const nameOf = useSetNames(sets);
  if (sets.length === 0) return null;
  if (sets.length === 1) {
    return (
      <div className="mt-6">
        <button type="button" onClick={() => onOpen(sets[0].key)} className={LINK}>
          {TO_THE_SET}
        </button>
      </div>
    );
  }
  return (
    <div className="mt-6">
      <p className="text-[13px] text-nevo-near-black/60">{TO_THE_SET}</p>
      <ul className="mt-2 flex list-none flex-col gap-2 p-0">
        {sets.map((set) => (
          <li key={set.key}>
            <button type="button" onClick={() => onOpen(set.key)} className={LINK}>
              {`${nameOf(set)} · transfer question`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * In the checks step, under the way to the sets: one press per concept that
 * has no set yet (#1014, HELD for its frame - adding a transfer question is
 * a different surface from reviewing one, and nothing draws it yet).
 */
export function TransferWrites({
  unwritten,
  onWrite,
}: {
  /** Concepts with no set yet, each offered the press (see `WriteTransfer`). */
  unwritten: { conceptId: string; label: string }[];
  onWrite: (conceptId: string) => Promise<string | null>;
}) {
  const names = useConceptNames(unwritten.map((c) => c.conceptId));
  if (unwritten.length === 0) return null;
  return (
    <div className="mt-6 flex flex-col gap-8">
      {unwritten.map((c) => (
        <WriteTransfer key={c.conceptId} name={names[c.conceptId] || c.label} onWrite={() => onWrite(c.conceptId)} />
      ))}
    </div>
  );
}

/**
 * THE PRESS THAT ASKS FOR A SET. Lydia, 5 Nov: placement right, and the label
 * is "Add a transfer question" - "Nevo writes it and the teacher asks for
 * it". One press per concept with no set; nothing writes a set at upload yet
 * (she has asked Teslim), and if that ships this stays as the way to add
 * more. A set joins the checks and re-opens their sign-off, which the line
 * says; that line and the refusal lines are ours, for her.
 *
 * What it adds is a four-part set (SCRUM-295), and the set view draws all
 * four. The line above the press and the refusal lines are Lydia's (7 Nov,
 * 6b to 6d).
 */
const WRITE_REFUSED: Record<string, string> = {
  // Lydia's words, 7 Nov (6c and 6d).
  concept_has_no_source_section: "None of your sections teach this idea, so Nevo has nothing to build the question from.",
  transfer_generation_unavailable: "Nevo is busy right now. Try again in a moment.",
  transfer_generation_invalid_output: "Nevo couldn't write one that works this time. Try again.",
  transfer_items_exist: "This check already has a transfer question.",
};

function WriteTransfer({ name, onWrite }: { name: string; onWrite: () => Promise<string | null> }) {
  const [writing, setWriting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <div className="rounded-[12px] bg-nevo-cream-elevated px-5 py-[18px] shadow-elevation-1 xl:px-6">
      <span className="text-[13.5px] text-nevo-near-black/55">{name ? `${name} · transfer question` : "Transfer question"}</span>
      <p className="mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/72 xl:text-[14px]">
        {/* Lydia's words, 7 Nov (6b). */}
        Nevo can take two unlike situations from your sections that both need this idea, then ask
        what they share. The question joins the checks, so you accept it with the others.
      </p>
      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={writing}
          onClick={async () => {
            setWriting(true);
            setRefused(null);
            const code = await onWrite();
            setWriting(false);
            if (code) setRefused(WRITE_REFUSED[code] ?? "That didn't go through. Try again.");
          }}
          className="inline-flex h-11 cursor-pointer items-center rounded-[10px] bg-nevo-navy px-5 text-[14.5px] font-semibold text-nevo-cream transition-[filter] hover:brightness-104 disabled:cursor-default disabled:opacity-55"
        >
          {writing ? "Writing…" : "Add a transfer question"}
        </button>
        {refused && (
          <span role="status" className="text-[13px] leading-[1.45] text-nevo-violet-text">
            {refused}
          </span>
        )}
      </div>
    </div>
  );
}

/** C25's lead, word for word - which names all four parts. */
const LEAD =
  "Read all four together. The two situations should feel different on the surface but need the same idea; the comparison should point at that idea; the judgement should give the child something to find and a reason to give.";

const PART_TAG = "inline-flex items-center gap-[7px] text-[11px] font-semibold tracking-[0.05em] uppercase";

/**
 * C25's screen for one set. It replaces the review (the steps and the footer)
 * until "Back to the checks".
 */
export function TransferReview({ set, onBack }: { set: TransferSet; onBack: () => void }) {
  const nameOf = useSetNames([set]);
  const name = nameOf(set);
  const heading = useRef<HTMLHeadingElement>(null);
  // A screen of its own: where the eye and the keyboard land is its heading.
  useEffect(() => {
    heading.current?.focus();
  }, []);
  // The lead names all four parts, so it is said only of a set that has them.
  const allFour = Boolean(set.one && set.two && set.question && set.judgement);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-[38px] py-[34px] xl:px-[52px] xl:py-11">
        <section aria-label={`${name} · transfer question`} className="mx-auto w-full max-w-[760px]">
          <button type="button" onClick={onBack} className={LINK}>
            Back to the checks
          </button>
          <div className="mt-2.5 text-[13.5px] text-nevo-near-black/55">{`${name} · transfer question`}</div>
          <h2
            ref={heading}
            tabIndex={-1}
            className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black outline-none xl:text-[26px]"
          >
            One idea, four parts
          </h2>
          {allFour && (
            <p className="mt-2 text-[14.5px] leading-[1.55] text-nevo-near-black/64">{LEAD}</p>
          )}

          <div className="mt-[22px] box-border rounded-[12px] bg-nevo-cream-elevated px-6 py-[22px] shadow-elevation-1">
            {(set.one || set.two) && (
              <div className="grid grid-cols-2 gap-3.5">
                {set.one && <Application n={1} label="Application one" row={set.one} />}
                {set.two && <Application n={2} label="Application two" row={set.two} />}
              </div>
            )}
            {set.question && (
              <Shared
                first={!set.one && !set.two}
                label="The comparison"
                icon={<path d="M8 7h8M8 12h8M8 17h5" />}
                row={set.question}
              />
            )}
            {set.judgement && (
              <Shared
                first={!set.one && !set.two && !set.question}
                label="The judgement"
                icon={
                  <>
                    <path d="M12 3v18" />
                    <path d="M5 8h14" />
                    <path d="M5 8l-2 6h4z" />
                    <path d="M19 8l-2 6h4z" />
                  </>
                }
                row={set.judgement}
              />
            )}
            {/* A kind the server has not named, or a second of one kind:
                drawn too, since nothing the press accepts goes unseen. */}
            {set.others.map((row) => (
              <div key={row.key} className="mt-3.5 rounded-[10px] bg-nevo-cream px-[18px] py-4">
                <span className={cn(PART_TAG, "text-nevo-violet")}>Also in this set</span>
                <p className="mt-2.5 text-[14.5px] leading-[1.55] text-nevo-near-black">{row.prompt}</p>
                <ShowAnswer row={row} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/** One of the two situations: numbered, on cream, in C25's lavender label. */
function Application({ n, label, row }: { n: number; label: string; row: CheckRow }) {
  return (
    <div className="rounded-[10px] bg-nevo-cream px-[18px] py-4">
      <span className={cn(PART_TAG, "text-nevo-violet")}>
        <span
          aria-hidden
          className="flex size-[18px] items-center justify-center rounded-full bg-nevo-navy/12 text-[11px] text-nevo-navy"
        >
          {n}
        </span>
        {label}
      </span>
      <p className="mt-2.5 text-[14.5px] leading-[1.55] text-nevo-near-black">{row.prompt}</p>
      <ShowAnswer row={row} />
    </div>
  );
}

/** The comparison and the judgement: on lavender, in navy, the question set larger. */
function Shared({
  first,
  label,
  icon,
  row,
}: {
  first: boolean;
  label: string;
  icon: ReactNode;
  row: CheckRow;
}) {
  return (
    <div className={cn("rounded-[10px] bg-nevo-violet/16 px-[18px] py-4", !first && "mt-3.5")}>
      <span className={cn(PART_TAG, "text-nevo-navy")}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {icon}
        </svg>
        {label}
      </span>
      <p className="mt-2.5 text-[15px] leading-[1.5] font-semibold text-nevo-near-black">{row.prompt}</p>
      <ShowAnswer row={row} />
    </div>
  );
}

/** Each part is a question with an answer it is marked against: one tap away. */
function ShowAnswer({ row }: { row: CheckRow }) {
  const [open, setOpen] = useState(false);
  if (!row.type) return null;
  return (
    <div className="mt-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="cursor-pointer border-none bg-transparent p-0 text-[13px] font-semibold text-nevo-navy underline-offset-2 hover:underline"
      >
        {open ? "Hide the answer" : "Show the answer"}
      </button>
      {open && (
        <div className="mt-2">
          <Answer type={row.type} options={row.options} answerKey={row.answerKey} compact />
        </div>
      )}
    </div>
  );
}
