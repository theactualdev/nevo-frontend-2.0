"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { meAccountApi, resendGuardianInvite, type MeConsent } from "@/lib/api/me/account";
import { meBillingApi } from "@/lib/api/me/billing";
import {
  historyShownBy,
  meTiersApi,
  naira,
  rollingDays,
  tierNameOf,
  topAllowance,
  type MeTier,
  type MeTiers,
} from "@/lib/api/me/tiers";
import { countWords, countWordsOpening } from "@/lib/countWords";
import { cn } from "@/lib/utils";
import { LimitPanel } from "./LimitPanel";

/**
 * /me/tiers - frame 54, "How many lessons a month?" (plan item 7).
 *
 * Every number on it is the server's (`GET /me/tiers`): the price, never
 * rounded, the lessons a month and the days of history. So is every name
 * (ME-K7). Which card is the learner's comes from `GET /me/subscription`; the
 * card itself says so, with the navy border, the elevated fill and "You are
 * on this one", and no badge. Nothing renews, so there is no renewal control
 * of any kind.
 *
 * THE WORDS ARE THE FRAME'S, verbatim, and several of them state a number
 * ("Twelve lessons a month", "Ninety days of history", "More than twenty
 * five"). Each is the server's number, spelled the frame's way (`countWords`;
 * Lydia, M16, 8 Dec: "every number filled from what the server sends"). A
 * count with no spelling has no sentence (rule 5).
 *
 * WHICH SENTENCE A CARD CARRIES is the history the server says the tier shows
 * (ME-K29), not its key: frame 54 wrote one for a tier that shows none, one
 * for a rolling window and one for all of it, so each stays true when the
 * pricing moves. The free card's "and Standard shows it to you" names the
 * first tier that shows it (`historyShownBy`).
 *
 * ONE NAVY BUTTON (Lydia, 6 Dec §14; M12 and ME-K15): the recommended tier's
 * choice. The other choice and Get in touch take the system's secondary
 * treatment (`Button`'s: navy outline on cream). Where the server recommends
 * none, or the learner is already on it, nothing is navy.
 *
 * WHERE CHECKOUT WOULD REFUSE, NO CHOOSE BUTTON - a button that cannot buy is
 * an untrue state (Lydia, 4 Nov) - and the line under the heading ("You can
 * change this whenever you like") goes with them, untrue then. In its place
 * (Lydia, M13, 8 Dec):
 *  - buying switched off (`purchasable: false`, the server's own switch,
 *    `ME_BILLING_ENABLED`): "Plans are not available to buy right now.";
 *  - a guardian's consent holding uploads back: frame 57's consent panel,
 *    with its resend, standing in for the buttons;
 *  - a payment still waiting on the bank: nothing yet, never a second
 *    invitation to pay.
 *
 * NOT DRAWN, AND WHY:
 *  - A button on the Free card unless the learner is on it. The frame labels
 *    it "You are on this one" on every board, which is untrue on a paid month;
 *    and there is nothing to buy - checkout takes only the paid tiers. Raised.
 *  - A tier the server sends no name for, or whose price or count is not a
 *    whole number (rule 5).
 *  - A description whose history it has no words for, or whose days have no
 *    spelling (rule 5).
 *  - Anything at all while the tiers, the plan or the consent cannot be read:
 *    the way back, and nothing that would have to be guessed.
 */

/**
 * The frame's words for a tier, by the history the server says it shows,
 * given the server's count already spelled; null where a blank has nothing
 * to fill it. `shownBy` names the tier that shows a learner their history.
 */
function tierWords(tier: MeTier, lessons: string, shownBy: string | null): string | null {
  switch (tier.history) {
    case "none":
      return shownBy
        ? `${lessons} lessons a month, so you can see how Nevo teaches you. Your mastery is tracked from your first lesson, and ${shownBy} shows it to you.`
        : null;
    case "rolling": {
      const days = rollingDays(tier);
      // Plural, as every sentence of the frame's is: "One days of history" is not drawn.
      const spelled = days !== null && days > 1 ? countWordsOpening(days) : null;
      return spelled
        ? `${lessons} lessons a month, and your progress across every concept you have worked on. ${spelled} days of history, so you can see how a subject has moved.`
        : null;
    }
    case "all":
      return `${lessons} lessons a month, and everything you have ever studied. Your whole history, with nothing dropping off.`;
    default:
      return null;
  }
}

/** Lydia's words for this page (8 Dec). */
export const TIERS_LINES = {
  /** M13: buying switched off on the server. */
  switchedOff: "Plans are not available to buy right now.",
  /** M16: frame 54's More card, over the server's top allowance. */
  more: (top: string) => `More than ${top} lessons a month, or a group, a centre or a school.`,
} as const;

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

export interface TierCard {
  key: string;
  name: string;
  /** "₦2,499" with "a month", or the free tier's "No card needed." with none. */
  price: string;
  per: string | null;
  lessons: number;
  desc: string | null;
  held: boolean;
  /** The tier the pricing is built to sell: its choice is the screen's one navy button. */
  recommended: boolean;
  /** What the card's button does, or null for no button. */
  action: "held" | "choose" | null;
}

/**
 * One tier as its card draws it, or null when it cannot be drawn truthfully:
 * a tier the server sends no name for, a paid tier with no whole-naira price,
 * a count that is not a whole number. `shownBy` is `historyShownBy`'s.
 */
export function tierCard(
  tier: MeTier,
  heldKey: string,
  canBuy: boolean,
  shownBy: string | null = null,
): TierCard | null {
  const name = tierNameOf(tier);
  if (!name || !isCount(tier.lessonsPerMonth)) return null;
  const free = tier.key === "free";
  let price: string | null;
  if (free) price = tier.priceNaira == null ? "No card needed." : null;
  else price = naira(tier.priceNaira);
  if (!price) return null;
  // Every one of the frame's sentences is plural: "One lessons a month" is not drawn.
  const spelled = tier.lessonsPerMonth > 1 ? countWordsOpening(tier.lessonsPerMonth) : null;
  const held = tier.key === heldKey;
  return {
    key: tier.key,
    name,
    price,
    per: free ? null : "a month",
    lessons: tier.lessonsPerMonth,
    desc: spelled ? tierWords(tier, spelled, shownBy) : null,
    held,
    recommended: tier.recommended === true,
    action: held ? "held" : !free && canBuy ? "choose" : null,
  };
}

/** Where a tier is bought: the admin lane's checkout, taking the server's key. */
export function checkoutHref(key: string): string {
  return `/me/checkout?tier=${encodeURIComponent(key)}`;
}

type TiersState =
  | { kind: "reading" }
  | { kind: "unread" }
  | {
      kind: "ready";
      tiers: MeTiers;
      heldKey: string;
      canBuy: boolean;
      /** Where the guardian's page went, while their consent holds uploads back. */
      awaitingGuardian: string | null;
    };

/** The guardian's address while their consent holds uploads back and can be sent again. */
export function awaitingGuardianOf(consent: MeConsent): string | null {
  if (!consent.blocked.includes("upload") || !consent.actions.includes("resend_invite")) return null;
  return consent.guardianContact?.trim() || null;
}

export function MeTiers() {
  const [state, setState] = useState<TiersState>({ kind: "reading" });

  useEffect(() => {
    let live = true;
    Promise.all([meTiersApi.tiers(), meBillingApi.subscription(), meAccountApi.consent()]).then(
      ([tiers, subscription, consent]) => {
        if (!live) return;
        setState({
          kind: "ready",
          tiers,
          heldKey: subscription.tier,
          // Checkout's own refusals, read from the server's own fields: buying
          // switched off, consent outstanding, and a payment still waiting on
          // the bank, which is never to be invited twice (`pendingPayment`).
          canBuy:
            tiers.purchasable === true &&
            !consent.blocked.includes("upload") &&
            !subscription.pendingPayment,
          awaitingGuardian: awaitingGuardianOf(consent),
        });
      },
      () => {
        if (live) setState({ kind: "unread" });
      },
    );
    return () => {
      live = false;
    };
  }, []);

  /**
   * Frame 57's consent panel, as upload has it: what became of the send has
   * no line yet (ME-C10), so nothing is said either way, and a second press
   * while one is on its way sends nothing more.
   */
  const resending = useRef(false);
  const resend = useCallback(() => {
    if (resending.current) return;
    resending.current = true;
    resendGuardianInvite()
      .catch(() => {})
      .finally(() => {
        resending.current = false;
      });
  }, []);

  const shownBy = state.kind === "ready" ? historyShownBy(state.tiers) : null;
  const cards =
    state.kind === "ready"
      ? state.tiers.tiers.flatMap((tier) => tierCard(tier, state.heldKey, state.canBuy, shownBy) ?? [])
      : [];
  const shown = state.kind !== "ready" ? state.kind : cards.length > 0 ? "ready" : "none";
  const top = state.kind === "ready" ? countWords(topAllowance(state.tiers)) : null;
  const switchedOff = state.kind === "ready" && state.tiers.purchasable !== true;

  return (
    <div data-me-tiers={shown} className="flex min-h-full flex-col">
      <div className="flex justify-center px-2 pt-1.5 md:px-[30px] md:pt-[30px] xl:px-[38px] xl:pt-[38px]">
        <div className="flex w-full max-w-[480px] xl:max-w-[900px]">
          <Link
            href="/me/plan"
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[10px] pr-3 text-[14.5px] font-medium text-nevo-violet-text transition-[filter] hover:brightness-[0.985] motion-reduce:transition-none"
          >
            <ChevronLeft className="size-5" strokeWidth={2} aria-hidden />
            Your plan
          </Link>
        </div>
      </div>

      {shown === "ready" && state.kind === "ready" && (
        <div className="flex justify-center px-5 pt-1 pb-10 md:p-10 xl:p-12">
          <div className="flex w-full max-w-[480px] flex-col items-start xl:max-w-[900px]">
            <h1 className="text-[23px] leading-[normal] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[27px]">
              How many lessons a month?
            </h1>
            {(state.canBuy || switchedOff) && (
              <p className="mt-2.5 max-w-[520px] text-[15px] leading-[1.6] text-nevo-near-black/72 md:text-base">
                {switchedOff
                  ? TIERS_LINES.switchedOff
                  : "You can change this whenever you like, and nothing renews on its own."}
              </p>
            )}
            {!switchedOff && state.awaitingGuardian && (
              <LimitPanel
                kind="consent"
                guardianContact={state.awaitingGuardian}
                onResend={resend}
                className="mt-[18px]"
              />
            )}

            <div className="mt-[30px] flex w-full flex-col items-stretch gap-3.5 xl:flex-row xl:gap-[18px]">
              {cards.map((card) => (
                <TierCardView key={card.key} card={card} />
              ))}
            </div>

            {state.tiers.aboveTopTier === "contact" && (
              <div className="mt-3.5 flex w-full flex-col items-start gap-[18px] rounded-[12px] border-[1.5px] border-nevo-navy/18 bg-nevo-cream px-5 py-[22px] md:px-[22px] md:py-6 xl:mt-[18px] xl:flex-row xl:items-center xl:gap-7">
                <div className="flex min-w-0 flex-auto flex-col items-start">
                  <h2 className="text-[15px] leading-[normal] font-semibold tracking-[0.01em] text-nevo-violet-text">
                    More
                  </h2>
                  {top && (
                    <p className="mt-2.5 text-base leading-[1.5] font-medium text-pretty text-nevo-near-black md:text-[17px]">
                      {TIERS_LINES.more(top)}
                    </p>
                  )}
                  <p className="mt-2 text-[14.5px] leading-[1.62] text-pretty text-nevo-near-black/74">
                    Tell us what you are working on and we will find a way.
                  </p>
                </div>
                <Link
                  href="/me/enquiry"
                  className={cn(
                    "inline-flex h-12 w-full shrink-0 cursor-pointer items-center justify-center rounded-[10px] px-6 text-[15px] font-medium transition-[transform,scale,filter] hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none xl:w-auto",
                    SECONDARY,
                  )}
                >
                  Get in touch
                </Link>
              </div>
            )}

            <p className="mt-6 text-sm leading-[1.6] text-nevo-near-black/68">
              Lessons are counted per month and do not roll over.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const BUTTON =
  "mt-[22px] inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-[10px] text-[15px] font-medium transition-[transform,scale,filter] hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none";

/** The screen's one navy button: the recommended tier's choice (Lydia, 6 Dec §14). */
const PRIMARY = "bg-nevo-navy text-nevo-cream";

/** The system's secondary treatment, `Button`'s: navy outline on cream. */
const SECONDARY = "border-[1.5px] border-nevo-navy bg-nevo-cream text-nevo-navy";

function TierCardView({ card }: { card: TierCard }) {
  const free = card.per === null;
  return (
    <div
      data-tier={card.key}
      data-held={card.held || undefined}
      className={cn(
        "flex min-w-0 flex-col items-start rounded-[12px] border-[1.5px] px-[22px] py-6 xl:flex-1 xl:basis-0",
        card.held ? "border-nevo-navy bg-nevo-cream-elevated" : "border-nevo-navy/18 bg-nevo-cream",
      )}
    >
      <h2 className="text-[15px] leading-[normal] font-semibold tracking-[0.01em] text-nevo-violet-text">{card.name}</h2>
      <div className={cn("mt-4 flex min-h-[38px] gap-[7px]", free ? "items-center" : "items-baseline")}>
        <span
          className={cn(
            "text-nevo-near-black",
            free
              ? "text-[19px] font-medium tracking-[-0.004em]"
              : "text-[30px] font-bold tracking-[-0.02em]",
          )}
        >
          {card.price}
        </span>
        {card.per && <span className="text-sm text-nevo-near-black/68">{card.per}</span>}
      </div>
      <div className="mt-[18px] h-px w-full bg-nevo-near-black/12" />
      <div className="mt-[18px] flex items-baseline gap-[7px]">
        <span className="text-[19px] font-semibold text-nevo-navy">{card.lessons}</span>
        <span className="text-[14.5px] text-nevo-near-black/70">lessons a month</span>
      </div>
      {card.desc && (
        <p className="mt-4 flex-auto text-[14.5px] leading-[1.62] text-pretty text-nevo-near-black/74">
          {card.desc}
        </p>
      )}
      {card.action === "held" && (
        // The frame keeps it a button that says what it is, never greyed out.
        <button
          type="button"
          className={cn(BUTTON, "border-[1.5px] border-nevo-navy/35 bg-transparent text-nevo-violet-text")}
        >
          You are on this one
        </button>
      )}
      {card.action === "choose" && (
        <Link href={checkoutHref(card.key)} className={cn(BUTTON, card.recommended ? PRIMARY : SECONDARY)}>
          {`Choose ${card.name}`}
        </Link>
      )}
    </div>
  );
}
