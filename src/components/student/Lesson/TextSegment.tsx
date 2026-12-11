"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import { DENSITY, type Density } from "@/lib/constants";
import { chunksForBody } from "@/lib/lessons/chunk";
import { PARAGRAPH_GAP, paragraphsOf } from "@/lib/lessons/paragraphs";
import {
  chunkCrossing,
  sightingOf,
  type ChunkAction,
  type ChunkSighting,
  type ChunkState,
} from "@/lib/lessons/chunkViews";
import type { TextContent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FOCUS_ON_SHAPE } from "./focusOnShape";
import { READING_BODY, READING_INK } from "./readingSupport";
import { Quantified, QuantitySource } from "./Quantities";
import { useLearnerRoute } from "../learnerRoute";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";

/** A server reading chunk came on screen or was read past (SCRUM-234). */
export type OnChunkSeen = (chunkId: string, action: ChunkAction) => void;

/** Attention pause: the continue control surfaces after this hold - no countdown. */
const PAUSE_REVEAL_MS = 4_000;

/**
 * The line on Slower's pause card (17j, group C), approved and placed by
 * design on 28 Nov, exactly as written: "Words rather than wordless,
 * deliberately. A pause card holding only a dot and a button reads as
 * something the child is waiting on, and this line tells them the pause
 * belongs to them."
 */
export const SLOWER_PAUSE_LINE = "Take your time.";

/**
 * Text modality (Lesson Player frame 17). One heading + a body that reshapes
 * with the active reading density — the SAME segment, not new content. Simplify
 * strips to the fewest words (+ "IN SHORT" callout); Expand adds depth and its
 * own callout; Slower breaks the idea into small numbered step cards under a
 * lead line. The equation boxes stay under every one of them: a rewrite loses
 * no content (Lydia, 17 Oct). The key-term chips stay under all but Simplify
 * and Slower, whose text carries the terms itself (Lydia, 31 Oct - see
 * `keyTerms` below).
 *
 * UDL accommodations (37c) adjust delivery, never diagnose:
 * - `reading`: the body sits on a softer card, larger and airier (18px,
 *   line-height 2, +0.02em letter-spacing, 95% opacity).
 * - `attention`: a body the server broke into reading chunks becomes short
 *   tap-to-continue parts with a calm breathing pause between them - no timer
 *   pressure anywhere.
 *
 * SLOWER REACHES THAT SAME FLOW WHEN NOTHING IS AUTHORED (17 Sep). Design:
 * "Slower is about how much arrives at once, which is segmentation and pacing
 * rather than wording." A parsed lesson has one body and no `slowerSteps`, so
 * the control used to be absent on every live lesson - the child had no way to
 * ask for less at a time. The server's chunks already break the body, so it
 * needs no authored content and invents none.
 *
 * NOTHING IS SPLIT HERE (B114, 13 Oct): "The client must not split text." The
 * parts are the server's chunks of the text on screen, and a body with fewer
 * than two reads whole in either flow - see `lib/lessons/chunk`.
 *
 * TWO THINGS THIS IS NOT. It is not the `attention` accommodation: that is
 * engine-owned, applied before the first screen, and never written from here.
 * And it is not the engine's own `slower`, which arrives as the system's
 * density. This is the child asking, which is the whole point of the control - the one place a learner
 * has any agency in a system that deliberately tells them nothing about what
 * it is doing, and asking is not a disclosure about themselves.
 *
 * THE SERVER'S READING CHUNKS (SCRUM-234, frame 17c). Where a segment carries
 * them, the standard body is drawn as those chunks with a quiet 1px rule
 * between, and nothing else: "Nothing on screen tells a child the chunking
 * exists - no chunk numbers... no marker that follows where they have read."
 * The rule is decorative to a screen reader too. The tap-to-continue flow
 * above takes its parts from them as well. With none, the body is one block.
 */
/**
 * WHAT THE TEXT PART DRAWS ITS BODY AS, for these settings: the server's
 * chunks of the body shown, whether it is read a part at a time, and the
 * server's groups where those are what is read. Shared with the player,
 * which holds Next for 17e's pause after the last group (`endPauseDue`).
 */
export function readingShape(
  content: TextContent,
  density: Density | null,
  attention: boolean,
): {
  chunks: readonly { id: string; text: string }[] | undefined;
  inParts: boolean;
  groups: TextContent["readingGroups"];
} {
  const body = (density && content.body[density]) ?? content.body.default;
  const steps = density === DENSITY.SLOWER ? content.slowerSteps : undefined;
  /*
   * The server's chunks are of the standard body, so they are asked of the
   * text actually shown. A reshape, or any other text standing in for the
   * standard body, reads whole and reports no chunk it is not showing.
   */
  const chunks = chunksForBody(body, content.readingChunks);
  /*
   * The authored numbered cards are the richer Slower and win where they
   * exist; chunking is the form that needs no content. Never both, or the
   * child reads the same idea twice and the second time in pieces.
   */
  const chunkedForSlower = density === DENSITY.SLOWER && !steps;
  /*
   * A PART AT A TIME ONLY WHERE THERE ARE PARTS. One chunk, or none, is the
   * body whole, drawn as it is for every other child - not the flow with a
   * single part. That flow tells the player its one part is all the body, so
   * a long body arriving whole there was reported read the moment it opened,
   * and the column's own scroll, the true reading, was kept quiet.
   */
  /*
   * THE SERVER'S GROUPS ARE READ WHERE THE ENGINE ASKED FOR A PAUSE (Hub, 24
   * Nov, rule 5): a group marked `pauseAfter` in this part, for any child.
   * The engine sets it on purpose - for the attention accommodation, and for
   * a sitting at lower depth (More support), with or without it
   * (`session_delivery.delivery_snapshot`, backend 3877924). Deciding here
   * that only attention earns it was the app deciding. Where no group is
   * marked, the one passage with its silent rules, as for most children.
   * Only where the chunks shown are the ones the groups group.
   */
  const pauseAsked =
    !chunkedForSlower &&
    chunks !== undefined &&
    chunks === content.readingChunks &&
    (content.readingGroups ?? []).some((g) => g.pauseAfter);
  const inParts =
    (attention || chunkedForSlower || pauseAsked) &&
    chunks !== undefined &&
    chunks.length > 1;
  /*
   * READ BY THE SERVER'S GROUPS (Lydia, 19 Nov, L7; 17e, kept) under the
   * attention accommodation, and wherever the engine asked for a pause
   * (above): a part is one reading group, its chunks with 17c's silent
   * rules between, and a real pause only after a group the server marks
   * `pauseAfter` - not a pause after every chunk, 17e's rejected Candidate A.
   * NOT UNDER SLOWER: Slower is the child's own "less at a time" and stays one
   * chunk at a time (L7), and the child's own control outranks the engine
   * (Lydia, 21 Oct). Its pause card is 17j's, drawn since the 28 Nov handoff
   * (L12 waited on it): see `SlowerPauseCard`.
   * Groups only where the chunks shown are the ones they group.
   */
  const groups =
    inParts && !chunkedForSlower && chunks === content.readingChunks
      ? content.readingGroups
      : undefined;
  return { chunks, inParts, groups };
}

/**
 * RE-CHUNKING'S PARTS (17d S4), or nothing where it has none to give: the
 * server's chunks of the text on screen, two or more, where the body would
 * otherwise read whole - not where it is already read in parts (the attention
 * accommodation, Slower, the server's groups), which are one part at a time
 * already. Never split here (B114); a body with fewer than two reads whole.
 */
export function rechunkParts(
  content: TextContent,
  density: Density | null | undefined,
  attention: boolean,
): readonly { id: string; text: string }[] | undefined {
  const steps = density === DENSITY.SLOWER ? content.slowerSteps : undefined;
  if (steps && steps.length > 0) return undefined;
  const { chunks, inParts } = readingShape(content, density ?? null, attention);
  return !inParts && chunks && chunks.length > 1 ? chunks : undefined;
}

export function TextSegment({
  content,
  density,
  reading = false,
  attention = false,
  onReadProgress,
  onChunkSeen,
  readingResumeAt,
  onReadingPause,
  onReadingRest,
  rechunkPart,
}: {
  content: TextContent;
  density: Density | null;
  reading?: boolean;
  attention?: boolean;
  /**
   * The reading group to open on, where a pause or a break left the child
   * (L7) - the pause screen and the break screen take the lesson's place, so
   * the part shown would otherwise start again from the first.
   */
  readingResumeAt?: number;
  /**
   * A group the server marks `pauseAfter` was read and tapped on from: the
   * player's own screen for 17e's pause, back at group `resumeAt` after it.
   * See `ReadingPauseScreen`.
   */
  onReadingPause?: (resumeAt: number) => void;
  /**
   * 37c: a part read under the attention accommodation, and tapped on from -
   * the player's own rest state (`RestState`), back at part `resumeAt` after
   * it. Absent, the rest is drawn here, in the column, as it was.
   */
  onReadingRest?: (resumeAt: number) => void;
  /**
   * How much of the body the child has actually been shown, 0-100.
   *
   * Only the chunked flow reports: it is the one mode where the body is
   * DELIBERATELY not all on screen, so the player's scroll of the column
   * describes one part rather than the segment. The player keeps its scroll
   * marks quiet on a body that reports, and keeps Next back while parts are
   * left (37c).
   */
  onReadProgress?: (pct: number) => void;
  /**
   * For `reading_chunk_viewed`: a server chunk entered view or was passed.
   * Only server chunks report - the on-device split has no ids to name.
   */
  onChunkSeen?: OnChunkSeen;
  /**
   * The engine's re-chunking (17d S4): the part of `rechunkParts` on screen,
   * which the player's own chevrons move through. Absent, not re-chunked.
   */
  rechunkPart?: number;
}) {
  const body = (density && content.body[density]) ?? content.body.default;
  const callouts = calloutsFor(content.callouts, density);
  const steps = density === DENSITY.SLOWER ? content.slowerSteps : undefined;
  const expand = density === DENSITY.EXPAND;
  /*
   * WHERE THE PAYLOAD'S BOXES GO (SCRUM-224, D24).
   *
   * KEY TERMS AND EQUATIONS ARE PART OF THE SEGMENT, "rather than a form of
   * support" (design, 9 Oct), so they sit beside the text under EVERY view:
   * the standard text in one block or in parts, Simplify, Expand, Slower's
   * step cards or its parts, and a lower-depth session's simpler text - the
   * key terms all but Simplify and Slower (below). Drawn once, after the body
   * and any steps, where the standard view and Expand put them - never once
   * per step or part.
   *
   * A REWRITE LOSES NO CONTENT (Lydia, 17 Oct, order of work item 8): "A
   * rewrite must not be able to lose an equation. Simplify loses no content,
   * which is the whole rule." And checklist 15, for Slower: "Failure: Content
   * is cut to make it shorter." That overrules the Lesson Player frame's
   * Simplify and Slower views, which draw neither box, and the reading this
   * once had of them: a reshape, or the simpler text a lower-depth session
   * shows in the standard's place, drew the frame's view and dropped both.
   * For the equations it was never only placement: backend, 9 Oct, an
   * equation callout "is not guaranteed to be repeated in body", so the
   * rewrite took the equation off the screen altogether.
   *
   * Key points are the frame's "IN SHORT", under every view but Expand.
   * Lydia's checklist 13 calls them "two to four highlights beside the body"
   * that "must never be what Simplify returns": Simplify returns its own
   * rewritten text, and they stay beside it. AND UNDER SLOWER (Lydia, 26 Oct
   * #2): "Pace and content are separate, and a child who needs more time
   * should not get less support." They sit after the body there too, the
   * parts and the step cards alike, as the equations do.
   *
   * NO KEY-TERM CHIPS UNDER SIMPLIFY OR SLOWER (Lydia, 31 Oct): "If the key
   * terms are in the text, the chips repeat them." The server makes that so,
   * and nothing here searches the text for them (rule 3): a simplified
   * rewrite missing a key term is never stored (6b5d496), and the rewrites
   * stored before it are re-checked the same way. Slower is the standard
   * text. The Lesson Player frame draws no chips under either view (S2 keeps
   * the terms inline). Every form of Slower alike - its step cards and the
   * server's parts. The equations stay: a rewrite still must not lose one. A
   * lower-depth session's simpler text is not the child's Simplify, and
   * keeps them.
   */
  const keyTerms =
    density === DENSITY.SIMPLIFY || density === DENSITY.SLOWER
      ? undefined
      : content.keyTerms;
  const equations = content.equations;
  const keyPoints = !expand ? content.keyPoints : undefined;
  const { chunks, inParts, groups } = readingShape(content, density, attention);

  /*
   * Reading support is merged over the standard type, never put in its place:
   * it replaced it, and took the desktop body down from 19px to 18 while the
   * boxes beside it stayed at 19. Frame 17 sets the reading body at
   * `Math.max(L.body, 18)` - see READING_BODY.
   */
  const bodyType = cn(
    "text-base leading-[1.75] text-nevo-near-black/82 sm:text-[18px] xl:text-[19px]",
    reading && [READING_BODY, READING_INK],
  );

  const rechunked =
    rechunkPart === undefined
      ? undefined
      : rechunkParts(content, density, attention);

  const bodyBlock = rechunked ? (
    <RechunkedBody
      key={body}
      chunks={rechunked}
      part={rechunkPart ?? 0}
      className={bodyType}
      reading={reading}
      onReadProgress={onReadProgress}
      onChunkSeen={onChunkSeen}
    />
  ) : groups && groups.length > 1 ? (
    <GroupedBody
      key={body}
      chunks={chunks!}
      groups={groups}
      className={bodyType}
      reading={reading}
      startAt={readingResumeAt}
      onReadProgress={onReadProgress}
      onChunkSeen={onChunkSeen}
      onPause={onReadingPause}
      // 37c's rest between groups too, under the accommodation alone (Lydia,
      // 8 Dec, L141): a child reading by groups because the engine asked for
      // a pause somewhere goes straight on between the others, as before.
      onRest={attention ? onReadingRest : undefined}
    />
  ) : groups ? (
    // One group is the whole reading, read as one part (17e: "The whole
    // reading · one part"). A pause after it is the player's, on Next - see
    // `endPauseDue` there.
    <ChunkedPassage
      chunks={chunks!}
      className={bodyType}
      reading={reading}
      onChunkSeen={onChunkSeen}
    />
  ) : inParts && chunks ? (
    <ChunkedBody
      key={body}
      chunks={chunks}
      className={bodyType}
      reading={reading}
      startAt={readingResumeAt}
      onRest={onReadingRest}
      // The child's own Slower: 17j's pause card between the parts, not the
      // attention accommodation's rest.
      slower={density === DENSITY.SLOWER && !steps}
      onReadProgress={onReadProgress}
      onChunkSeen={onChunkSeen}
    />
  ) : chunks ? (
    <ChunkedPassage
      chunks={chunks}
      className={bodyType}
      reading={reading}
      onChunkSeen={onChunkSeen}
    />
  ) : (
    <div
      className={cn("mt-4", reading && "rounded-[12px] bg-[#e5dfd3] px-5 py-4")}
    >
      <Paragraphs text={body} className={bodyType} />
    </div>
  );

  return (
    <article>
      <h2 className="text-[22px] font-semibold leading-[1.3] tracking-[-0.01em] text-nevo-near-black sm:text-[26px] xl:text-[28px]">
        {content.heading}
      </h2>

      {/* The server's small numbers in the default body, for the numerical
          accommodation's dots in whichever pieces of it are drawn (L135). */}
      {content.numerals ? (
        <QuantitySource.Provider
          value={{ source: content.body.default, marks: content.numerals }}
        >
          {bodyBlock}
        </QuantitySource.Provider>
      ) : (
        bodyBlock
      )}

      {steps && steps.length > 0 && (
        <SlowerSteps key={steps.join("\u0000")} steps={steps} reading={reading} />
      )}

      {keyTerms && keyTerms.length > 0 && (
        <KeyTerms terms={keyTerms} reading={reading} />
      )}

      {equations && equations.length > 0 && (
        <div className="mt-5 flex flex-col gap-3">
          {equations.map(({ equation, label }, i) => (
            <div key={i} className="rounded-[12px] bg-nevo-violet/8 p-5">
              {/* No label is no heading: not every equation is a word equation. */}
              {label && (
                <p className="mb-2.5 font-mono text-[11px] tracking-[0.06em] text-nevo-navy uppercase">
                  {label}
                </p>
              )}
              <p
                className={cn(
                  "text-base leading-[1.7] font-medium text-nevo-near-black sm:text-[18px] xl:text-[19px]",
                  reading && BOX_READING,
                )}
              >
                {equation}
              </p>
            </div>
          ))}
        </div>
      )}

      {callouts.map((callout, i) => (
        <div key={i} className="mt-[22px] rounded-[12px] bg-nevo-violet/8 p-5">
          <p className="font-mono text-[11px] tracking-[0.06em] text-nevo-navy uppercase">
            {callout.label}
          </p>
          <p
            className={cn(
              "mt-2.5 text-base leading-[1.7] font-medium text-nevo-near-black sm:text-[18px] xl:text-[19px]",
              reading && BOX_READING,
            )}
          >
            {callout.text}
          </p>
          {callout.sub && (
            <p className="mt-1.5 text-[13px] leading-[1.6] text-nevo-near-black/72">
              {callout.sub}
            </p>
          )}
        </div>
      ))}

      {keyPoints && keyPoints.length > 0 && (
        <div className="mt-[22px] rounded-[12px] bg-nevo-violet/8 p-5">
          <p className="font-mono text-[11px] tracking-[0.06em] text-nevo-navy uppercase">
            IN SHORT
          </p>
          <ul className="mt-2.5 flex flex-col gap-2">
            {keyPoints.map((point, i) => (
              <li
                key={i}
                className={cn(
                  "text-base leading-[1.7] text-nevo-near-black/82 sm:text-[18px] xl:text-[19px]",
                  reading && BOX_READING,
                )}
              >
                {point}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

type Callout = NonNullable<NonNullable<TextContent["callouts"]>["default"]>;

/**
 * The authored callouts a view draws: the standard view's under every view,
 * and the view's own after it where it has one.
 *
 * THE SAME RULE AS THE KEY TERMS AND EQUATIONS (Lydia, 17 Oct: "Simplify
 * loses no content"). A density's callout used to stand in the standard's
 * place, so a reshape took the standard view's callout off the screen with
 * nothing of its own to put there - and a callout can be an equation. A view's
 * own callout is what that view adds, as Simplify's "IN SHORT" and Expand's
 * "WORD EQUATION" are in the authored lessons. One that repeats the standard
 * view's is drawn once.
 */
function calloutsFor(
  all: TextContent["callouts"],
  density: Density | null,
): Callout[] {
  const standard = all?.default;
  const own = density ? all?.[density] : undefined;
  const same =
    own !== undefined &&
    standard !== undefined &&
    own.label === standard.label &&
    own.text === standard.text;
  return [standard, same ? undefined : own].filter(
    (c): c is Callout => c !== undefined,
  );
}

/**
 * A text as the paragraphs it was written in, each its own `<p>` in the given
 * type (see `paragraphsOf`). One paragraph is one `<p>`, as before.
 */
function Paragraphs({ text, className }: { text: string; className: string }) {
  return (
    <>
      {paragraphsOf(text).map((paragraph, i) => (
        <p key={i} className={cn(className, i > 0 && PARAGRAPH_GAP)}>
          <Quantified text={paragraph} />
        </p>
      ))}
    </>
  );
}

/*
 * READING SUPPORT IN THE BOXES. Frame 17's "UDL · reading" sets IN SHORT and
 * the equation at the reading body size, under the column's +0.02em, and keeps
 * each box's own 1.7 line height. They had stayed at 16px beside an 18px body.
 * The line height is restated because `cn` drops a line height that comes
 * before a later size.
 */
const BOX_READING = "text-[18px] sm:text-[18px] leading-[1.7] tracking-[0.02em]";

/** The frame's key-term chip: fully round, 13px navy, a 1.5px edge. */
const CHIP =
  "rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-medium";

/**
 * OPEN READS DIFFERENTLY FROM CLOSED (D190, 13 Oct): "navy fill open, outline
 * closed". Both were the same violet fill, so nothing showed which term the
 * definition under the row belonged to.
 */
const CHIP_CLOSED = "border-nevo-violet/60 bg-transparent text-nevo-navy";
const CHIP_OPEN = "border-nevo-navy bg-nevo-navy text-nevo-cream";

/**
 * A term with no definition has nothing to open, so it is not drawn as one
 * that does: no outline, which reads as pressable. The frame draws no such
 * term; this is the chip as it was, at the same size (Q7, design).
 */
const CHIP_PLAIN = "border-transparent bg-nevo-violet/18 text-nevo-navy";

/**
 * The definition's panel, as the frame draws it under the chips: soft violet,
 * 10px corners, 14px on 1.5 in near-black. Under reading support the words
 * take the reading type over it, never smaller (Q8, design).
 */
const DEFINITION =
  "mt-3 rounded-[10px] bg-nevo-violet/14 px-[15px] py-[13px] text-sm leading-[1.5] text-nevo-near-black";

/**
 * The segment's key terms as the frame's chips. Design, 9 Oct: "A definition
 * appears in place when the child taps the term. Not a glossary, not a
 * separate screen, and not permanently expanded."
 *
 * So a term with a definition is a button that opens it in the frame's panel
 * right under the chips, and closes it on a second tap. One at a time:
 * opening another closes the first. A term with no definition stays a plain
 * chip with nothing to open.
 *
 * Drawn at the frame's size and touched at 44px: the button is the hit area,
 * the inner span is the chip, and the negative margin keeps the row the
 * frame draws (the affective pill does the same). The focus ring goes on the
 * chip, not the hit area (`FOCUS_ON_SHAPE`).
 */
function KeyTerms({
  terms,
  reading,
}: {
  terms: { term: string; definition?: string }[];
  reading: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const definitionId = useId();
  const definition = open === null ? undefined : terms[open]?.definition;
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {terms.map(({ term, definition: has }, i) =>
          has ? (
            <button
              key={i}
              type="button"
              // NAMED ON THE BUTTON ITSELF. The term sits in the inner span,
              // the chip's visible shape inside the 44px hit area, and the
              // 20 Oct production run's accessibility read found these chips
              // with no name at all.
              aria-label={term}
              aria-expanded={open === i}
              aria-controls={open === i ? definitionId : undefined}
              onClick={() => setOpen(open === i ? null : i)}
              className={cn(
                "group -my-[5px] inline-flex h-11 cursor-pointer items-center",
                FOCUS_ON_SHAPE.hit,
              )}
            >
              <span
                className={cn(
                  CHIP,
                  open === i ? CHIP_OPEN : CHIP_CLOSED,
                  FOCUS_ON_SHAPE.shape,
                )}
              >
                {term}
              </span>
            </button>
          ) : (
            <span key={i} className={cn(CHIP, CHIP_PLAIN)}>
              {term}
            </span>
          ),
        )}
      </div>
      {definition && (
        <p
          id={definitionId}
          className={cn(DEFINITION, reading && [READING_BODY, READING_INK])}
        >
          {definition}
        </p>
      )}
    </div>
  );
}

/**
 * The standard body as the server's chunks, frame 17c: each chunk's text, a
 * quiet 1px rule between two, and nothing more. No animation on the rule and
 * nothing reacts to crossing one - the crossing is reported, never shown.
 *
 * Under typographic support the whole passage sits on the softer card, and
 * the rule darkens and spaces out to still read at the loosest setting.
 */
function ChunkedPassage({
  chunks,
  className,
  reading,
  onChunkSeen,
}: {
  chunks: readonly { id: string; text: string }[];
  className: string;
  reading: boolean;
  onChunkSeen?: OnChunkSeen;
}) {
  const passage = useRef<HTMLDivElement>(null);
  useChunkViews(passage, onChunkSeen, chunks.map((c) => c.id).join(" "));
  return (
    <div
      ref={passage}
      className={cn("mt-4", reading && "rounded-[12px] bg-[#e5dfd3] px-5 py-4")}
    >
      {chunks.map((chunk, i) => (
        <Fragment key={chunk.id}>
          {i > 0 && (
            <div
              aria-hidden="true"
              className={cn(
                "h-px",
                reading
                  ? "my-[30px] bg-nevo-near-black/16"
                  : "my-[26px] bg-nevo-near-black/10",
              )}
            />
          )}
          <div data-chunk-id={chunk.id}>
            <Paragraphs text={chunk.text} className={className} />
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/**
 * Watches the server chunks inside `watched` - and `watched` itself, when it
 * is one - and reports each crossing once, as `chunkCrossing` reads it.
 * Returns a way to mark one passed by hand: the tap-to-continue flow moves on
 * from a part without it ever scrolling away.
 *
 * `showing` names what is on screen, so the watch is re-laid when it changes.
 * Nothing is watched where the browser has no IntersectionObserver: no
 * reading is sent rather than a guessed one.
 */
/**
 * RE-CHUNKING, 17d S4 (Hub, 30 Nov): "A section that was one screen becomes
 * several, with fewer items on each. It arrives mid-section with no
 * announcement - no 'we've split this up', no chunk numbers, no '2 of 5'. The
 * child simply finds fewer things on the screen and moves through them with
 * the ordinary forward chevron." So: one server chunk on screen, the part the
 * player says (`part`), and no control of its own - Next and Back are the
 * way through. Each part reports as its chunk, as the other part flows' do:
 * `entered` as it shows, `passed` as the child moves on past it; and how far
 * through the parts they are is how far down the body they have seen (B90).
 */
function RechunkedBody({
  chunks,
  part,
  className,
  reading,
  onReadProgress,
  onChunkSeen,
}: {
  chunks: readonly { id: string; text: string }[];
  part: number;
  className: string;
  reading: boolean;
  onReadProgress?: (pct: number) => void;
  onChunkSeen?: OnChunkSeen;
}) {
  const at = Math.max(0, Math.min(part, chunks.length - 1));
  const total = chunks.length;
  const shown = useRef<HTMLElement>(null);
  const chunkId = chunks[at]?.id ?? "";
  const markPassed = useChunkViews(shown, onChunkSeen, chunkId);
  useEffect(() => {
    onReadProgress?.(Math.round(((at + 1) / total) * 100));
  }, [at, total, onReadProgress]);
  // The part moved on from, forward, is passed.
  const before = useRef(at);
  useEffect(() => {
    if (at > before.current) {
      const left = chunks[before.current]?.id;
      if (left) markPassed(left);
    }
    before.current = at;
  }, [at, chunks, markPassed]);
  return (
    <div ref={shown as RefObject<HTMLDivElement | null>} className="mt-4">
      <div
        key={at}
        data-chunk-id={chunkId}
        data-rechunked
        className={cn(
          reading && "rounded-[12px] bg-[#e5dfd3] px-5 py-4",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300",
        )}
      >
        <Paragraphs text={chunks[at]?.text ?? ""} className={className} />
      </div>
    </div>
  );
}

function useChunkViews(
  watched: RefObject<HTMLElement | null>,
  onChunkSeen: OnChunkSeen | undefined,
  showing: string,
): (chunkId: string) => void {
  const states = useRef(new Map<string, ChunkState>());
  const report = useRef(onChunkSeen);
  useEffect(() => {
    report.current = onChunkSeen;
  });
  const note = useCallback((id: string, seen: ChunkSighting) => {
    const next = chunkCrossing(states.current.get(id), seen);
    states.current.set(id, next.state);
    if (next.action) report.current?.(id, next.action);
  }, []);
  useEffect(() => {
    const root = watched.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const targets = [
      root,
      ...root.querySelectorAll<HTMLElement>("[data-chunk-id]"),
    ].filter((el) => el.dataset.chunkId);
    if (targets.length === 0) return;
    const watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.chunkId;
        // A part the flow has already replaced is gone, not read past.
        if (!id || !entry.target.isConnected) continue;
        note(id, sightingOf(entry, window.innerHeight));
      }
    });
    targets.forEach((el) => watcher.observe(el));
    return () => watcher.disconnect();
  }, [watched, note, showing]);
  return useCallback((id: string) => note(id, "above"), [note]);
}

/**
 * THE ATTENTION ACCOMMODATION'S READING BY GROUPS (Lydia, 19 Nov, L7; 17e).
 *
 * One reading group at a time: its chunks together, 17c's silent rules
 * between them, "Tap to continue" under it while groups are left. Where the
 * server marks a group `pauseAfter`, tapping on from it hands the child to
 * the player's pause screen (`onPause`), and they come back on the next
 * group. After the last group there is no tap: the pause there is the
 * player's, on Next. See `ReadingPauseScreen`.
 *
 * 37C'S REST BETWEEN THE OTHERS (Lydia, 8 Dec, L141). Under the attention
 * accommodation, tapping on from a group the server did not mark brings the
 * player's rest, as it does between parts (`onRest`), and the child comes
 * back on the next group. Before, the groups replaced the rest, and every
 * lesson the server sends has groups, so the accommodation showed only in a
 * lesson without them. A marked group keeps 17e's pause, the engine's own.
 *
 * Read progress is the groups shown, as the chunk flow's is its parts - the
 * player keeps Next back while groups are left (37c). Every chunk in a group
 * reports as itself: `entered` as it shows, `passed` when the child taps on.
 */
function GroupedBody({
  chunks,
  groups,
  className,
  reading,
  startAt,
  onReadProgress,
  onChunkSeen,
  onPause,
  onRest,
}: {
  chunks: readonly { id: string; text: string }[];
  groups: readonly { id: string; chunkIds: string[]; pauseAfter: boolean }[];
  className: string;
  reading: boolean;
  startAt?: number;
  onReadProgress?: (pct: number) => void;
  onChunkSeen?: OnChunkSeen;
  /** The pause after a `pauseAfter` group, coming back at `resumeAt`. */
  onPause?: (resumeAt: number) => void;
  /** The player's rest after any other group (37c, L141), back at `resumeAt`. */
  onRest?: (resumeAt: number) => void;
}) {
  const total = groups.length;
  const [part, setPart] = useState(() =>
    Math.min(Math.max(startAt ?? 0, 0), total - 1),
  );
  const shown = useRef<HTMLElement>(null);
  const group = groups[part];
  const markPassed = useChunkViews(shown, onChunkSeen, group.id);

  useEffect(() => {
    onReadProgress?.(Math.round(((part + 1) / total) * 100));
  }, [part, total, onReadProgress]);

  const text = new Map(chunks.map((c) => [c.id, c.text]));
  const last = part === total - 1;
  return (
    <div ref={shown as RefObject<HTMLDivElement | null>} className="mt-4">
      <div
        key={part}
        className={cn(
          reading && "rounded-[12px] bg-[#e5dfd3] px-5 py-4",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300",
        )}
      >
        {group.chunkIds.map((id, i) => (
          <Fragment key={id}>
            {i > 0 && (
              <div
                aria-hidden="true"
                className={cn(
                  "h-px",
                  reading
                    ? "my-[30px] bg-nevo-near-black/16"
                    : "my-[26px] bg-nevo-near-black/10",
                )}
              />
            )}
            <div data-chunk-id={id}>
              <Paragraphs text={text.get(id) ?? ""} className={className} />
            </div>
          </Fragment>
        ))}
      </div>
      {!last && (
        <button
          type="button"
          onClick={() => {
            group.chunkIds.forEach((id) => markPassed(id));
            if (group.pauseAfter && onPause) onPause(part + 1);
            else if (onRest) onRest(part + 1);
            else setPart((p) => p + 1);
          }}
          className="mt-5 flex h-11 w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy/8 px-5 text-[14px] font-medium text-nevo-navy transition hover:bg-nevo-navy/12 active:scale-[0.99]"
        >
          Tap to continue
        </button>
      )}
    </div>
  );
}

/**
 * SLOWER, ONE STEP AT A TIME (17j, in the player since 28 Nov). "One step
 * holds the screen. The two that follow are not below it, so there is
 * nothing to scroll past and nothing to skim ahead to." The numeral carries
 * no total ("The numeral reads 2 and carries no total"), and the step before
 * is gone rather than collapsed above it. The pause card beneath carries the
 * way on to the next step; under the last there is none, and Next is the way
 * on, as the arrows stay under Slower (that pace is the child's to leave).
 */
function SlowerSteps({
  steps,
  reading,
}: {
  steps: readonly string[];
  reading: boolean;
}) {
  const [at, setAt] = useState(0);
  const last = at === steps.length - 1;
  return (
    <>
      <div className="mt-5 flex flex-col gap-3">
        <div
          key={at}
          data-slower-step={at + 1}
          className="flex items-start gap-3.5 rounded-[12px] bg-nevo-cream-elevated px-4.5 py-4 shadow-elevation-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
        >
          <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-nevo-navy text-sm font-semibold text-nevo-cream">
            {at + 1}
          </span>
          <p
            className={cn(
              "text-base leading-[1.6] text-nevo-near-black/82 sm:text-[18px] xl:text-[19px]",
              // Frame 17 sizes a step like the body: the reading size,
              // never smaller, on the card's own 1.6 line height.
              reading && [BOX_READING, "leading-[1.6]"],
            )}
          >
            {steps[at]}
          </p>
        </div>
      </div>
      {!last && (
        <SlowerPauseCard reading={reading} onKeepGoing={() => setAt((a) => a + 1)} />
      )}
    </>
  );
}

/**
 * 17j's pause card, under a step or a part the child is reading slower: a
 * quiet dot, its one line (`SLOWER_PAUSE_LINE`) and Keep going - "no heading
 * above it, no second control beside it", no countdown. The step above stays
 * readable; this is the way on to the next.
 *
 * /me's own 17j draws the dot and Keep going with no line. Whether /me goes
 * without it is Lydia's (M46, `ME_HELD_WORDS.slowerWordless`); until she
 * rules, /me shows the school's line, as it always has.
 */
function SlowerPauseCard({
  reading,
  onKeepGoing,
}: {
  reading: boolean;
  onKeepGoing: () => void;
}) {
  const wordless = useLearnerRoute() === "me" && ME_HELD_WORDS.slowerWordless;
  return (
    <div
      data-slower-pause
      className="mt-5 flex flex-col items-center gap-4 rounded-[12px] bg-nevo-cream-elevated px-5 py-[22px] shadow-elevation-1 sm:mt-6 sm:gap-[18px] sm:px-6 sm:py-[26px]"
    >
      <span aria-hidden className="size-[9px] shrink-0 rounded-full bg-nevo-violet" />
      {!wordless && (
        <p
          className={cn(
            "max-w-[240px] text-center text-base leading-[1.6] text-nevo-near-black/82 sm:max-w-[300px] sm:text-[18px] xl:text-[19px]",
            reading && [BOX_READING, "leading-[1.6]"],
          )}
        >
          {SLOWER_PAUSE_LINE}
        </p>
      )}
      <button
        type="button"
        onClick={onKeepGoing}
        className="h-[52px] w-full cursor-pointer rounded-[10px] bg-nevo-navy text-base font-medium text-nevo-cream transition-[filter,transform,scale] hover:brightness-108 active:scale-[0.99] sm:max-w-[320px]"
      >
        Keep going
      </button>
    </div>
  );
}

/**
 * The chunked reading flow: one short part at a time behind a "Tap to
 * continue", with the calm 4-second breathing pause between parts. The
 * continue control simply surfaces when the pause is over - never a countdown,
 * never pressure.
 *
 * TWO CALLERS, so it is not named for either: the `attention` accommodation
 * (37c), which the engine owns, and the child picking Slower, which the child
 * owns. The parts are the same; what lies between them is not. The
 * accommodation's is the rest above. Slower's is 17j's pause card (since
 * the 28 Nov handoff): the part stays on screen, "Take your time." and Keep
 * going beneath it, and no rest screen - `slower`.
 *
 * THE PARTS ARE THE SERVER'S CHUNKS (SCRUM-234), two or more of them - the
 * segment shows a body with fewer whole, and never splits one itself (B114).
 * Each part reports as its chunk: `entered` as it shows, `passed` when the
 * child taps on from it.
 *
 * NO COUNT OF THE PARTS. It read "Part 1 of 3", and with the server's chunks
 * that counted chunks. Design, 9 Oct: "Drop it... nothing about chunking is
 * ever surfaced to a child." "Tap to continue" alone says there is more,
 * and the last part simply has none.
 */
function ChunkedBody({
  chunks,
  className,
  reading,
  startAt,
  onRest,
  slower = false,
  onReadProgress,
  onChunkSeen,
}: {
  chunks: readonly { id: string; text: string }[];
  className: string;
  reading: boolean;
  /** The part to open on, where the player's rest left the child (37c). */
  startAt?: number;
  /** The player's rest between parts (37c): back at `resumeAt` after it. */
  onRest?: (resumeAt: number) => void;
  /**
   * The child asked for Slower (17j): the part stays on screen with the
   * pause card beneath it, and Keep going shows the next - no "Tap to
   * continue" and no rest screen between, which are the attention
   * accommodation's (37c).
   */
  slower?: boolean;
  onReadProgress?: (pct: number) => void;
  onChunkSeen?: OnChunkSeen;
}) {
  const parts = chunks.map((c) => c.text);
  const [part, setPart] = useState(() =>
    Math.min(Math.max(startAt ?? 0, 0), Math.max(chunks.length - 1, 0)),
  );
  const [pausing, setPausing] = useState(false);
  const [pauseReady, setPauseReady] = useState(false);
  const shown = useRef<HTMLElement>(null);
  const chunkId = chunks[part]?.id;
  const markPassed = useChunkViews(
    shown,
    onChunkSeen,
    pausing ? "" : (chunkId ?? ""),
  );

  /*
   * TELL THE PLAYER HOW MUCH OF THE BODY THE CHILD HAS ACTUALLY SEEN.
   *
   * Without this the attention accommodation fabricates a reading signal. A
   * chunk is a third of the body and so always fits: any scroll of the column
   * reads as its bottom, and the player would send that as the whole segment
   * read. A child who stopped at the first of three parts would be reported
   * to the adaptation engine as having read all of it, and the engine learns
   * from that.
   *
   * Worse, it would have been wrong for precisely the children this
   * accommodation exists to help: only a child WITH the attention
   * accommodation is ever chunked, so only their signal would be corrupted.
   *
   * Reported on mount as well as on change, because the first of three parts
   * is already a claim - "a third", not "all of it".
   */
  const total = parts.length;
  useEffect(() => {
    onReadProgress?.(Math.round(((part + 1) / total) * 100));
  }, [part, total, onReadProgress]);

  useEffect(() => {
    if (!pausing) return;
    const t = setTimeout(() => setPauseReady(true), PAUSE_REVEAL_MS);
    return () => clearTimeout(t);
  }, [pausing]);

  if (pausing) {
    return (
      <div className="mt-6 flex flex-col items-center py-10 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
        {/* The frame's quiet ring above the line (37c's rest, in the player
            since 28 Nov). Its ink stays at /82: the frame's /55 is 3.2:1 on
            cream, under AA for the one sentence on the screen. */}
        <span
          aria-hidden
          data-rest-ring
          className="mb-6 size-10 rounded-full border-2 border-nevo-violet/40"
        />
        <p className="text-[17px] leading-[1.6] text-nevo-near-black/82">
          Take a breath. Ready when you are.
        </p>
        {/*
         * Inert until it has surfaced, not merely invisible. `opacity-0` with
         * `pointer-events-none` stops a mouse and stops nothing else: the
         * button stayed in the tab order and a screen reader announced a live
         * "Continue" the moment the pause began. A child using a keyboard or
         * switch access could skip the breathing pause without knowing it was
         * there, and a child using a reader was told about a control they
         * could not see. `disabled` closes both while leaving the fade alone.
         */}
        <button
          type="button"
          disabled={!pauseReady}
          onClick={() => {
            setPausing(false);
            setPauseReady(false);
            setPart((p) => p + 1);
          }}
          className={cn(
            "mt-7 flex h-12 cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy px-7 text-[15px] font-semibold text-nevo-cream transition-opacity duration-500",
            pauseReady ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          Continue
        </button>
      </div>
    );
  }

  const last = part === parts.length - 1;
  return (
    <div ref={shown as RefObject<HTMLDivElement | null>} className="mt-4">
      <div
        key={part}
        data-chunk-id={chunkId}
        className={cn(
          reading && "rounded-[12px] bg-[#e5dfd3] px-5 py-4",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300",
        )}
      >
        <Paragraphs text={parts[part]} className={className} />
      </div>
      {!last && slower && (
        <SlowerPauseCard
          reading={reading}
          onKeepGoing={() => {
            if (chunkId) markPassed(chunkId);
            setPart((p) => p + 1);
          }}
        />
      )}
      {!last && !slower && (
        <button
          type="button"
          onClick={() => {
            if (chunkId) markPassed(chunkId);
            // The player's own rest state, in its chrome (37c), where it
            // draws one; this column's otherwise.
            if (onRest) {
              onRest(part + 1);
              return;
            }
            setPausing(true);
          }}
          className="mt-5 flex h-11 w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy/8 px-5 text-[14px] font-medium text-nevo-navy transition hover:bg-nevo-navy/12 active:scale-[0.99]"
        >
          Tap to continue
        </button>
      )}
    </div>
  );
}
