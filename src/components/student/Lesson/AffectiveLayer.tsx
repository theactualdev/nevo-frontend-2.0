"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { Button, NevoKeyboard } from "@/components/shared";
import { cn } from "@/lib/utils";
import { FOCUS_ON_SHAPE } from "./focusOnShape";

/**
 * The pieces §4's instructions are applied WITH. Not new screens - small
 * modulations the player composes onto the segment it is already showing.
 * Nothing here labels the student; every piece reads as the lesson being
 * helpful, not the system diagnosing.
 *
 * NAMED FOR THE INSTRUCTION, NEVER THE STATE, since 17 Sep. These were
 * `BoredomOfferPill`, `ConfusionSupport` and `FrustrationHint`, which said out
 * loud that the frontend knows which state a child is in - the one thing §4
 * says it never does. Only the authored demo ever reached them, so no child
 * saw a consequence; the cost was that the next person to read this file would
 * learn the wrong model of the system from the names alone.
 */

/**
 * The pill below is drawn 36px tall and touched at 44: the button is the hit
 * area, the inner span is the pill, and `-my-1` keeps the layout the frame
 * draws. The focus ring goes on the pill, not the hit area (`FOCUS_ON_SHAPE`).
 *
 * There were two pills. `DifficultyOfferPill` - "Ready for something
 * harder?" - went with design's 1 Oct ruling retiring the step-up (D28).
 */
const PILL_HIT = cn(
  "group -my-1 inline-flex h-11 cursor-pointer items-center",
  FOCUS_ON_SHAPE.hit,
);

/** 37b's `socraticQ`: one guided question, a 40px row on the cream card. */
const PROMPT_ROW =
  "flex min-h-10 items-center rounded-[10px] bg-nevo-cream px-4 py-2 text-[13.5px] leading-[1.45] text-nevo-near-black";

/** 38's `qActive`: the prompt being answered, ringed in violet. */
const PROMPT_ACTIVE = "border-[1.5px] border-nevo-violet/60 py-[11px]";
/** 38's `qAnswered`, without the quoted answer - see `SocraticPanel`. */
const PROMPT_ANSWERED = "bg-nevo-violet/14 text-[13px] text-nevo-near-black/72";
/** 38's `qIdle`: the other prompts, while one is being answered. */
const PROMPT_IDLE = "text-nevo-near-black/72";

/** 38's Send: full width, 44px, navy - never greyed out. */
const SEND =
  "flex h-11 w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy text-[14px] font-semibold text-nevo-cream transition-[filter,transform,scale] hover:brightness-108 active:scale-[0.985]";

/**
 * KEEP GOING IS SECONDARY, WHEREVER IT IS (Lydia, SCRUM-275, 22 Oct): "Two
 * identical navy buttons is a defect, not a choice. One primary per sheet and
 * it is the action that progresses the check, so Try again or Send. Keep
 * going is secondary, not navy, not full-width. Navy stays reserved for the
 * primary action."
 *
 * No frame draws it yet, so it is the student app's own secondary: the
 * design system's ghost button (`Button`, Design System v2 §6), as the lesson
 * already pairs it under a navy primary - "Leave for now", "Back to my
 * lessons", "Review answers" - at the system's 44px (`md`) and sized to its
 * words rather than the sheet. Navy words, no fill.
 *
 * The Socratic panel's. Where it stands alone - the hand-off's "Let's keep
 * going." - it is still not promoted: there is no check left to progress, so
 * there is no primary. A quick check answered right is not this button any
 * more: it is the Lesson Check frame's navy Continue (Lydia, 25 Oct) - see
 * `QuickCheckSheet`.
 */
export function KeepGoingButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="md"
      onClick={onClick}
      className={cn("mx-auto flex w-fit px-6 text-[15px]", className)}
    >
      Keep going
    </Button>
  );
}

/** `GuidedAnswerRequest.responseLength` is 0 to 10000 on the contract. */
const MAX_RESPONSE_LENGTH = 10_000;

/** Frame 38's line for Send on an empty write-in, verbatim. */
const TYPE_FIRST = "Type a little first, then Send.";
/**
 * Send with no choice picked. Design ruled the behaviour ("exactly as the
 * empty written answer does") and drew no words for it, so this is the drawn
 * sentence with a pick in place of typing - ruled correct as written by
 * product (7 Oct).
 */
const PICK_FIRST = "Pick one first, then Send.";

/**
 * 17d S6's lead line over a guided question asked again after a miss, verbatim
 * (Lesson Player frame, `reask`). Only with the step's explanation under it:
 * the server asks the SAME question again, not a reworded one, so the line
 * would claim a different way that is not there without the explanation to
 * be it (rule 10, Hub 2 Nov; reworded re-asks are Teslim ask 24).
 */
export const REASK_LEAD = "Let's come at it a different way.";

/**
 * The design system's "not that one" pulse (the solver's, SCRUM-94): a soft
 * violet ring that plays once over what was answered and moves nothing.
 * Keyed by `run`, so each miss plays it again. Reduced motion skips it.
 */
function MissPulse({ run }: { run: number }) {
  if (run === 0) return null;
  return (
    <span
      key={run}
      aria-hidden
      data-miss-pulse
      className="pointer-events-none absolute inset-0 rounded-[10px] motion-safe:animate-nevo-nudge"
    />
  );
}

/** 38's in-place note under a Send that had nothing to send. */
function SendNudge({ children }: { children: string }) {
  return (
    <div
      role="status"
      className="mt-2.5 flex items-start gap-2 rounded-[10px] bg-nevo-violet/18 px-[13px] py-2.5"
    >
      <span
        aria-hidden
        className="mt-[5px] size-[7px] shrink-0 rounded-full bg-nevo-violet"
      />
      <span className="text-[12.5px] leading-[1.5] text-nevo-near-black">
        {children}
      </span>
    </div>
  );
}

/** Every prompt opened and not answered, said once and forgotten. */
function leave(still: Set<string>, onAbandon?: (promptId: string) => void) {
  for (const id of still) onAbandon?.(id);
  still.clear();
}

/** A copy of `map` without `key`, for a state update. */
function without<V>(map: ReadonlyMap<string, V>, key: string) {
  const next = new Map(map);
  next.delete(key);
  return next;
}

/** How a guided step is answered, as the server names it. */
export type GuidedAnswerType =
  | "single_choice"
  | "multiple_choice"
  | "numeric"
  | "boolean"
  | "text";

/** A row the panel lists: an answerable prompt, or a bare guided question. */
export interface PanelPrompt {
  /** Absent on a bare `guidedQuestions` string, which cannot be answered. */
  id?: string;
  prompt: string;
  /** The choices, as drawn. */
  options?: string[];
  /**
   * What each choice is answered with, by position: the option's own value,
   * which the server marks by (`answer_matches`). Absent: the drawn words.
   */
  optionValues?: (string | number | boolean)[];
  /** The server's answer type, where it names one. */
  answerType?: GuidedAnswerType;
}

/**
 * What a reply carries: the option picked (`option` for a word, `answer` for
 * a number or true/false), a numeric step's entry (`answer`), or how much was
 * written. Never free words - there is no shape here that could hold them.
 */
export type GuidedReply =
  | { option: string }
  | { answer: string | number | boolean }
  | { responseLength: number };

/**
 * What the server made of an answer (`GuidedAnswerResponse`), as the panel
 * uses it. Null, or nothing at all from `onAnswer`, is an answer it did not
 * mark: the prompt closes as answered, as it always did.
 */
export interface GuidedMarking {
  /** Right, wrong, or null for an answer it could not mark. */
  correct: boolean | null;
  /** The step's explanation after a miss, where it does not give it away. */
  feedback?: string | null;
  /**
   * The question asked again after a miss in other words, where the step has
   * them (`reaskPrompt`, 8c67353): the server sends it as the step's prompt.
   */
  reask?: string | null;
  /** The prompt to answer next after a right answer, if there is one. */
  next?: string | null;
  /** Every step passed. */
  panelComplete: boolean;
  /** Answered out of turn: the prompt the server is asking now. */
  current?: string;
}

/**
 * `moved_on` the first time a prompt is answered, `asked_again` every time
 * after (B41): the child went back to the same question rather than on.
 */
export type GuidedAnswerOutcome = "moved_on" | "asked_again";

/**
 * How the panel was reached, which decides how it ends - see `SocraticPanel`.
 */
export type PanelEntry = "self" | "handoff";

/**
 * `show_socratic_panel`: "Which part is unclear?" opens 2-3 guided questions
 * that think the idea through rather than handing the answer over. The panel
 * never blocks (no scrim) and carries its own visible 44px dismiss.
 *
 * ANSWERED IN THE PANEL, AS FRAME 38 DRAWS IT (design, 6 Oct). Each prompt
 * with an id is a target. Tapping one rings it and opens its answer under it:
 * - WITH CHOICES, single select and then a separate Send. "Picking isn't
 *   answering": a choice sits selected until Send, and changing it first is
 *   just a change.
 * - WITH NO CHOICES, one line, the Nevo keyboard inside the sheet, and Send.
 * Either way Send is there from the start, and pressed with nothing to send
 * it stays pressable and says so in place rather than going grey (design, 6
 * Oct: "exactly as the empty written answer does"). The written path's words
 * are the frame's; the choices path has none drawn, so its line is the same
 * sentence for a pick - see `PICK_FIRST`.
 *
 * THE CHILD'S WORDS STAY HERE. Free writing sends its length and nothing
 * else, and the field is cleared once it is sent. A numeric step's entry and
 * a picked choice are answers to a markable question, and go as answers
 * (`GuidedReply`; Hub, 2 Nov).
 *
 * THE SERVER MARKS IT, AND THE PANEL FOLLOWS (audit, 2 Nov, launch-level:
 * every written answer was refused and the reply ignored). `onAnswer`'s
 * promise is the server's marking (`GuidedMarking`):
 * - Right: the prompt takes 38's answered tint, and the next one the server
 *   names opens.
 * - A miss re-asks rather than advancing (17d S6): the same question, its
 *   field or pick cleared to try again. With the step's explanation, 17d's
 *   lead line and the explanation over it; with none, no words - the design
 *   system's soft violet pulse, so the child knows to try again. No verdict,
 *   no counter, nothing crossed out.
 * - Out of turn: the prompt the server is asking opens instead.
 * - Not marked (no reply, a refusal, a prompt the server holds no key for):
 *   as before - it closes, takes the answered tint and stays a target, and
 *   opening it again and sending is the child asking again (`asked_again`).
 *
 * KEEP GOING FROM THE MOMENT IT OPENS (Lydia, SCRUM-275, 21 Oct): "The panel
 * is support, not a test, and a child has to be able to leave it." So frame
 * 38's Keep going is at the panel's foot, pressable, before anything is
 * answered and whichever way the panel was reached. It closes the panel, and
 * then does what the way in says (`onKeepGoing`): back to the check after a
 * hand-off, asked afresh (Lydia's gate, 23 Oct: never on past a wrong check),
 * nothing more on a panel the child opened, which is theirs to close - no
 * completion condition, nothing to answer first. It is the
 * SECONDARY action, never a second navy one (Lydia, SCRUM-275, 22 Oct): Send
 * and Try again are the primary - see `KeepGoingButton`.
 *
 * TWO ENDING LINES, AND THE PANEL IS TOLD WHICH (SCRUM-241, frame 38 §4 and
 * 38a). Once every answerable prompt has been answered, above Keep going:
 * - "self", the child opened it from the confusion prompt: "Want to try the
 *   question again now?" and Try again, the way back to the question. Only
 *   where there is a question to go back to (`onTryAgain`); otherwise no
 *   line, and Keep going alone.
 * - "handoff", the system handed the child off after repeated attempts at the
 *   check: the panel arrives open, with nothing to accept or decline, and
 *   ends on "Let's keep going." over the same Keep going. No Try again on
 *   the panel itself; its Keep going is the way back to the check, asked
 *   afresh, since a hand-off moves no one past a wrong check (Lydia's gate,
 *   23 Oct - the player's `backToCheckAfterHandoff`).
 * Which one is never worked out from what the child does in here. The backend
 * owns the hand-off and the front end never counts attempts.
 *
 * ABOVE BACK AND NEXT, NEVER OVER THEM (Lydia, SCRUM-275, over frame 38's
 * sheet at the foot): "A panel that covers the only way onward, at the moment
 * a child is already struggling, breaks the rule that no screen leaves
 * someone with only the browser's back button." The player hands it the row
 * above its arrows (`dock`), where it takes its height from the reading
 * column - up to its own 85dvh and never past the arrows - and scrolls
 * inside. In flow at every width, so nothing pins it over the arrow row.
 *
 * NOTHING WITHOUT A QUESTION (rule 5). The server sends no dialogue when the
 * failed question has no guided questions of its own (Teslim, 21 Oct), and
 * none is made up here: with no prompts there is no panel, not a sheet with
 * a heading, an ending and nothing to think about.
 *
 * NOT RENDERED from the frame's endings: the "You've got it" label and the
 * sentence naming the idea ("That's photosynthesis."). Guided answers are not
 * marked, so nothing says the child got it, and no field names the idea.
 *
 * Leaving a prompt the child had opened without sending is `abandoned`, said
 * once - on the panel's close, Keep going, or as the segment moves on under
 * it.
 */
export function SocraticPanel({
  prompts,
  entry = "self",
  onTryAgain,
  onKeepGoing,
  onShown,
  onAnswer,
  onAbandon,
  dock,
}: {
  prompts: PanelPrompt[];
  /** How the panel was reached. Told at the way in, never inferred. */
  entry?: PanelEntry;
  /** The self-opened ending's way back to the question. */
  onTryAgain?: () => void;
  /**
   * What Keep going does after it closes the panel: back to the check, asked
   * afresh, for a hand-off. Absent, Keep going only closes it.
   */
  onKeepGoing?: () => void;
  /**
   * The player's row above Back and Next, which the open panel is drawn
   * into. Without one it is drawn where it is mounted, in flow - never over
   * the screen.
   */
  dock?: HTMLElement | null;
  /**
   * The panel opened, first time only, with these answerable prompts on
   * screen - none when it lists only bare questions.
   */
  onShown?: (promptIds: string[]) => void;
  /**
   * The child pressed Send on a prompt. The server's marking, where there is
   * one to wait for - see `GuidedMarking`.
   */
  onAnswer?: (
    promptId: string,
    reply: GuidedReply,
    outcome: GuidedAnswerOutcome,
  ) => void | Promise<GuidedMarking | null>;
  /** The child left a prompt they had opened without sending. */
  onAbandon?: (promptId: string) => void;
}) {
  // A hand-off arrives open; the child opens it otherwise.
  const [open, setOpen] = useState(entry === "handoff");
  const [active, setActive] = useState<string | null>(null);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  /** The choice sitting selected, per prompt, until Send. */
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  /** What the child has typed, per prompt - on this screen and nowhere else. */
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  /** The prompt whose Send was pressed with nothing picked or typed. */
  const [nudged, setNudged] = useState<string | null>(null);
  /**
   * The last miss the server marked: on which prompt, the step's explanation
   * if it sent one, and how many misses so far (which replays the pulse).
   */
  const [missed, setMissed] = useState<{
    id: string;
    feedback: string | null;
    reask: string | null;
    run: number;
  } | null>(null);
  /** Every step passed, as the server says. */
  const [complete, setComplete] = useState(false);
  /** A reply is out: a second Send waits for it, rather than racing it. */
  const marking = useRef(false);
  // Read by the unmount cleanup, which sees only refs.
  const opened = useRef<Set<string>>(new Set());
  const shown = useRef(false);
  const abandon = useRef(onAbandon);
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    abandon.current = onAbandon;
  }, [onAbandon]);

  // The segment moving on under an open prompt leaves it too. The set is the
  // same object for the panel's whole life, so it is safe to hold here.
  useEffect(() => {
    const still = opened.current;
    return () => leave(still, abandon.current);
  }, []);

  // A write-in opens ready to type into, so a hardware keyboard works too.
  useEffect(() => {
    if (active) field.current?.focus();
  }, [active]);

  // Said once, the first time the panel is on screen: opened by the child, or
  // arriving open on a hand-off.
  // A panel with no questions is not drawn, so it is never shown either.
  useEffect(() => {
    if (!open || prompts.length === 0 || shown.current) return;
    shown.current = true;
    onShown?.(prompts.flatMap((p) => (p.id ? [p.id] : [])));
  }, [open, prompts, onShown]);

  const openPanel = () => setOpen(true);

  const closePanel = () => {
    setOpen(false);
    setActive(null);
    setNudged(null);
    leave(opened.current, onAbandon);
  };

  /** Keep going: the panel closes, then whatever the way in leads on to. */
  const keepGoing = () => {
    closePanel();
    onKeepGoing?.();
  };

  /*
   * WORKED THROUGH: every prompt that can be answered has been. A panel of
   * bare questions has nothing to answer, so only a hand-off counts it as
   * worked through from the start, and says its line at once.
   */
  const answerable = prompts.flatMap((p) => (p.id ? [p.id] : []));
  const workedThrough =
    complete ||
    (answerable.length > 0
      ? answerable.every((id) => answered.has(id))
      : entry === "handoff");
  const ending: { line: string; tryAgain?: () => void } | undefined =
    workedThrough && active === null
      ? entry === "handoff"
        ? { line: "Let's keep going." }
        : onTryAgain && {
            line: "Want to try the question again now?",
            tryAgain: onTryAgain,
          }
      : undefined;
  const tryAgain = ending?.tryAgain;

  const toggle = (id: string) => {
    // An answered prompt opened again is not abandoned if it is left: it was
    // answered. Only one never sent can be.
    if (!answered.has(id)) opened.current.add(id);
    setNudged(null);
    setActive(active === id ? null : id);
  };

  /** What was sent is let go of: the pick, or the field, empty again. */
  const clearAnswer = (id: string) => {
    setPicked((prev) => without(prev, id));
    setDrafts((prev) => without(prev, id));
  };

  /** Not marked: closed, answered, and still a target - as it always was. */
  const answeredUnmarked = (id: string) => {
    opened.current.delete(id);
    setAnswered((prev) => new Set(prev).add(id));
    clearAnswer(id);
    setActive((on) => (on === id ? null : on));
  };

  /** The server's marking, followed - see `GuidedMarking`. */
  const follow = (id: string, marked: GuidedMarking | null) => {
    if (marked?.current && marked.current !== id) {
      opened.current.add(marked.current);
      setActive(marked.current);
      return;
    }
    if (!marked || marked.correct === null) {
      answeredUnmarked(id);
      if (marked?.panelComplete) setComplete(true);
      return;
    }
    if (marked.correct === false) {
      // Asked again: the same question, cleared to try again.
      clearAnswer(id);
      setMissed((was) => ({
        id,
        feedback: marked.feedback?.trim() || null,
        reask: marked.reask?.trim() || null,
        // This step's misses: a miss on another step starts its own count.
        run: was?.id === id ? was.run + 1 : 1,
      }));
      setActive(id);
      // Back in the field it was typed in, ready to try again.
      field.current?.focus();
      return;
    }
    opened.current.delete(id);
    setAnswered((prev) => new Set(prev).add(id));
    clearAnswer(id);
    setMissed(null);
    if (marked.panelComplete) {
      setComplete(true);
      setActive(null);
      return;
    }
    const next = marked.next;
    if (next && prompts.some((p) => p.id === next)) {
      opened.current.add(next);
      setActive(next);
    } else {
      setActive(null);
    }
  };

  const send = (id: string, reply: GuidedReply) => {
    if (marking.current) return;
    const outcome: GuidedAnswerOutcome = answered.has(id)
      ? "asked_again"
      : "moved_on";
    setNudged(null);
    const reply$ = onAnswer?.(id, reply, outcome);
    if (!reply$) {
      answeredUnmarked(id);
      return;
    }
    marking.current = true;
    reply$
      .then(
        (marked) => follow(id, marked),
        () => follow(id, null),
      )
      .finally(() => {
        marking.current = false;
      });
  };

  const sendPicked = (id: string, prompt: PanelPrompt) => {
    const choice = picked.get(id);
    if (choice === undefined) {
      setNudged(id);
      return;
    }
    // By the option's value, which is what the server marks.
    const at = (prompt.options ?? []).indexOf(choice);
    const value = at >= 0 ? prompt.optionValues?.[at] : undefined;
    if (value === undefined || typeof value === "string") {
      send(id, { option: value ?? choice });
    } else {
      send(id, { answer: value });
    }
  };

  const sendWritten = (id: string, prompt: PanelPrompt) => {
    const text = (drafts.get(id) ?? "").trim();
    if (text.length === 0) {
      setNudged(id);
      return;
    }
    // A number for a numeric step is its answer; free words never leave.
    send(
      id,
      prompt.answerType === "numeric"
        ? { answer: text }
        : { responseLength: Math.min(text.length, MAX_RESPONSE_LENGTH) },
    );
  };

  const write = (id: string, next: (text: string) => string) => {
    setNudged(null);
    setDrafts((prev) => new Map(prev).set(id, next(prev.get(id) ?? "")));
  };

  /** The prompt open for a write-in, which is what docks the keyboard. */
  const writingInPrompt = prompts.find(
    (p) => p.id !== undefined && p.id === active && !p.options?.length,
  );
  const writingIn = writingInPrompt?.id ?? null;

  // No questions sent, none made up: no panel (rule 5).
  if (prompts.length === 0) return null;

  /** Into the player's row above the arrows, or where it is mounted. */
  const place = (sheet: ReactNode) =>
    dock ? createPortal(sheet, dock) : sheet;

  return (
    <>
      <div className="mb-4 flex justify-center">
        <button
          type="button"
          // Named on the button, not only in the pill's inner span - the
          // key-term chips' pattern, unnamed on the 20 Oct production run.
          aria-label="Which part is unclear?"
          aria-expanded={open}
          onClick={openPanel}
          className={PILL_HIT}
        >
          <span
            className={cn(
              "inline-flex h-9 items-center rounded-[20px] bg-nevo-cream-elevated px-[18px] text-[13px] text-nevo-near-black transition-transform group-active:scale-[0.98]",
              FOCUS_ON_SHAPE.shape,
            )}
          >
            Which part is unclear?
          </span>
        </button>
      </div>
      {open &&
        place(
        /* In flow, not fixed: the dock is a row of the player's column, so
           the sheet's height comes out of the reading column and the arrows
           stay below it. Positioned only so its shadow paints over the
           column's text. */
        <div className="relative max-h-[85dvh] min-h-0 w-full overflow-y-auto rounded-t-[16px] bg-[#e5dfd3] px-[22px] pt-4 pb-[22px] shadow-[0_-8px_28px_rgba(43,43,47,0.14)] motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-300 motion-safe:ease-nevo-slide">
          {/* Frame: drag handle, then the small violet uppercase label. The 44px
              dismiss is our audited addition (the panel never blocks, so it
              needs a visible close) - kept beside the label. */}
          <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-nevo-near-black/20" />
          <div className="mx-auto w-full max-w-[620px]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold tracking-[0.06em] text-nevo-violet-text uppercase">
                Let&apos;s think it through
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={closePanel}
                className="-mr-2 flex size-11 cursor-pointer items-center justify-center rounded-full text-nevo-navy transition-colors hover:bg-nevo-navy/8"
              >
                <ChevronDown className="size-5" strokeWidth={2.2} />
              </button>
            </div>
            {/* Guided questions - 40px+ rows, 44px where a tap does something.
                A bare question has no id to answer against, so it reads as a
                question to think about. */}
            <div className="mt-3 flex flex-col gap-2">
              {prompts.map((p, i) => {
                const id = p.id;
                if (!id) {
                  return (
                    <div key={`q-${i}`} className={PROMPT_ROW}>
                      {p.prompt}
                    </div>
                  );
                }
                const options = p.options ?? [];
                const expanded = active === id;
                const missHere = missed?.id === id ? missed : null;
                /*
                 * THE QUESTION IN OTHER WORDS after a miss, where the server
                 * sends them (`reaskPrompt`; Hub, 4 Nov: "Use it when
                 * present, with the frame's lead line"). Where it sends none,
                 * or the same words, the same question as before.
                 */
                const reask =
                  missHere?.reask && missHere.reask !== p.prompt
                    ? missHere.reask
                    : null;
                const asked = reask ?? p.prompt;
                /*
                 * THE EXPLANATION ONLY AFTER THE RETRY (Lydia, 4 Nov: "the
                 * box never contains the answer ... the explanation is held
                 * back until after the retry"; the Hub: never ahead of a retry
                 * anywhere it could hold the answer). The server withholds an
                 * explanation it can tell gives the answer away, but not every
                 * one that does. So a first miss re-asks without it, and it is
                 * drawn once the re-ask has been answered and missed too.
                 */
                const explained =
                  missHere && missHere.run > 1 ? missHere.feedback : null;
                const choice = picked.get(id);
                const text = drafts.get(id) ?? "";
                return (
                  <div key={id} className="flex flex-col">
                    {/* 17d S6: a miss re-asks. With its question in other
                        words, or the explanation once the retry is answered,
                        the frame's lead line, and that explanation, over the
                        question; with neither, no words (`MissPulse`). */}
                    {missHere && (explained || reask) && (
                      <div role="status" className="mb-2.5">
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden
                            className="size-[7px] shrink-0 rounded-full bg-nevo-violet"
                          />
                          <span className="text-[13px] leading-[1.4] text-nevo-near-black/72">
                            {REASK_LEAD}
                          </span>
                        </span>
                        {explained && (
                          <p className="mt-1.5 text-[13.5px] leading-[1.5] text-nevo-near-black">
                            {explained}
                          </p>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggle(id)}
                      className={cn(
                        PROMPT_ROW,
                        "min-h-11 w-full cursor-pointer text-left transition-colors hover:bg-nevo-cream-elevated",
                        expanded
                          ? PROMPT_ACTIVE
                          : answered.has(id)
                            ? PROMPT_ANSWERED
                            : active && PROMPT_IDLE,
                      )}
                    >
                      {asked}
                    </button>
                    {expanded && options.length > 0 && (
                      <>
                        <div
                          role="radiogroup"
                          aria-label={asked}
                          className="relative mt-2.5 flex flex-col gap-2"
                        >
                          <MissPulse run={missHere?.run ?? 0} />
                          {options.map((option) => {
                            const on = choice === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => {
                                  setNudged(null);
                                  setPicked((prev) =>
                                    new Map(prev).set(id, option),
                                  );
                                }}
                                className={cn(
                                  "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2.5 rounded-[10px] border-[1.5px] bg-nevo-cream px-3.5 py-[11px] text-left text-[13.5px] leading-[1.45] text-nevo-near-black transition-colors",
                                  on
                                    ? "border-nevo-navy font-semibold"
                                    : "border-nevo-near-black/18 font-medium hover:border-nevo-near-black/30",
                                )}
                              >
                                {option}
                                {on && (
                                  <span
                                    aria-hidden
                                    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-nevo-navy"
                                  >
                                    <Check
                                      className="size-[11px] text-nevo-cream"
                                      strokeWidth={2.8}
                                    />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => sendPicked(id, p)}
                          className={cn(SEND, "mt-3.5")}
                        >
                          Send
                        </button>
                        {nudged === id && <SendNudge>{PICK_FIRST}</SendNudge>}
                      </>
                    )}
                    {expanded && options.length === 0 && (
                      <>
                        <div className="relative mt-3">
                          <input
                            ref={field}
                            value={text}
                            onChange={(e) => {
                              const typed = e.target.value;
                              write(id, () => typed);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") sendWritten(id, p);
                            }}
                            // The Nevo keyboard below drives entry on touch; a
                            // hardware keyboard still types on desktop.
                            inputMode="none"
                            autoComplete="off"
                            aria-label={asked}
                            placeholder="Type your answer"
                            className={cn(
                              "min-h-12 w-full rounded-[10px] border-[1.5px] bg-nevo-cream px-3.5 py-3 text-[13.5px] leading-[1.4] text-nevo-near-black outline-none placeholder:text-nevo-near-black/72",
                              text
                                ? "border-nevo-violet/60"
                                : "border-nevo-near-black/18",
                            )}
                          />
                          <MissPulse run={missHere?.run ?? 0} />
                        </div>
                        <button
                          type="button"
                          onClick={() => sendWritten(id, p)}
                          className={cn(SEND, "mt-3")}
                        >
                          Send
                        </button>
                        {nudged === id && <SendNudge>{TYPE_FIRST}</SendNudge>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {/* 38's ending: Nevo's line in navy, and the way back where there
                is a question to go back to. */}
            {ending && (
              <>
                <p
                  role="status"
                  className="mt-2 rounded-[10px] bg-nevo-navy px-4 py-3.5 text-[13.5px] leading-[1.5] text-nevo-cream"
                >
                  {ending.line}
                </p>
                {tryAgain && (
                  <button
                    type="button"
                    onClick={() => {
                      closePanel();
                      tryAgain();
                    }}
                    className={cn(SEND, "mt-3.5")}
                  >
                    Try again
                  </button>
                )}
              </>
            )}
            {/* 38's Keep going, there and pressable from the moment the
                panel opens (SCRUM-275) - never greyed out, never held for an
                answer. Secondary beside Send or Try again, and alone. */}
            <KeepGoingButton onClick={keepGoing} className="mt-3.5" />
            {/* Inside the sheet, edge to edge at its foot, and never the
                device's own keyboard. It hides itself where a real keyboard
                exists, and stays in reach when the sheet scrolls. */}
            {writingIn && (
              <NevoKeyboard
                layout="qwerty"
                onKey={(c) => write(writingIn, (t) => t + c)}
                onBackspace={() => write(writingIn, (t) => t.slice(0, -1))}
                onReturn={() => {
                  if (writingInPrompt?.id)
                    sendWritten(writingInPrompt.id, writingInPrompt);
                }}
                className="sticky bottom-0 -mx-[22px] mt-3.5 -mb-[22px]"
              />
            )}
          </div>
        </div>,
        )}
    </>
  );
}

/**
 * `offer_hint`: the unrequested hint - a calm card, never an alarm.
 *
 * THE CHILD CAN CLOSE IT (design, 1 Oct, D29): "with a labelled control
 * rather than a faint unlabelled X. Support a child cannot dismiss becomes an
 * obstruction." So the control says what it does, in words, at 44px. The
 * player decides how long closed lasts - for that hint, on that segment.
 *
 * THE FRAME'S PANEL (Lesson Player frame, 13 Oct): soft violet, 10px corners,
 * no accent bar, the key-term definition's panel. The frame draws no Close
 * here; D29 keeps it. The 44px Close row is mostly its own space, so the
 * panel's foot keeps only 2px of the frame's 13 under it.
 *
 * SEEN WHEN IT COMES INTO VIEW, NOT WHEN IT IS DRAWN (B131, 13 Oct):
 * "hint_offered fires when the hint becomes visible, not when the engine
 * response arrives." The card sits under the segment, so under a long one it
 * is below the fold until the child scrolls down to it. `onSeen` says when it
 * first enters the screen. With no IntersectionObserver to ask, it counts as
 * seen as it is drawn, as a row in Downloads does.
 */
export function HintOverlay({
  hint,
  onClose,
  onSeen,
}: {
  hint: string;
  onClose: () => void;
  onSeen?: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const seen = useRef(onSeen);
  useEffect(() => {
    seen.current = onSeen;
  });
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      seen.current?.();
      return;
    }
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      watcher.disconnect();
      seen.current?.();
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [hint]);
  return (
    <div
      ref={card}
      className="mt-3 rounded-[10px] bg-nevo-violet/14 px-[15px] pt-[13px] pb-0.5"
    >
      <p className="text-sm leading-[1.5] text-nevo-near-black">{hint}</p>
      <div className="flex justify-end">
        <button
          type="button"
          aria-label="Close hint"
          onClick={onClose}
          className="-mr-2 flex h-11 cursor-pointer items-center rounded-[10px] px-3 text-[13px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/8"
        >
          Close
        </button>
      </div>
    </div>
  );
}

/**
 * Secondary-chrome dim: the attention accommodation simplifies the interface
 * to 30% (37c).
 *
 * It took a second flag until 1 Oct: `modulate_density` dimmed the same chrome
 * to 40%. Design removed that state (SCRUM-180) - it was not in the contract's
 * enum and could never fire, and screen comfort belongs in device settings
 * rather than in an instruction Nevo issues. This dim is an accommodation, not
 * an instruction, and is unchanged.
 */
export function secondaryDim(attention: boolean): string {
  return cn("transition-opacity duration-[400ms]", attention && "opacity-30");
}
