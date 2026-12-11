"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/shared";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { useStillHere } from "@/hooks/useStillHere";
import { ApiError } from "@/lib/api/client";
import { meBillingApi, type MeCheckoutStatus } from "@/lib/api/me/billing";
import { lagosDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { said } from "@/components/me/library/uploadWords";
import { ME_CHECKOUT_COPY, mePaymentPage } from "./MeCheckout";
import {
  ME_BILLING_HEADING,
  ME_BILLING_LINE,
  ME_BILLING_SECONDARY,
  MeBillingFrame,
} from "./MeBillingFrame";
import { ME_PLAN_TWO_MONTHS, MePlanTwoMonths } from "./MePlan";

const ME_PLAN = "/me/plan";
const ME_LESSONS = "/me/lessons";

/** Frame 55's words for the states after Paystack's page, verbatim (approved). */
export const ME_CHECKOUT_RETURN_COPY = {
  paidHeading: "Your month has started.",
  paid: "Your lessons are ready now, and nothing renews on its own.",
  /** Paid, for a month queued behind the one running: Lydia's M11 (8 Dec, her §16). */
  startsLater: (date: string) => `Your new month starts on ${date}, when your current one ends.`,
  startLearning: "Start learning",
  failed: "That payment didn't go through. You can try again, or use a different method.",
  tryAgain: "Try again",
  confirmingHeading: "Confirming your payment",
  confirming:
    "You have paid and we are confirming it now. This usually takes a few minutes. This page updates on its own, so you can wait here or come back later. Nothing else is needed from you.",
  abandonedHeading: "You didn't finish that payment",
  abandoned:
    "Nothing has been taken. You can start again here. If you still have the old payment page open, close it, because paying on that one as well would charge you twice.",
  abandonedLink:
    "Nothing has been taken. You can finish the payment you started, or start a new one.",
  finishThis: "Finish this payment",
  startAgain: "Start again",
} as const;

/**
 * How often a payment still being confirmed is asked about while the page is
 * open (v46, "about every 10 seconds"). The server asks Paystack on each read.
 */
export const CONFIRMING_READ_MS = 10_000;

/**
 * The day a paid month starts, in Lagos, when the server's `periodStart` is
 * later than now - the month is queued behind the one running, which is how
 * the server marks it (ME-K17) - else null: it has started, or no start came,
 * or none that reads as a date.
 */
function laterStart(periodStart: string | undefined): string | null {
  if (!periodStart) return null;
  const at = new Date(periodStart).getTime();
  if (Number.isNaN(at) || at <= new Date().getTime()) return null;
  return lagosDate(periodStart);
}

/**
 * 55 CHECKOUT after Paystack's page (`/me/billing/complete`), inside the
 * shell. Paystack sends the learner back with `?reference=&trxref=`; without
 * one, the payment being confirmed (`GET /me/subscription`) is the one shown,
 * and with neither there is nothing to say, so Your plan. The page grants
 * nothing - only Paystack's webhook does - it reads `GET /me/checkout/{ref}`:
 *
 *  - pending: CONFIRMING. Asked again about every ten seconds, and on every
 *    return to the tab, and it resolves in place. No "taking longer" state:
 *    the wait has no clock on it (design, 7f3a472).
 *  - success: PAID. The two-months panel when `paidTwice`, in Your plan's
 *    words (Lydia's ruling 12, 6 Dec). A month queued behind the one running
 *    (`periodStart` later than now, ME-K17) does not say it has started: its
 *    heading is Lydia's M11 line with the date it starts, and "Your lessons
 *    are ready now" is not drawn, as it would speak of that month. Under it
 *    goes her line for a month that waits (M48 (a),
 *    `ME_HELD_WORDS.paidQueued`), and nothing until she gives it.
 *  - failed: FAILED. Try again goes to the choosing step for the same tier:
 *    one place in the app starts a payment, and the learner sees the price
 *    again before paying. "Use a different method" is not drawn, for good
 *    (Lydia, 6 Dec): the method is chosen on Paystack's page, so it would do
 *    what Try again does.
 *  - abandoned: with `paymentUrl`, Finish this payment reopens it and Start
 *    again goes to the choosing step; without, Start again only. Never a
 *    failure: nothing was taken. None of these is final - a late payment
 *    still lands, and a return to the tab reads again.
 */
export function MeCheckoutReturn({ reference }: { reference: string | null }) {
  const router = useRouter();
  const here = useStillHere();
  const [payment, setPayment] = useState<MeCheckoutStatus | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [twoMonthsSeen, setTwoMonthsSeen] = useState(false);
  /** One more each time a read comes back, answered or not: the poll's clock. */
  const [settled, setSettled] = useState(0);
  const which = useRef<string | null>(reference);
  const reading = useRef(false);

  /** `quiet`: a re-read, which keeps what is shown if it fails. */
  const read = useCallback(
    (quiet: boolean) => {
      if (reading.current) return;
      reading.current = true;
      const known = which.current;
      const found: Promise<string | null> = known
        ? Promise.resolve(known)
        : meBillingApi.subscription().then((plan) => plan.pendingPayment?.reference ?? null);
      void found
        .then((ref) => {
          which.current = ref;
          if (!ref) {
            if (here.current) router.replace(ME_PLAN);
            return;
          }
          return meBillingApi.checkoutStatus(ref).then((status) => {
            if (!here.current) return;
            setFailure(null);
            setPayment(status);
          });
        })
        .catch((error: unknown) => {
          if (!here.current) return;
          // An ended session: the client's door is already on its way.
          if (error instanceof ApiError && error.status === 401) return;
          // Not one of theirs, or buying switched off: nothing here is true.
          if (error instanceof ApiError && error.status === 404) {
            router.replace(ME_PLAN);
            return;
          }
          if (!quiet) setFailure(error);
        })
        .finally(() => {
          reading.current = false;
          if (!here.current) return;
          setRetrying(false);
          setSettled((n) => n + 1);
        });
    },
    [here, router],
  );

  useEffect(() => {
    read(false);
    const back = () => {
      if (document.visibilityState === "visible") read(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [read]);

  // Re-armed after EVERY read, a failed quiet one included: a blip must not
  // stop the asking while the page says it updates on its own.
  const confirming = payment?.status === "pending";
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => read(true), CONFIRMING_READ_MS);
    return () => window.clearTimeout(timer);
  }, [confirming, settled, read]);

  if (failure !== null) {
    return (
      <ErrorScreen
        error={failure}
        mark={false}
        retrying={retrying}
        retry={() => {
          setRetrying(true);
          read(false);
        }}
      />
    );
  }
  if (!payment) return null;

  const choose = `/me/checkout?tier=${encodeURIComponent(payment.tier)}`;
  const startsOn = payment.status === "success" ? laterStart(payment.periodStart) : null;
  const paymentUrl =
    typeof payment.paymentUrl === "string" && payment.paymentUrl.startsWith("https://")
      ? payment.paymentUrl
      : null;

  return (
    <MeBillingFrame back={{ href: ME_PLAN, label: ME_CHECKOUT_COPY.back }}>
      {payment.status === "success" ? (
        <>
          <span
            aria-hidden="true"
            className="flex size-14 flex-none items-center justify-center rounded-full bg-nevo-navy motion-safe:animate-nevo-pop"
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 12.5l4.2 4.2L19 7"
                stroke="currentColor"
                className="text-nevo-cream"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <h1 className={cn(ME_BILLING_HEADING, "mt-[18px]")}>
            {startsOn
              ? ME_CHECKOUT_RETURN_COPY.startsLater(startsOn)
              : ME_CHECKOUT_RETURN_COPY.paidHeading}
          </h1>
          {startsOn ? (
            said(ME_HELD_WORDS.paidQueued) ? (
              <p className={cn(ME_BILLING_LINE, "mt-3.5 leading-[1.62]")}>
                {ME_HELD_WORDS.paidQueued}
              </p>
            ) : null
          ) : (
            <p className={cn(ME_BILLING_LINE, "mt-3.5 leading-[1.62]")}>
              {ME_CHECKOUT_RETURN_COPY.paid}
            </p>
          )}
          {payment.paidTwice && !twoMonthsSeen ? (
            <MePlanTwoMonths
              className="mt-6"
              words={ME_PLAN_TWO_MONTHS}
              onGotIt={() => setTwoMonthsSeen(true)}
            />
          ) : null}
          <Button asChild className="mt-[26px] h-13 w-full text-base">
            <Link href={ME_LESSONS}>{ME_CHECKOUT_RETURN_COPY.startLearning}</Link>
          </Button>
        </>
      ) : null}

      {payment.status === "failed" ? (
        <>
          <span
            aria-hidden="true"
            className="flex size-10 flex-none items-center justify-center rounded-full bg-nevo-violet/22"
          >
            <span className="block h-[3px] w-4 rounded-full bg-nevo-navy" />
          </span>
          <p className={cn(ME_BILLING_LINE, "mt-[18px] leading-[1.62] text-nevo-near-black/78")}>
            {ME_CHECKOUT_RETURN_COPY.failed}
          </p>
          <Button asChild className="mt-6 h-13 w-full text-base">
            <Link href={choose}>{ME_CHECKOUT_RETURN_COPY.tryAgain}</Link>
          </Button>
        </>
      ) : null}

      {payment.status === "pending" ? (
        <>
          <span
            aria-hidden="true"
            className="flex size-11 flex-none items-center justify-center rounded-full bg-nevo-violet/20"
          >
            <span className="block size-3 rounded-full bg-nevo-navy motion-safe:animate-nevo-dot-pulse" />
          </span>
          <h1 className={cn(ME_BILLING_HEADING, "mt-5")}>
            {ME_CHECKOUT_RETURN_COPY.confirmingHeading}
          </h1>
          <p className={cn(ME_BILLING_LINE, "mt-4 leading-[1.68]")}>
            {ME_CHECKOUT_RETURN_COPY.confirming}
          </p>
          <Button asChild className="mt-7 h-13 w-full text-base">
            <Link href={ME_LESSONS}>{ME_CHECKOUT_COPY.backToLessons}</Link>
          </Button>
        </>
      ) : null}

      {payment.status === "abandoned" ? (
        <>
          <h1 className={ME_BILLING_HEADING}>{ME_CHECKOUT_RETURN_COPY.abandonedHeading}</h1>
          <p className={cn(ME_BILLING_LINE, "mt-4 leading-[1.68]")}>
            {paymentUrl ? ME_CHECKOUT_RETURN_COPY.abandonedLink : ME_CHECKOUT_RETURN_COPY.abandoned}
          </p>
          {paymentUrl ? (
            <>
              <Button
                className="mt-6 h-13 w-full text-base"
                onClick={() => mePaymentPage.open(paymentUrl)}
              >
                {ME_CHECKOUT_RETURN_COPY.finishThis}
              </Button>
              <Link href={choose} className={cn(ME_BILLING_SECONDARY, "mt-2 h-12 text-[15px]")}>
                {ME_CHECKOUT_RETURN_COPY.startAgain}
              </Link>
            </>
          ) : (
            <Button asChild className="mt-7 h-13 w-full text-base">
              <Link href={choose}>{ME_CHECKOUT_RETURN_COPY.startAgain}</Link>
            </Button>
          )}
        </>
      ) : null}
    </MeBillingFrame>
  );
}
