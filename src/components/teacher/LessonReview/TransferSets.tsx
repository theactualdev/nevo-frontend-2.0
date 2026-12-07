"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useConceptNames } from "@/hooks/useConceptNames";
import type { TransferKind } from "@/lib/api/lessons";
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
 * THE SET CONTROLS (S40, backend f8c9e0a; Hub, 1 Dec), with the two lines
 * that describe them, as C25 draws them. They were left out of the reduced
 * build (28 Nov) until a route did either.
 *  - "These work as a set": one approval for the four parts. Each part keeps
 *    it until it changes; the set reads approved while all four are covered.
 *    Offered only where all four are there (409 `transfer_set_incomplete`).
 *  - "Change one": a new version of the part chosen, checked against the
 *    other three. C25 draws no choice of part, and the route needs one, so it
 *    offers the parts by the names this screen gives them. A new part that
 *    does not pair changes nothing (502), and says so in the review's own
 *    words beside C25's line on the pairing.
 * A part not approved as a set is still accepted with the checks, by the
 * checks step's one press (Lydia, 5 Nov).
 *
 * WHAT IS ADDED, AND WHY: "Show the answer" on each part. C25 draws no
 * answers, but the checks press accepts the answers Nevo wrote, and a
 * teacher never accepts what they were not shown (Lydia, 2 Nov). Confirmed
 * (L105, 1 Dec): "Keep 'Show the answer' on each part and design draws it
 * into C25." The set controls wait for S40.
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
      <p className="text-[13px] text-nevo-near-black/68">{TO_THE_SET}</p>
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
 * 6b to 6d). L21 (2 Dec): the line's first sentence names the judgement too,
 * the fourth part it predated - and says "question", never "set", which is
 * the product's name for the whole of it. All four refusals sit in one place,
 * below the button, so their length never changes where a teacher looks.
 */
const WRITE_LINE =
  "Nevo can take two unlike situations from your sections that both need this idea, ask what they share, then ask for a judgement. The question joins the checks, so you accept it with the others.";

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
      <span className="text-[13.5px] text-nevo-near-black/68">{name ? `${name} · transfer question` : "Transfer question"}</span>
      <p className="mt-1.5 text-[13.5px] leading-[1.55] text-nevo-near-black/72 xl:text-[14px]">
        {/* Lydia's words, 7 Nov (6b), its first sentence as L21 (2 Dec) gives it. */}
        {WRITE_LINE}
      </p>
      <div className="mt-3.5">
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
        {/* Below the button, all four alike (L21, 2 Dec). */}
        {refused && (
          <p role="status" className="mt-2.5 text-[13px] leading-[1.45] text-nevo-violet-text">
            {refused}
          </p>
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
export function TransferReview({
  set,
  onBack,
  controls,
}: {
  set: TransferSet;
  onBack: () => void;
  /** S40's set controls - absent where the set has no concept to address it by. */
  controls?: SetControlsProps;
}) {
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
          <div className="mt-2.5 text-[13.5px] text-nevo-near-black/68">{`${name} · transfer question`}</div>
          <h2
            ref={heading}
            tabIndex={-1}
            className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black outline-none xl:text-[26px]"
          >
            One idea, four parts
          </h2>
          {allFour && (
            <p className="mt-2 text-[14.5px] leading-[1.55] text-nevo-near-black/68">{LEAD}</p>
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
                <span className={cn(PART_TAG, "text-nevo-violet-text")}>Also in this set</span>
                <p className="mt-2.5 text-[14.5px] leading-[1.55] text-nevo-near-black">{row.prompt}</p>
                <ShowAnswer row={row} />
              </div>
            ))}
            {controls && <SetControls set={set} allFour={allFour} {...controls} />}
          </div>
          {controls && (
            <div className="mt-3.5 flex items-start gap-[11px]">
              <span aria-hidden className="mt-px shrink-0 text-nevo-near-black/68">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v5" />
                  <path d="M12 7.5h.01" />
                </svg>
              </span>
              <span className="text-[13px] leading-[1.55] text-nevo-near-black/68">{PAIRING_LINE}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** C25's two lines about the set controls, word for word. */
const AS_A_SET =
  "Reviewed as a set - the two applications, the comparison and the judgement stand or change together.";
const PAIRING_LINE =
  "If you change a situation, the pairing is checked again - two situations that are too alike don\u2019t test transfer.";

/** The parts "Change one" can change, by the names this screen gives them. */
const PARTS: [TransferKind, "one" | "two" | "question" | "judgement", string][] = [
  ["application_a", "one", "Application one"],
  ["application_b", "two", "Application two"],
  ["comparison", "question", "The comparison"],
  ["judgement", "judgement", "The judgement"],
];

export interface SetControlsProps {
  /** A write is in flight in the review: none starts while one runs. */
  busy: boolean;
  /** What did not go through on this set, in the review's own words. */
  refused: string | null;
  onApprove: () => void;
  onReplace: (kind: TransferKind) => void;
}

/**
 * C25's row under the four parts: its line, "These work as a set" (the
 * screen's one navy action) and "Change one". Approved, the first keeps its
 * words with a tick and is not pressed again; while a write runs, neither is.
 */
function SetControls({
  set,
  allFour,
  busy,
  refused,
  onApprove,
  onReplace,
}: SetControlsProps & { set: TransferSet; allFour: boolean }) {
  const [choosing, setChoosing] = useState(false);
  const present = PARTS.filter(([, field]) => set[field]);
  return (
    <div
      aria-busy={busy || undefined}
      className="mt-4 flex flex-wrap items-center gap-3 border-t border-nevo-near-black/10 pt-4"
    >
      <span className="min-w-[180px] flex-auto text-[13px] leading-[1.5] text-nevo-near-black/68">{AS_A_SET}</span>
      {allFour && (
        <button
          type="button"
          onClick={onApprove}
          disabled={busy || set.approved}
          aria-pressed={set.approved}
          className={cn(
            "inline-flex h-11 items-center gap-2 rounded-[10px] px-5 text-[14.5px] font-semibold",
            set.approved
              ? "cursor-default bg-nevo-navy/12 text-nevo-navy"
              : busy
                ? "cursor-wait bg-nevo-navy text-nevo-cream opacity-60"
                : "cursor-pointer bg-nevo-navy text-nevo-cream transition-[filter] hover:brightness-110",
          )}
        >
          {set.approved && (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 12l5 5 11-11" />
            </svg>
          )}
          These work as a set
        </button>
      )}
      {present.length > 0 && (
        <button
          type="button"
          onClick={() => setChoosing((open) => !open)}
          disabled={busy}
          aria-expanded={choosing}
          className={cn(
            "inline-flex h-11 items-center rounded-[10px] border-[1.5px] border-nevo-navy/30 px-4 text-[14.5px] font-semibold text-nevo-navy",
            busy ? "cursor-wait opacity-60" : "cursor-pointer transition-colors hover:bg-nevo-navy/6",
          )}
        >
          Change one
        </button>
      )}
      {choosing && (
        <div role="group" aria-label="Change one" className="flex basis-full flex-wrap justify-end gap-2">
          {present.map(([kind, , label]) => (
            <button
              key={kind}
              type="button"
              disabled={busy}
              onClick={() => {
                setChoosing(false);
                onReplace(kind);
              }}
              className="inline-flex h-9 cursor-pointer items-center rounded-[10px] border-[1.5px] border-nevo-navy/30 px-3.5 text-[13.5px] font-semibold text-nevo-navy transition-colors hover:bg-nevo-navy/6 disabled:cursor-wait disabled:opacity-60"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {refused && (
        <span role="alert" className="basis-full text-[12.5px] font-medium text-nevo-navy">
          {refused}
        </span>
      )}
    </div>
  );
}

/** One of the two situations: numbered, on cream, in C25's lavender label. */
function Application({ n, label, row }: { n: number; label: string; row: CheckRow }) {
  return (
    <div className="rounded-[10px] bg-nevo-cream px-[18px] py-4">
      <span className={cn(PART_TAG, "text-nevo-violet-text")}>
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
