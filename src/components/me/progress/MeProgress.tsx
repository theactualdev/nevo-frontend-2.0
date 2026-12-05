"use client";

import { useEffect, useState } from "react";
import { meProgressApi } from "@/lib/api/me/progress";
import { meTiersApi, naira, priceOf } from "@/lib/api/me/tiers";
import { LimitPanel } from "@/components/me/library/LimitPanel";
import {
  EmptyArt,
  TAB_FILL,
  TAB_PAGE,
  TAB_TITLE,
  TabEmpty,
} from "@/components/student/Shell/TabPage";
import { cn } from "@/lib/utils";

/**
 * /ME'S PROGRESS TAB, REDUCED (plan item 6; ME-D2 has no frame).
 *
 * Two states are drawn, and they are the two this page shows:
 *
 *  - LOCKED, on the free tier (`GET /me/progress` answers 200 `{locked: true,
 *    unlocksWith}`): frame 57's progress panel, centred in the page as the
 *    limit frame lays it out, with no heading. The price it names is the
 *    unlocking tier's, read from `GET /me/tiers` - never a figure of ours.
 *  - NOTHING YET (unlocked, with no concept in `GET /me/mastery` and no level
 *    reached in the window): 29 Empty States' /me "Progress (Empty)".
 *
 * HELD, AND SO NOT SHOWN: the mastery list (free on every tier, but with no
 * frame and no words for the levels: ME-D2, ME-R4) and the paid timeline.
 * A learner with either sees the page with nothing in it - never the
 * empty-state line over data that exists, and never a number (shared §9).
 * A read that fails, or a locked answer whose price cannot be found, shows
 * nothing too: rule 5.
 */

export type MeProgressState =
  | { kind: "reading" }
  | { kind: "locked"; priceNaira: number }
  | { kind: "nothing-yet" }
  | { kind: "unshown"; why: "held" | "unread" | "unpriced" };

async function read(): Promise<MeProgressState> {
  const progress = await meProgressApi.progress();
  if (progress.locked) {
    const tiers = await meTiersApi.tiers().catch(() => null);
    const price = priceOf(tiers, progress.unlocksWith);
    return price !== null && naira(price)
      ? { kind: "locked", priceNaira: price }
      : { kind: "unshown", why: "unpriced" };
  }
  const mastery = await meProgressApi.mastery();
  const nothing = mastery.concepts.length === 0 && (progress.events ?? []).length === 0;
  return nothing ? { kind: "nothing-yet" } : { kind: "unshown", why: "held" };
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
        <LimitPanel kind="progress" priceNaira={state.priceNaira} />
      </div>
    );
  }

  if (state.kind === "nothing-yet") {
    return (
      <div data-me-progress={marker} className={cn(TAB_PAGE, TAB_FILL)}>
        <h1 className={TAB_TITLE}>Progress</h1>
        {/* 29 Empty States, /me "Progress (Empty)": its own figure, and one line. */}
        <TabEmpty
          art={
            <EmptyArt
              src="/illustrations/empty-progress.png"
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
