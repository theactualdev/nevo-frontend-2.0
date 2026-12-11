"use client";

import { useEffect, useState } from "react";
import {
  meProgressApi,
  ME_LEVEL_NAMES,
  ME_LEVELS,
  type MeLevel,
  type MeMastery,
} from "@/lib/api/me/progress";
import { meTiersApi, rollingDays, tierOf } from "@/lib/api/me/tiers";
import { LimitPanel, limitLine } from "@/components/me/library/LimitPanel";
import {
  EmptyArt,
  TAB_FILL,
  TAB_PAGE,
  TAB_TITLE,
  TabEmpty,
} from "@/components/student/Shell/TabPage";
import { cn } from "@/lib/utils";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { said } from "@/components/me/library/uploadWords";

/**
 * /ME'S PROGRESS TAB, IN LYDIA'S FALLBACK (M23, 8 Dec; ME-D2 has no frame).
 *
 * Three states are drawn, and they are the three this page shows:
 *
 *  - LOCKED, on the free tier (`GET /me/progress` answers 200 `{locked: true,
 *    unlocksWith}`): frame 57's progress panel, centred in the page as the
 *    limit frame lays it out, with no heading. The price and the days of
 *    history it names are the unlocking tier's, read from `GET /me/tiers`
 *    (`historyDays`, ME-K29) - never a figure of ours. A tier that shows all
 *    of the history has no "last 90 days" to say, so nothing is drawn.
 *  - CONCEPT ROWS (unlocked, with concepts in `GET /me/mastery`): each
 *    concept by the server's name, with frame 58's chips - outline for a
 *    level being worked on, filled for one reached. /me NAMES the levels to
 *    the learner (Lydia, M23): Knowing, Application, Analysis, which the
 *    school never does with a child. A level the server sends no entry for,
 *    or marks `not`, has no chip: nothing observed is not drawn as anything.
 *    A reading-only concept (`levels: {}`) is its name alone. A screen
 *    reader hears the chip's state only once Lydia words both states (M43,
 *    `ME_HELD_WORDS.levelReached` and `levelWorking`): the name, then her
 *    word, heard and never drawn. Until then, the name alone, as today.
 *  - NOTHING YET (unlocked, with no concept and no level reached in the
 *    window): 29 Empty States' /me "Progress (Empty)".
 *
 * NEVER a number, a bar or a percentage (shared §9): two kinds of chip carry
 * the whole thing, as 58's do.
 *
 * HELD, AND SO NOT SHOWN: the paid timeline (`events`), which Lydia's
 * fallback does not draw. Levels reached in the window with no concept to
 * hang them on show nothing - never the empty-state line over data that
 * exists. A read that fails, or a locked answer whose price cannot be found,
 * shows nothing too: rule 5.
 *
 * The top bar is MeShell's (60px, the /me lane's, 8 Dec): this page draws
 * none of its own.
 */

export interface LevelChip {
  level: MeLevel;
  name: string;
  reached: boolean;
}

export interface ConceptRow {
  id: string;
  name: string;
  chips: LevelChip[];
}

export type MeProgressState =
  | { kind: "reading" }
  | { kind: "locked"; priceNaira: number; historyDays: number }
  | { kind: "rows"; rows: ConceptRow[] }
  | { kind: "nothing-yet" }
  | { kind: "unshown"; why: "held" | "unread" | "unpriced" };

/**
 * The rows the mastery read draws, in the server's order. A concept with no
 * name is left out - never a blank row - and a level state this page does not
 * know draws no chip.
 */
export function conceptRows(mastery: MeMastery): ConceptRow[] {
  return mastery.concepts.flatMap((concept) => {
    const name = concept.conceptName?.trim();
    if (!name) return [];
    const levels = concept.levels ?? {};
    const chips = ME_LEVELS.flatMap((level): LevelChip[] => {
      const at = levels[level];
      if (at !== "reached" && at !== "working") return [];
      return [{ level, name: ME_LEVEL_NAMES[level], reached: at === "reached" }];
    });
    return [{ id: concept.conceptId, name, chips }];
  });
}

async function read(): Promise<MeProgressState> {
  const progress = await meProgressApi.progress();
  if (progress.locked) {
    const tiers = await meTiersApi.tiers().catch(() => null);
    const tier = tierOf(tiers, progress.unlocksWith);
    const price = tier?.priceNaira ?? null;
    const days = rollingDays(tier);
    // Locked only where 57's sentence can be said whole.
    return price !== null && days !== null && limitLine({ kind: "progress", priceNaira: price, historyDays: days })
      ? { kind: "locked", priceNaira: price, historyDays: days }
      : { kind: "unshown", why: "unpriced" };
  }
  const rows = conceptRows(await meProgressApi.mastery());
  if (rows.length > 0) return { kind: "rows", rows };
  return (progress.events ?? []).length === 0
    ? { kind: "nothing-yet" }
    : { kind: "unshown", why: "held" };
}

export function MeProgress() {
  const [state, setState] = useState<MeProgressState>({ kind: "reading" });

  useEffect(() => {
    let cancelled = false;
    read()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "unshown", why: "unread" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const marker = state.kind === "unshown" ? `unshown:${state.why}` : state.kind;

  if (state.kind === "locked") {
    return (
      <div
        data-me-progress={marker}
        className={cn(
          TAB_FILL,
          "items-center justify-center px-5 pb-12 md:px-11 md:pb-11 xl:px-[52px] xl:pb-[52px]",
        )}
      >
        <LimitPanel kind="progress" priceNaira={state.priceNaira} historyDays={state.historyDays} />
      </div>
    );
  }

  if (state.kind === "rows") {
    // M43: heard only once both states are worded, so no chip says its state
    // while the other kind says nothing.
    const { levelReached, levelWorking } = ME_HELD_WORDS;
    const heard =
      said(levelReached) && said(levelWorking)
        ? { reached: levelReached, working: levelWorking }
        : null;
    return (
      <div data-me-progress={marker} className={TAB_PAGE}>
        <h1 className={`${TAB_TITLE} leading-[normal]`}>Progress</h1>
        <ul className="mt-6 flex flex-col md:mt-8">
          {state.rows.map((row) => (
            <li
              key={row.id}
              data-concept={row.id}
              className="flex flex-col gap-3 border-b border-nevo-near-black/12 py-[18px] md:flex-row md:items-center md:justify-between md:gap-6"
            >
              <span className="text-base leading-[1.45] font-medium text-pretty text-nevo-near-black md:text-[17px]">
                {row.name}
              </span>
              {row.chips.length > 0 && (
                <span className="flex flex-wrap gap-2 md:shrink-0 md:justify-end">
                  {row.chips.map((chip) => (
                    <span
                      key={chip.level}
                      data-level={chip.level}
                      data-chip={chip.reached ? "reached" : "working"}
                      className={cn(CHIP, chip.reached ? CHIP_REACHED : CHIP_WORKING)}
                    >
                      {chip.name}
                      {heard && (
                        <span className="sr-only">
                          {`, ${chip.reached ? heard.reached : heard.working}`}
                        </span>
                      )}
                    </span>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (state.kind === "nothing-yet") {
    return (
      <div data-me-progress={marker} className={cn(TAB_PAGE, TAB_FILL)}>
        <h1 className={`${TAB_TITLE} leading-[normal]`}>Progress</h1>
        {/* 29 Empty States, /me "Progress (Empty)": its own figure, and one line.
            The figure is 29's cut (`illustration-empty-progress-cut.png`),
            cropped to the figure, so it stands at 29's 200 / 240 / 250. */}
        <TabEmpty
          art={
            <EmptyArt
              src="/illustrations/empty-progress-cut.png"
              className="h-[200px] md:h-[240px] xl:h-[250px]"
            />
          }
          line="Your progress will show here as you complete lessons"
        />
      </div>
    );
  }

  return <div data-me-progress={marker} className={TAB_FILL} />;
}

/**
 * Frame 58's chips, as drawn: 34px, pill, 15px medium. Filled navy with cream
 * for a level reached; a Soft Violet outline round near-black for one being
 * worked on - Soft Violet as a border only, never as text.
 */
const CHIP = "inline-flex h-[34px] items-center rounded-full px-4 text-[15px] font-medium";
const CHIP_REACHED = "bg-nevo-navy text-nevo-cream";
const CHIP_WORKING = "border-[1.5px] border-nevo-violet text-nevo-near-black";
