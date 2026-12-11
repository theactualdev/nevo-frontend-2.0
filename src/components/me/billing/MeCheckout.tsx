"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/shared";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { useStillHere } from "@/hooks/useStillHere";
import { ApiError } from "@/lib/api/client";
import { checkoutRefusal, meBillingApi } from "@/lib/api/me/billing";
import { meTiersApi, naira, tierNameOf } from "@/lib/api/me/tiers";
import { cn } from "@/lib/utils";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { said } from "@/components/me/library/uploadWords";
import {
  ME_BILLING_HEADING,
  ME_BILLING_LINE,
  ME_BILLING_SECONDARY,
  MeBillingFrame,
} from "./MeBillingFrame";

const ME_PLAN = "/me/plan";
const ME_TIERS = "/me/tiers";
const ME_LESSONS = "/me/lessons";
const ME_WAITING = "/me/waiting";

/** Frame 55's words, verbatim (approved). The tier's name, its allowance and its price are data. */
export const ME_CHECKOUT_COPY = {
  back: "Your plan",
  buyA: (tier: string) => `Buy a month of ${tier}`,
  whatYouGet: "What you get",
  whatItCosts: "What it costs",
  lessonsAMonth: (n: number) => `${n} lessons a month`,
  pay: (price: string) => `Pay ${price}`,
  foot: "Your month starts as soon as the payment goes through, and nothing renews on its own.",
  working: "Taking you to the payment page.",
  pendingHeading: "You already have a payment being confirmed",
  pending:
    "A payment you made is still being confirmed, so you do not need to pay again. Your lessons unlock as soon as it comes through.",
  backToLessons: "Back to lessons",
  unfinishedHeading: "You have a payment you didn't finish",
  unfinished:
    "You can finish that one instead of starting over. If you start a new payment, the old one stays open, and paying on both would charge you twice.",
  finishThat: "Finish that payment",
  startNew: "Start a new payment",
  /** Paystack unreachable: Lydia's words (8 Dec, her section 17 / M13). */
  unreachable: "We cannot open the payment page right now. Try again in a few minutes.",
} as const;

/**
 * Checkout could not start because the payment provider is not there: 503
 * `payment_provider_unavailable` (not set up) or 502 (Paystack's own call
 * failed). Nothing was paid and nothing was started.
 */
function providerDown(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 502) return true;
  return error.status === 503 && checkoutRefusal(error)?.code === "payment_provider_unavailable";
}

/**
 * Leaving for Paystack's page: a full page load, never a frame or a popup.
 * An object so a test can stand in for it - jsdom's `location.assign` can be
 * neither stubbed nor spied on. Only an https page is ever followed.
 */
export const mePaymentPage = {
  open(url: string) {
    window.location.assign(url);
  },
};
const followable = (url: string | undefined): url is string =>
  typeof url === "string" && url.startsWith("https://");

/** What is on offer, every part of it from the server. */
type Offer = { tier: string; name: string; lessons: number; price: string };

type Phase =
  | { kind: "reading" }
  | { kind: "choose" }
  | { kind: "working" }
  | { kind: "pending" }
  | { kind: "unfinished"; paymentUrl: string }
  /** `payAgain` null: the offer could not be read; otherwise the payment could not start. */
  | { kind: "failed"; error: unknown; payAgain: boolean | null };

/**
 * 55 CHECKOUT (`Nevo Checkout Frame`), inside the shell: the states that
 * happen before Paystack's page. The ones after it - paid, failed,
 * confirming, both abandoned variants - are the return page's
 * (`/me/billing/complete`). PAYSTACK IS ON A LIVE KEY: nothing here, in its
 * tests or in the harness ever completes a payment.
 *
 * The tier comes from the query (`?tier=monthly_12`, the link Tiers and Your
 * plan draw); its name (ME-K7), allowance and price from `GET /me/tiers`. A
 * tier that is not for sale, one the read names nothing for, or buying
 * switched off, goes back to the tiers.
 *
 *  - PENDING stands in front of the choosing step when `GET /me/subscription`
 *    has a payment being confirmed, and replaces it on a 409
 *    `payment_pending`. One action, and no way past it: paying again while
 *    the first is in flight is the double charge it exists to prevent.
 *  - CHOOSE: what you get, what it costs, Pay. The frame's "Pay with" card /
 *    bank transfer / USSD list is not drawn, for good (Lydia, 6 Dec):
 *    `POST /me/checkout` takes no method and none is coming, and every method
 *    is offered on Paystack's own page, so a choice here would choose
 *    nothing. The foot ("Your month starts as soon as the payment goes
 *    through…") is drawn only when `GET /me/subscription` says no paid month
 *    is running: since ME-K17 (0fdbda0) every month bought while one runs
 *    waits its turn, so there it is untrue: there the foot is Lydia's line
 *    for a month that waits (M48 (b), `ME_HELD_WORDS.checkoutQueued`), and
 *    nothing until she gives it. A plan that could not be read claims
 *    neither.
 *  - WORKING while the payment starts, then a full page load to Paystack.
 *  - UNFINISHED on a 409 `payment_abandoned`: Finish that payment reopens
 *    the old page; Start a new payment sends `payAgain`, because the learner
 *    has been told what that costs.
 *  - 409 `upload_consent_required` goes to the guardian wait (ME-D9).
 *  - PAYSTACK NOT THERE (`providerDown`): back where Pay was pressed - the
 *    choosing step, or the unfinished one - with Lydia's line above the
 *    button, which stays: a few minutes on, pressing it again is the way.
 *    Never the failed line: nothing was paid (ME-C11, M13). Anything else
 *    is the house error screen.
 */
export function MeCheckout({ tier }: { tier: string | null }) {
  const router = useRouter();
  const here = useStillHere();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });
  const [retrying, setRetrying] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  /**
   * When a month bought now starts, by the plan: at once when no paid month
   * is running, after it (`periodEnd`, as Your plan reads it) when one is.
   * Null when the plan could not be read, which claims neither.
   */
  const [starts, setStarts] = useState<"now" | "queued" | null>(null);
  const sending = useRef(false);
  /** Where Pay was pressed, to go back to if the provider is not there. */
  const pressedFrom = useRef<Phase>({ kind: "choose" });

  const load = useCallback(() => {
    void Promise.allSettled([meTiersApi.tiers(), meBillingApi.subscription()]).then(
      ([offered, plan]) => {
        if (!here.current) return;
        setRetrying(false);
        if (offered.status === "rejected") {
          const error: unknown = offered.reason;
          // An ended session: the client's door is already on its way.
          if (error instanceof ApiError && error.status === 401) return;
          setPhase({ kind: "failed", error, payAgain: null });
          return;
        }
        const entry = offered.value.tiers.find((t) => t.key === tier);
        const name = tierNameOf(entry);
        const price = naira(entry?.priceNaira);
        const lessons = entry?.lessonsPerMonth;
        if (
          !offered.value.purchasable ||
          !entry ||
          !name ||
          !price ||
          typeof lessons !== "number" ||
          !Number.isInteger(lessons) ||
          lessons <= 0
        ) {
          router.replace(ME_TIERS);
          return;
        }
        setOffer({ tier: entry.key, name, lessons, price });
        setStarts(
          plan.status !== "fulfilled" ? null : plan.value.periodEnd ? "queued" : "now",
        );
        // If the plan could not be read, the server still refuses a second
        // payment while one is confirming (409 payment_pending).
        setPhase(
          plan.status === "fulfilled" && plan.value.pendingPayment
            ? { kind: "pending" }
            : { kind: "choose" },
        );
      },
    );
  }, [here, router, tier]);

  useEffect(() => {
    load();
    // Back from Paystack's page by the browser's Back button: the page comes
    // out of the back-forward cache still saying it is taking them there.
    const shown = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      sending.current = false;
      setPhase({ kind: "reading" });
      load();
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, [load]);

  const pay = useCallback(
    (payAgain: boolean) => {
      if (!offer || sending.current) return;
      sending.current = true;
      setUnreachable(false);
      setPhase((from) => {
        if (from.kind === "choose" || from.kind === "unfinished") pressedFrom.current = from;
        return { kind: "working" };
      });
      meBillingApi.checkout(offer.tier, payAgain).then(
        (started) => {
          if (!here.current) return;
          if (followable(started.authorizationUrl)) {
            mePaymentPage.open(started.authorizationUrl);
            return;
          }
          sending.current = false;
          setPhase({ kind: "failed", error: new Error("no payment page"), payAgain });
        },
        (error: unknown) => {
          sending.current = false;
          if (!here.current) return;
          if (error instanceof ApiError && error.status === 401) return;
          const refusal = checkoutRefusal(error);
          if (refusal?.code === "payment_pending") {
            setPhase({ kind: "pending" });
            return;
          }
          if (refusal?.code === "payment_abandoned" && followable(refusal.paymentUrl)) {
            setPhase({ kind: "unfinished", paymentUrl: refusal.paymentUrl });
            return;
          }
          if (refusal?.code === "upload_consent_required") {
            router.replace(ME_WAITING);
            return;
          }
          if (providerDown(error)) {
            setPhase(pressedFrom.current);
            setUnreachable(true);
            return;
          }
          // Not for sale, or buying switched off since the page opened.
          if (
            refusal?.code === "tier_not_for_sale" ||
            (error instanceof ApiError && error.status === 404)
          ) {
            router.replace(ME_TIERS);
            return;
          }
          setPhase({ kind: "failed", error, payAgain });
        },
      );
    },
    [offer, here, router],
  );

  if (phase.kind === "failed") {
    const again = phase.payAgain;
    return (
      <ErrorScreen
        error={phase.error}
        mark={false}
        retrying={retrying}
        retry={() => {
          if (again === null) {
            setRetrying(true);
            load();
          } else {
            pay(again);
          }
        }}
        onBack={again === null ? undefined : () => setPhase({ kind: "choose" })}
      />
    );
  }
  if (phase.kind === "reading" || !offer) return null;

  const queued = ME_HELD_WORDS.checkoutQueued;
  const footLine =
    starts === "now" ? ME_CHECKOUT_COPY.foot : starts === "queued" && said(queued) ? queued : null;

  return (
    <MeBillingFrame back={{ href: ME_PLAN, label: ME_CHECKOUT_COPY.back }}>
      {phase.kind === "choose" ? (
        <>
          <h1 className={ME_BILLING_HEADING}>{ME_CHECKOUT_COPY.buyA(offer.name)}</h1>
          <dl className="mt-6 w-full rounded-xl bg-nevo-cream-elevated px-5 py-[18px] leading-[normal]">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-[13px] font-medium tracking-[0.02em] text-nevo-violet-text">
                {ME_CHECKOUT_COPY.whatYouGet}
              </dt>
              <dd className="text-right text-[15px] text-nevo-near-black">
                {ME_CHECKOUT_COPY.lessonsAMonth(offer.lessons)}
              </dd>
            </div>
            <div className="mt-3.5 flex items-baseline justify-between gap-4 border-t border-nevo-near-black/12 pt-3.5">
              <dt className="text-[13px] font-medium tracking-[0.02em] text-nevo-violet-text">
                {ME_CHECKOUT_COPY.whatItCosts}
              </dt>
              <dd className="text-right text-2xl leading-[normal] font-bold tracking-[-0.02em] text-nevo-near-black">
                {offer.price}
              </dd>
            </div>
          </dl>
          {unreachable ? <Unreachable className="mt-[22px]" /> : null}
          <Button
            className={cn("h-13 w-full text-base", unreachable ? "mt-4" : "mt-[26px]")}
            onClick={() => pay(false)}
          >
            {ME_CHECKOUT_COPY.pay(offer.price)}
          </Button>
          {footLine ? (
            <p className="mt-4 text-sm leading-[1.6] text-pretty text-nevo-near-black/68">
              {footLine}
            </p>
          ) : null}
        </>
      ) : null}

      {phase.kind === "working" ? (
        <div role="status" className="flex flex-col items-start">
          <span
            aria-hidden="true"
            className="block box-content size-10 rounded-full border-[3px] border-nevo-navy/18 border-t-nevo-navy motion-safe:animate-spin motion-safe:[animation-duration:900ms]"
          />
          <p className={cn(ME_BILLING_LINE, "mt-[18px] leading-[1.62]")}>
            {ME_CHECKOUT_COPY.working}
          </p>
        </div>
      ) : null}

      {phase.kind === "pending" ? (
        <>
          <span
            aria-hidden="true"
            className="block size-3 rounded-full bg-nevo-violet motion-safe:animate-nevo-dot-pulse"
          />
          <h1 className={cn(ME_BILLING_HEADING, "mt-[22px]")}>{ME_CHECKOUT_COPY.pendingHeading}</h1>
          <p className={cn(ME_BILLING_LINE, "mt-4 leading-[1.68]")}>{ME_CHECKOUT_COPY.pending}</p>
          <Button asChild className="mt-7 h-13 w-full text-base">
            <Link href={ME_LESSONS}>{ME_CHECKOUT_COPY.backToLessons}</Link>
          </Button>
        </>
      ) : null}

      {phase.kind === "unfinished" ? (
        <>
          <h1 className={ME_BILLING_HEADING}>{ME_CHECKOUT_COPY.unfinishedHeading}</h1>
          <p className={cn(ME_BILLING_LINE, "mt-4 leading-[1.68]")}>{ME_CHECKOUT_COPY.unfinished}</p>
          {unreachable ? <Unreachable className="mt-5" /> : null}
          <Button
            className={cn("h-13 w-full text-base", unreachable ? "mt-4" : "mt-6")}
            onClick={() => {
              setPhase({ kind: "working" });
              mePaymentPage.open(phase.paymentUrl);
            }}
          >
            {ME_CHECKOUT_COPY.finishThat}
          </Button>
          <button
            type="button"
            className={cn(ME_BILLING_SECONDARY, "mt-2 h-12 text-[15px]")}
            onClick={() => pay(true)}
          >
            {ME_CHECKOUT_COPY.startNew}
          </button>
        </>
      ) : null}
    </MeBillingFrame>
  );
}

/** Lydia's M13 line, in the doors' violet note: a fact, never an error's red. */
function Unreachable({ className }: { className: string }) {
  return (
    <p
      role="alert"
      className={cn(
        "w-full rounded-[10px] bg-nevo-violet/14 px-4 py-3.5 text-left text-[14.5px] leading-[1.5] text-nevo-violet-text",
        className,
      )}
    >
      {ME_CHECKOUT_COPY.unreachable}
    </p>
  );
}
