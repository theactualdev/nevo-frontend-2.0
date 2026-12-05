"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { meAccountApi } from "@/lib/api/me/account";
import { meBillingApi } from "@/lib/api/me/billing";
import { meTiersApi, naira, tierName, type MeTier, type MeTiers } from "@/lib/api/me/tiers";
import { cn } from "@/lib/utils";

/**
 * /me/tiers - frame 54, "How many lessons a month?" (plan item 7).
 *
 * Every number on it is the server's (`GET /me/tiers`, e074d67): the price,
 * never rounded, and the lessons a month. Which card is the learner's comes
 * from `GET /me/subscription`; the card itself says so, with the navy border,
 * the elevated fill and "You are on this one", and no badge. Nothing renews,
 * so there is no renewal control of any kind.
 *
 * THE WORDS ARE THE FRAME'S, verbatim, and several of them state a number
 * ("Twelve lessons a month", "More than twenty five"). ME-R5 asks whether
 * those may be filled from the server; until it is ruled, a sentence is drawn
 * only while the server's number is still the one it states. If Teslim moves
 * an allowance, the sentence goes rather than saying something untrue.
 *
 * NOT DRAWN, AND WHY:
 *  - A choose button while buying is switched off (`purchasable: false`),
 *    while a guardian's consent holds uploads back, or while a payment is
 *    still waiting on the bank - checkout refuses all three, and a button
 *    that cannot buy is an untrue state (Lydia, 4 Nov). ME-D9 draws none of
 *    them, and ME-C11 asks Lydia what stands in the buttons' place; until
 *    then nothing does, and the line under the heading ("You can change this
 *    whenever you like") goes with them, untrue then.
 *  - A button on the Free card unless the learner is on it. The frame labels
 *    it "You are on this one" on every board, which is untrue on a paid month;
 *    and there is nothing to buy - checkout takes only the paid tiers. Raised.
 *  - A tier whose key has no name here, or whose price or count is not a
 *    whole number (rule 5).
 *  - Anything at all while the tiers, the plan or the consent cannot be read:
 *    the way back, and nothing that would have to be guessed.
 */

/**
 * The frame's words for each tier, with the number each sentence states.
 * The name is `tierName`'s, so the two can never disagree.
 */
const TIER_WORDS: Record<string, { lessons: number; desc: string }> = {
  free: {
    lessons: 3,
    desc: "Three lessons a month, so you can see how Nevo teaches you. Your mastery is tracked from your first lesson, and Standard shows it to you.",
  },
  monthly_12: {
    lessons: 12,
    desc: "Twelve lessons a month, and your progress across every concept you have worked on. Ninety days of history, so you can see how a subject has moved.",
  },
  monthly_25: {
    lessons: 25,
    desc: "Twenty five lessons a month, and everything you have ever studied. Your whole history, with nothing dropping off.",
  },
};

/** "More than twenty five lessons a month" is true while the top tier allows 25. */
const MORE_ABOVE = 25;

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
  /** What the card's button does, or null for no button. */
  action: "held" | "choose" | null;
}

/**
 * One tier as its card draws it, or null when it cannot be drawn truthfully:
 * a key with no name, a paid tier with no whole-naira price, a count that is
 * not a whole number.
 */
export function tierCard(tier: MeTier, heldKey: string, canBuy: boolean): TierCard | null {
  const name = tierName(tier.key);
  if (!name || !isCount(tier.lessonsPerMonth)) return null;
  const free = tier.key === "free";
  let price: string | null;
  if (free) price = tier.priceNaira == null ? "No card needed." : null;
  else price = naira(tier.priceNaira);
  if (!price) return null;
  const words = TIER_WORDS[tier.key];
  const held = tier.key === heldKey;
  return {
    key: tier.key,
    name,
    price,
    per: free ? null : "a month",
    lessons: tier.lessonsPerMonth,
    desc: words && words.lessons === tier.lessonsPerMonth ? words.desc : null,
    held,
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
  | { kind: "ready"; tiers: MeTiers; heldKey: string; canBuy: boolean };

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

  const cards =
    state.kind === "ready"
      ? state.tiers.tiers.flatMap((tier) => tierCard(tier, state.heldKey, state.canBuy) ?? [])
      : [];
  const shown = state.kind !== "ready" ? state.kind : cards.length > 0 ? "ready" : "none";
  const top = Math.max(...cards.map((card) => card.lessons));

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
            <h1 className="text-[23px] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[27px]">
              How many lessons a month?
            </h1>
            {state.canBuy && (
              <p className="mt-2.5 max-w-[520px] text-[15px] leading-[1.6] text-nevo-near-black/72 md:text-base">
                You can change this whenever you like, and nothing renews on its own.
              </p>
            )}

            <div className="mt-[30px] flex w-full flex-col items-stretch gap-3.5 xl:flex-row xl:gap-[18px]">
              {cards.map((card) => (
                <TierCardView key={card.key} card={card} />
              ))}
            </div>

            {state.tiers.aboveTopTier === "contact" && (
              <div className="mt-3.5 flex w-full flex-col items-start gap-[18px] rounded-[12px] border-[1.5px] border-nevo-navy/18 bg-nevo-cream px-5 py-[22px] md:px-[22px] md:py-6 xl:mt-[18px] xl:flex-row xl:items-center xl:gap-7">
                <div className="flex min-w-0 flex-auto flex-col items-start">
                  <h2 className="text-[15px] font-semibold tracking-[0.01em] text-nevo-violet-text">
                    More
                  </h2>
                  {top === MORE_ABOVE && (
                    <p className="mt-2.5 text-base leading-[1.5] font-medium text-pretty text-nevo-near-black md:text-[17px]">
                      More than twenty five lessons a month, or a group, a centre or a school.
                    </p>
                  )}
                  <p className="mt-2 text-[14.5px] leading-[1.62] text-pretty text-nevo-near-black/74">
                    Tell us what you are working on and we will find a way.
                  </p>
                </div>
                <Link
                  href="/me/enquiry"
                  className="inline-flex h-12 w-full shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-medium text-nevo-cream transition-[transform,filter] hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none xl:w-auto"
                >
                  Get in touch
                </Link>
              </div>
            )}

            <p className="mt-6 text-sm leading-[1.6] text-nevo-near-black/66">
              Lessons are counted per month and do not roll over.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const BUTTON =
  "mt-[22px] inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-[10px] text-[15px] font-medium transition-[transform,filter] hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none";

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
      <h2 className="text-[15px] font-semibold tracking-[0.01em] text-nevo-violet-text">{card.name}</h2>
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
        {card.per && <span className="text-sm text-nevo-near-black/60">{card.per}</span>}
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
        <Link href={checkoutHref(card.key)} className={cn(BUTTON, "bg-nevo-navy text-nevo-cream")}>
          {`Choose ${card.name}`}
        </Link>
      )}
    </div>
  );
}
