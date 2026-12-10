"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/shared";
import { ErrorScreen } from "@/components/shared/SystemScreens";
import { useStillHere } from "@/hooks/useStillHere";
import { ApiError } from "@/lib/api/client";
import { meBillingApi, type MeSubscription } from "@/lib/api/me/billing";
import { meLibraryApi, type MeUsage } from "@/lib/api/me/library";
import { meTiersApi, tierNameOf, tierOf, type MeTiers } from "@/lib/api/me/tiers";
import { countWordsOpening } from "@/lib/countWords";
import { lagosDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { ME_BILLING_HEADING, MeBillingFrame } from "./MeBillingFrame";

const ME_PROFILE = "/me/profile";
const ME_TIERS = "/me/tiers";

/** Frame 56's words, verbatim (approved). Dates, the plan and the counts are data. */
export const ME_PLAN_COPY = {
  back: "Profile",
  heading: "Your Nevo month",
  whatYouHave: "What you have",
  endsOn: "Ends on",
  endedOn: "Ended on",
  used: "Used this month",
  lessonsAMonth: (n: number) => `${n} lessons a month`,
  usedOf: (used: number, allowance: number) => `${used} of ${allowance}`,
  running: (date: string) =>
    `Nothing renews on its own. Buy another month before ${date} and your lessons carry on without a break.`,
  lapsed: (date: string) =>
    `Your month ended on ${date}. Your lessons are all still here and you can keep opening them, and your progress comes back into view when you buy another month.`,
  /**
   * Never bought (ME-C12): Lydia's words (8 Dec, her section 17 / M14), the
   * allowance the server's, like every allowance (M16), and spelled as her
   * sentence spells it - "Three lessons a month" (Hub, 8 Dec: sentences spell
   * the server's number; `countWordsOpening`).
   */
  free: (count: string) => `You are on Free. ${count} lessons a month, and it does not expire.`,
  buy: "Buy another month",
  tiers: "See the tiers",
  pendingHeading: "Your payment is still being confirmed",
  pending:
    "We have not had confirmation of your payment yet. This can take longer when the money comes by bank transfer. You do not need to pay again. Your lessons unlock as soon as the payment is confirmed.",
} as const;

/**
 * TWO MONTHS: Lydia's ruling 12 (1 Dec), not frame 56's words - she ruled
 * between them on 6 Dec. The same words serve the return page's `paidTwice`
 * panel. "Got it" is Teslim's (4 Dec). On Your plan until it is dismissed;
 * never emailed.
 */
export const ME_PLAN_TWO_MONTHS = {
  heading: "You've paid for two months.",
  body: "Two payments came through, so the month after this one is already paid for. You do not need to pay again until it ends.",
} as const;
const GOT_IT = "Got it";

/**
 * How often a payment still being confirmed is asked about while the screen
 * is open: the return page's rhythm (plan, "already settled"). Each read of
 * `GET /me/subscription` asks Paystack itself, so the card changes in place
 * the moment the money lands.
 */
export const PENDING_READ_MS = 10_000;

/** One row of the card: the label carries the verb, the value is the bare fact. */
type PlanRow = { label: string; value: string };

/** A count the server sent: a whole number, never a blank or a fraction. */
const isCount = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0;

/**
 * 56 YOUR NEVO MONTH (`Nevo Subscription Frame`), inside the shell: what the
 * learner has, when it ends, how much of it is used - and, because nothing
 * renews itself, the way to buy another month. Lapsed is a calm billing
 * fact, never an error: the same card, the same button, the same place.
 *
 * From `GET /me/subscription`, with `GET /me/usage` for the count and
 * `GET /me/tiers` for a paid month's allowance and, otherwise, the tier's
 * name (ME-K7). A row whose value did not come is not drawn (rule 5).
 *
 *  - RUNNING (`periodEnd`): "Ends on", the running line, Buy another month
 *    for the same tier (`/me/checkout?tier=`, the teacher lane's link shape).
 *  - LAPSED (`endedAt`, back on Free): "Ended on", the lapsed line, and Buy
 *    another month straight back to the tier that ended (`endedTier`, ME-K16,
 *    live 0cc6e3a). A server that does not name it sends it to the tiers.
 *  - PENDING (`pendingPayment`): the buy prompt is replaced in its own
 *    footprint by 56's panel - no second payment offered - and the read is
 *    repeated every ten seconds until the payment settles.
 *  - NEVER BOUGHT (Free, no dates) - ME-C12: the rows that have data,
 *    Lydia's Free line with the free tier's allowance from `GET /me/tiers`
 *    (no allowance read, no line), and no "Buy another month", which says
 *    "another"; See the tiers stays.
 *  - TWO MONTHS (`doublePayment`): the panel under the plan, in Lydia's
 *    ruling-12 words (6 Dec), until "Got it" - which tells the server it was
 *    seen, so it does not come back.
 */
export function MePlan() {
  const here = useStillHere();
  const [sub, setSub] = useState<MeSubscription | null>(null);
  const [usage, setUsage] = useState<MeUsage | null>(null);
  const [tiers, setTiers] = useState<MeTiers | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [twoMonthsSeen, setTwoMonthsSeen] = useState(false);
  /** One more each time a read comes back, answered or not: the poll's clock. */
  const [settled, setSettled] = useState(0);
  const reading = useRef(false);

  /** Read all three. `quiet`: a re-read, which keeps what is shown if it fails. */
  const read = useCallback(
    (quiet: boolean) => {
      if (reading.current) return;
      reading.current = true;
      void Promise.allSettled([
        meBillingApi.subscription(),
        meLibraryApi.usage(),
        meTiersApi.tiers(),
      ]).then(([subscription, used, offered]) => {
        reading.current = false;
        if (!here.current) return;
        setRetrying(false);
        setSettled((n) => n + 1);
        if (subscription.status === "rejected") {
          const error: unknown = subscription.reason;
          // An ended session: the client's door is already on its way.
          if (quiet || (error instanceof ApiError && error.status === 401)) return;
          setFailure(error);
          return;
        }
        setFailure(null);
        setSub(subscription.value);
        if (used.status === "fulfilled") setUsage(used.value);
        if (offered.status === "fulfilled") setTiers(offered.value);
      });
    },
    [here],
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
  // stop the asking while the panel still says it is waiting (Hub, 5 Dec).
  const pendingRef = sub?.pendingPayment?.reference ?? null;
  useEffect(() => {
    if (!pendingRef) return;
    const timer = window.setTimeout(() => read(true), PENDING_READ_MS);
    return () => window.clearTimeout(timer);
  }, [pendingRef, settled, read]);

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
  if (!sub) return null;

  const ends = lagosDate(sub.periodEnd);
  const ended = lagosDate(sub.endedAt);
  const running = ends !== null;
  const lapsed = !running && ended !== null;
  const pending = Boolean(sub.pendingPayment);

  const allowance = tiers?.tiers.find((tier) => tier.key === sub.tier)?.lessonsPerMonth;
  const plan = running
    ? isCount(allowance)
      ? ME_PLAN_COPY.lessonsAMonth(allowance)
      : null
    : tierNameOf(tierOf(tiers, sub.tier));
  const date: PlanRow | null = running
    ? { label: ME_PLAN_COPY.endsOn, value: ends }
    : lapsed
      ? { label: ME_PLAN_COPY.endedOn, value: ended }
      : null;
  const used =
    usage && isCount(usage.used) && isCount(usage.allowance)
      ? ME_PLAN_COPY.usedOf(usage.used, usage.allowance)
      : null;
  const candidates: (PlanRow | null)[] = [
    plan ? { label: ME_PLAN_COPY.whatYouHave, value: plan } : null,
    date,
    used ? { label: ME_PLAN_COPY.used, value: used } : null,
  ];
  const rows = candidates.filter((row): row is PlanRow => row !== null);
  // The Free line's count in words, or null - no words for it (over 99), so
  // the sentence is not drawn rather than carrying a digit (rule 5).
  const freeCount =
    sub.tier === "free" && isCount(allowance) && allowance > 0
      ? countWordsOpening(allowance)
      : null;

  const line = running
    ? ME_PLAN_COPY.running(ends)
    : lapsed
      ? ME_PLAN_COPY.lapsed(ended)
      : freeCount
        ? ME_PLAN_COPY.free(freeCount)
        : null;
  const again = running ? sub.tier : lapsed ? sub.endedTier : undefined;
  const buyHref = again ? `/me/checkout?tier=${encodeURIComponent(again)}` : ME_TIERS;

  return (
    <MeBillingFrame back={{ href: ME_PROFILE, label: ME_PLAN_COPY.back }}>
      <h1 className={ME_BILLING_HEADING}>{ME_PLAN_COPY.heading}</h1>
      {rows.length > 0 ? (
        <dl className="mt-[22px] w-full rounded-xl bg-nevo-cream-elevated px-[22px] py-5">
          {rows.map((row, i) => (
            <div
              key={row.label}
              className={
                "flex min-h-6 items-center justify-between gap-4" +
                (i > 0 ? " mt-[15px] border-t border-nevo-near-black/12 pt-[15px]" : "")
              }
            >
              <dt className="text-[15.5px] text-nevo-near-black/68">{row.label}</dt>
              <dd className="text-right text-[15.5px] text-nevo-near-black">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {pending ? (
        <div className="mt-[22px] flex w-full flex-col items-start rounded-xl bg-nevo-violet/16 px-[22px] py-5 md:px-6 md:py-[22px]">
          <span
            aria-hidden="true"
            className="block size-3 rounded-full bg-nevo-violet motion-safe:animate-nevo-dot-pulse"
          />
          <h2 className="mt-3.5 text-[17px] leading-[normal] font-semibold tracking-[-0.008em] text-nevo-near-black md:text-lg">
            {ME_PLAN_COPY.pendingHeading}
          </h2>
          <p className="mt-2.5 text-[15px] leading-[1.68] text-pretty text-nevo-violet-text md:text-[15.5px]">
            {ME_PLAN_COPY.pending}
          </p>
        </div>
      ) : (
        <>
          {line ? (
            <p className="mt-5 text-base leading-[1.62] text-pretty text-nevo-near-black/72 md:text-[17px] xl:text-lg">
              {line}
            </p>
          ) : null}
          {running || lapsed ? (
            <Button asChild className="mt-6 h-13 w-full text-base">
              <Link href={buyHref}>{ME_PLAN_COPY.buy}</Link>
            </Button>
          ) : null}
          <Link
            href={ME_TIERS}
            className={
              "inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-[10px] text-[14.5px] font-medium text-nevo-violet-text outline-none focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35" +
              (running || lapsed ? " mt-1.5" : " mt-6")
            }
          >
            {ME_PLAN_COPY.tiers}
          </Link>
        </>
      )}

      {sub.doublePayment && !twoMonthsSeen ? (
        <MePlanTwoMonths
          words={ME_PLAN_TWO_MONTHS}
          onGotIt={() => setTwoMonthsSeen(true)}
        />
      ) : null}
    </MeBillingFrame>
  );
}

/**
 * 56's TWO MONTHS panel: the pending panel's footprint, wash and radius, no
 * pulse (nothing is in flight), and no payment action. It stays until "Got
 * it", which tells the server so it is not shown again; the panel goes at
 * once, whatever the server answers - a failed call only means it may come
 * back on the next visit.
 */
export function MePlanTwoMonths({
  words,
  onGotIt,
  className = "mt-[22px]",
}: {
  words: { heading: string; body: string };
  onGotIt: () => void;
  /** Its distance from what is above it: 22 on 56, 24 under 55's paid line. */
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex w-full flex-col items-start rounded-xl bg-nevo-violet/16 px-[22px] py-5 md:px-6 md:py-[22px]",
        className,
      )}
    >
      <h2 className="text-[17px] leading-[normal] font-semibold tracking-[-0.008em] text-nevo-near-black md:text-lg">
        {words.heading}
      </h2>
      <p className="mt-2.5 text-[15px] leading-[1.68] text-pretty text-nevo-violet-text md:text-[15.5px]">
        {words.body}
      </p>
      <Button
        className="mt-4 h-10 px-[18px] text-[15px]"
        onClick={() => {
          onGotIt();
          void meBillingApi.doublePaymentSeen().catch(() => undefined);
        }}
      >
        {GOT_IT}
      </Button>
    </div>
  );
}
