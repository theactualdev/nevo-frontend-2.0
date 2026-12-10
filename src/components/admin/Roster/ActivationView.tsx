"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CostSheet } from "../Billing/CostSheet";
import { HowToPayPanel } from "../Billing/HowToPayPanel";
import { InvoiceBreakdown } from "../Billing/InvoiceBreakdown";
import { ReadFailed } from "../ReadFailed";
import { NoAccess, failureKind } from "../NoAccess";
import { SupportEmailLink } from "../SupportEmail";
import { CARD, CheckIcon } from "./primitives";
import {
  billingApi,
  type Invoice,
  type PlanOption,
  type PricingPlan,
  type ReceivingAccount,
  type Subscription,
} from "@/lib/api/billing";
import { onboardingApi, type OnboardingState } from "@/lib/api/onboarding";
import { apiErrorCode, ApiError } from "@/lib/api/client";
import { schoolApi, type School } from "@/lib/api/school";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useSetupGate } from "@/hooks";
import { useStillHere } from "@/hooks/useStillHere";
import { billingCurrency, mayActivate, screenFor } from "./activation";
import { SignInDetailsDownload } from "../Students/SignInDetailsDownload";
import { ConsentFormDownload } from "../Students/ConsentFormDownload";
import { DeliveryWarnings } from "./DeliveryWarnings";

/**
 * D24 OB-03 headcount and cost, OB-04 payment, OB-05 activation.
 *
 * ONE SCREEN, SWITCHED BY `stage`. The three frames are three moments of the
 * same waiting room rather than three destinations, and the server owns which
 * one a school is in - see `screenFor`.
 *
 * REUSES THE BILLING PANELS RATHER THAN RESTATING THEM. `CostSheet` and
 * `HowToPayPanel` already exist, are already tested, and already get the
 * decimal-string handling right. A second cost breakdown on this screen would
 * be two places describing one invoice, and they would disagree the first time
 * either changed - which is exactly the defect this codebase keeps finding.
 *
 * NOTHING IS COMPUTED. `PricingResponse` carries `perStudentRate`,
 * `totalBeforeVat`, `vatRate`, `vatAmount` and `totalWithVat`, and its own
 * description says why: *"vatAmount is totalBeforeVat multiplied by this and
 * divided by 100, already rounded, so a client never has to compute it."*
 *
 * THE WAITING STATE IS NOT A SPINNER. *"A school paying by transfer may leave
 * overnight and come back."* So it survives being left: the state is re-read
 * on mount, there is no countdown, nothing polls, and the copy says plainly
 * that they can close the tab.
 *
 * CALM, NEVER RED - the frame's words. A school whose transfer has not landed
 * yet is in the ordinary case, so the "we haven't matched it" reassurance sits
 * alongside the waiting copy rather than replacing it on a timer. Nothing here
 * counts hours and decides the school has a problem.
 */

type Phase = "loading" | "ready" | "failed" | "denied";

export function ActivationView() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [state, setState] = useState<OnboardingState | null>(null);
  const [sub, setSub] = useState<Subscription | null>(null);
  const [account, setAccount] = useState<ReceivingAccount | null>(null);
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [activating, setActivating] = useState(false);
  const [activateFailed, setActivateFailed] = useState(false);
  /**
   * What `activate` answered, when it answered in this visit. OB-05's list is
   * "What just happened", and on a later visit nothing just did.
   */
  const [activated, setActivated] = useState<OnboardingState | null>(null);
  /** S9: the two published plans, with this school's cost on each. */
  const [options, setOptions] = useState<PlanOption[] | null>(null);
  const [paying, setPaying] = useState(false);
  const [payFailed, setPayFailed] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  /** A re-read that failed, as distinct from one that found nothing new. */
  const [recheckFailed, setRecheckFailed] = useState(false);
  /*
   * The dashboard reads where the school is from the setup gate. When this
   * screen learns the school moved - paid, or switched on - the gate has to
   * hear it too, or "Go to your dashboard" lands on a page still saying the
   * school is not active.
   */
  const { refresh: refreshGate } = useSetupGate();
  const mounted = useStillHere(); // A read that answers after this has gone sets nothing (check 21).

  const load = useCallback(() => {
    /*
     * The onboarding read decides the screen; everything else decorates it. So
     * only that one can fail the page - a missing bank account costs the
     * transfer panel, not the whole thing, and `HowToPayPanel` already draws
     * its own absence.
     */
    onboardingApi
      .get()
      .then((s) => {
        if (!mounted.current) return;
        setState(s);
        setPhase("ready");
      })
      // A 403 is this admin's scope, not a failure: no retry can grant it.
      .catch((err) => {
        if (mounted.current) setPhase(failureKind(err) === "denied" ? "denied" : "failed");
      });

    billingApi
      .subscription()
      .then((v) => {
        if (mounted.current) setSub(v);
      })
      .catch(() => {
        if (mounted.current) setSub(null);
      });
    billingApi
      .receivingAccount()
      .then((v) => {
        if (mounted.current) setAccount(v);
      })
      .catch(() => {
        if (mounted.current) setAccount(null);
      });
    schoolApi
      .get()
      .then((v) => {
        if (mounted.current) setSchool(v);
      })
      .catch(() => {
        if (mounted.current) setSchool(null);
      });
    billingApi
      .invoices()
      .then((rows) => {
        if (mounted.current) setInvoices(rows);
      })
      .catch(() => {
        if (mounted.current) setInvoices(null);
      });
    billingApi
      .planOptions()
      .then((v) => {
        if (mounted.current) setOptions(v);
      })
      .catch(() => {
        if (mounted.current) setOptions(null);
      });
  }, [mounted]);

  useEffect(() => {
    load();
  }, [load]);

  /*
   * "THIS PAGE UPDATES AS SOON AS YOURS CLEARS" (Lydia, 7 Oct) has to be true
   * of a tab left open overnight. Still no polling and no countdown: the setup
   * read is simply taken again when the page comes back into view. A re-read
   * that fails here changes nothing on screen - the last answer stands, and
   * "Check again" below is where a failed check is said out loud.
   */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      onboardingApi
        .get()
        .then((s) => {
          if (mounted.current) setState(s);
          refreshGate();
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [mounted, refreshGate]);

  const recheck = () => {
    setRechecking(true);
    setRecheckFailed(false);
    onboardingApi
      .get()
      .then((s) => {
        setState(s);
        refreshGate();
      })
      /*
       * Was `.catch(() => {})`: the spinner stopped and nothing changed, which
       * reads exactly like "we looked and your transfer isn't here". A check
       * that could not be made has to say so.
       */
      .catch(() => setRecheckFailed(true))
      .finally(() => setRechecking(false));
  };

  /*
   * S9: "Pay by bank transfer" raises the invoice at the chosen plan and
   * moves the school on to OB-04. It charges nothing. A 409 means the server
   * already moved on (a plan raised elsewhere, or no longer confirmed), so the
   * screen reads where the school is rather than saying it failed.
   */
  const pay = (plan: PricingPlan) => {
    setPaying(true);
    setPayFailed(false);
    onboardingApi
      .pay(plan)
      .then((s) => {
        if (!mounted.current) return;
        setState(s);
        refreshGate();
        // The invoice OB-04 shows was raised just now.
        billingApi
          .invoices()
          .then((rows) => {
            if (mounted.current) setInvoices(rows);
          })
          .catch(() => {});
      })
      .catch((err: unknown) => {
        if (!mounted.current) return;
        const code = err instanceof ApiError ? apiErrorCode(err.detail) : null;
        if (code === "plan_already_chosen" || code === "not_confirmed") {
          load();
          return;
        }
        setPayFailed(true);
      })
      .finally(() => {
        if (mounted.current) setPaying(false);
      });
  };

  const activate = () => {
    setActivating(true);
    setActivateFailed(false);
    onboardingApi
      .activate()
      .then((s) => {
        setState(s);
        setActivated(s);
        refreshGate();
      })
      .catch(() => setActivateFailed(true))
      .finally(() => setActivating(false));
  };

  if (phase === "loading") {
    return <div className={cn(CARD, "mt-5 h-[380px] animate-pulse")} />;
  }
  if (phase === "denied") {
    return <NoAccess className="mt-5" what="your school's activation" />;
  }
  if (phase === "failed" || !state) {
    return (
      <ReadFailed
        what="where your school has got to"
        onRetry={() => {
          setPhase("loading");
          load();
        }}
      />
    );
  }

  const screen = screenFor(state.stage);
  /*
   * THE INVOICE THIS SCHOOL IS PAYING, BY ID. This took the first row of the
   * invoice list, so a school with more than one invoice could be shown
   * another invoice's reference and amount to transfer against. The
   * onboarding state names the invoice raised at confirm; nothing else is
   * guessed - no id, no invoice card.
   */
  const invoice = state.invoiceId
    ? invoices?.find((i) => i.id === state.invoiceId) ?? null
    : null;

  return (
    <div className="mx-auto w-full max-w-[1040px] px-[38px] py-[34px] xl:px-[52px] xl:py-11">
      <div className="mx-auto max-w-[860px]">
        <p className="m-0 text-[13px] text-nevo-near-black/68">
          Getting to active
        </p>

        {screen === "roster" ? (
          <NothingConfirmedYet />
        ) : screen === "cost" ? (
          <Cost
            state={state}
            sub={sub}
            invoice={invoice}
            options={options}
            paying={paying}
            payFailed={payFailed}
            onPay={pay}
          />
        ) : screen === "waiting" ? (
          <Waiting
            state={state}
            account={account}
            invoice={invoice}
            rechecking={rechecking}
            recheckFailed={recheckFailed}
            onRecheck={recheck}
            canActivate={mayActivate(state)}
            activating={activating}
            activateFailed={activateFailed}
            onActivate={activate}
          />
        ) : (
          <Active school={school} activated={activated} state={state} />
        )}
      </div>
    </div>
  );
}

/** A school that has not confirmed a roster has nothing to pay for yet. */
function NothingConfirmedYet() {
  return (
    <>
      <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
        Your roster comes first
      </h2>
      <p className="mt-2 max-w-[62ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
        Your headcount decides what your school pays, so there is nothing to
        settle until your roster is confirmed.
      </p>
      <Link
        href="/admin/roster"
        className="mt-6 inline-flex h-[48px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
      >
        Add your roster
      </Link>
    </>
  );
}

/** OB-03. */
function Cost({
  state,
  sub,
  invoice,
  options,
  paying,
  payFailed,
  onPay,
}: {
  state: OnboardingState;
  sub: Subscription | null;
  invoice: Invoice | null;
  /** S9: the two published plans and this school's cost on each, or null unread. */
  options: PlanOption[] | null;
  paying: boolean;
  payFailed: boolean;
  onPay: (plan: PricingPlan) => void;
}) {
  /*
   * OB-03'S TERM-OR-ANNUAL CHOICE (S9, L69): offered while the server says a
   * plan can be chosen, and only with both plans read - the rates are the
   * server's, never written here. The choice starts on the school's current
   * plan; the price panel is the cost on the chosen one. Before activation
   * that cost is what Pay would invoice on it - the confirmed headcount at the
   * school's own rate (S73, live e820f78) - so the quote and the invoice agree.
   */
  const annual = options?.find((o) => o.plan === "annual") ?? null;
  const perTerm = options?.find((o) => o.plan === "per_term") ?? null;
  const choosing = state.canChoosePlan === true && annual !== null && perTerm !== null;
  // Picked by the admin, or else the plan the school is on (the read may land
  // after the first render), or else the year.
  const [picked, setPicked] = useState<PricingPlan | null>(null);
  const chosen: PricingPlan = picked ?? options?.find((o) => o.current)?.plan ?? "annual";
  const chosenOption = chosen === "annual" ? annual : perTerm;
  const pricing = choosing ? chosenOption?.schoolCost ?? null : null;
  return (
    <>
      <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
        Your headcount and cost
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
        What your school pays for the year, based on the roster you confirmed.
        This panel stays on your dashboard.
      </p>

      {/*
        * TWO COLUMNS FROM 1280 (Lydia, 16 Nov, SCRUM-347). D24 OB-03: the
        * roster on the left, the cost and "Pay by bank transfer" on the
        * right, `1fr 1.1fr`, gap 20, top-aligned. One column below 1280, in
        * the same order, as the tablet frame draws it.
        */}
      <div className="mt-6 flex flex-col xl:grid xl:grid-cols-[1fr_1.1fr] xl:items-start xl:gap-5">
      <div className={cn(CARD, "min-w-0 px-[26px] py-[22px]")} data-column="roster">
        <h3 className="m-0 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
          Roster
        </h3>
        <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3 xl:flex-col xl:flex-nowrap xl:gap-y-2.5">
          <Fact label="Students" value={String(state.studentCount)} />
          <Fact label="Classes" value={String(state.classes.length)} />
          {/* The frame's own "18 · free", and it is the reassurance not the aside. */}
          <Fact label="Teachers" value={`${state.teacherCount} · free`} />
        </dl>
      </div>

      <div className="min-w-0" data-column="cost">

      {/*
        * THE COST SHEET IS THE BILLING ONE. Same invoice, same component, so
        * the two screens cannot describe one total differently.
        *
        * Absent rather than approximated when the subscription read failed:
        * `state.amountDue` carries a total but none of the breakdown the frame
        * draws, and a bare figure under the heading "Your headcount and cost"
        * would be the one number a school checks against its own arithmetic.
        */}
      {/*
        * THE INVOICE RAISED AT CONFIRM, WHEN THERE IS ONE. The subscription
        * cost sheet prices "N active students", and before activation the
        * roster is held, not active - so it could describe a different
        * headcount from the one this school is about to pay for. The invoice
        * carries its own students, rate, VAT and period; the cost sheet is
        * the fallback for a confirm that raised none.
        */}
      {choosing && annual && perTerm ? (
        <div role="radiogroup" aria-label="How your school pays" className="mb-3 flex gap-2 max-sm:flex-col">
          <PlanChoice
            selected={chosen === "annual"}
            title="For the year"
            line={`${formatMoney(annual.perStudentRate, annual.currency)} per student, one invoice`}
            disabled={paying}
            onSelect={() => setPicked("annual")}
          />
          <PlanChoice
            selected={chosen === "per_term"}
            title="By term"
            line={`${formatMoney(perTerm.perStudentRate, perTerm.currency)} per student, each term`}
            disabled={paying}
            onSelect={() => setPicked("per_term")}
          />
        </div>
      ) : null}
      {pricing ? (
        <div className="mt-4 xl:mt-0">
          <CostSheet pricing={pricing} />
        </div>
      ) : invoice ? (
        <InvoiceBreakdown invoice={invoice} className="xl:mt-0" />
      ) : sub?.pricing ? (
        <div className="mt-4 xl:mt-0">
          <CostSheet pricing={sub.pricing} />
        </div>
      ) : (
        <p className="mt-4 max-w-[56ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68 xl:mt-0">
          We couldn&rsquo;t load your cost breakdown just now. Nothing has
          changed and nothing has been charged &ndash; try again in a moment.
        </p>
      )}

      {choosing ? (
        <>
          <button
            type="button"
            onClick={() => onPay(chosen)}
            disabled={paying}
            aria-busy={paying || undefined}
            className="mt-7 inline-flex h-[48px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:cursor-wait disabled:opacity-60 xl:mt-5"
          >
            Pay by bank transfer
          </button>
          {payFailed ? (
            <p role="alert" className="m-0 mt-3 max-w-[56ch] text-[13.5px] leading-[1.55] text-nevo-navy">
              We couldn&rsquo;t raise your invoice just now. Nothing has changed
              and nothing has been charged &ndash; try again in a moment.
            </p>
          ) : null}
        </>
      ) : (
        <Link
          href="/admin/billing"
          className="mt-7 inline-flex h-[48px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 xl:mt-5"
        >
          Pay by bank transfer
        </Link>
      )}
      </div>
      </div>
    </>
  );
}

/** One of OB-03's two plans, drawn as the frame draws them: a radio card. */
function PlanChoice({
  selected,
  title,
  line,
  disabled,
  onSelect,
}: {
  selected: boolean;
  title: string;
  line: string;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-[10px] bg-nevo-cream-elevated text-left disabled:cursor-default",
        selected ? "border-2 border-nevo-navy px-3.5 py-[11px]" : "border border-nevo-near-black/14 px-[15px] py-3",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 size-4 flex-none rounded-full",
          selected ? "border-[5px] border-nevo-navy" : "border-2 border-nevo-near-black/28",
        )}
      />
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-nevo-near-black">{title}</span>
        <span className="block text-[12.5px] text-nevo-near-black/60">{line}</span>
      </span>
    </button>
  );
}

/** OB-04, both states. */
function Waiting({
  state,
  account,
  invoice,
  rechecking,
  recheckFailed,
  onRecheck,
  canActivate,
  activating,
  activateFailed,
  onActivate,
}: {
  state: OnboardingState;
  account: ReceivingAccount | null;
  invoice: Invoice | null;
  rechecking: boolean;
  recheckFailed: boolean;
  onRecheck: () => void;
  canActivate: boolean;
  activating: boolean;
  activateFailed: boolean;
  onActivate: () => void;
}) {
  /*
   * Both halves guarded. An amount with no currency we recognise is rendered
   * as nothing rather than with a guessed symbol - see `billingCurrency`.
   */
  const currency = billingCurrency(state.currency);
  const amount =
    state.amountDue && currency ? formatMoney(state.amountDue, currency) : null;

  return (
    <>
      <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
        Pay for the year
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
        Transfer the total to Nevo&rsquo;s account using your reference.
      </p>

      <div className={cn(CARD, "mt-6 px-[26px] py-[22px]")}>
        {/* D24 OB-04's heading (30 Nov audit, AO-035). */}
        <h3 className="m-0 text-[17px] font-semibold text-nevo-near-black">
          Your transfer hasn&rsquo;t arrived yet
        </h3>
        {/* Lydia's words, 7 Oct. No email and no timeframe: a transfer is
            confirmed by a person reading a statement, and nothing is sent
            when it clears, so a school waiting for an email would pay twice. */}
        <p className="mt-2 max-w-[62ch] text-[14.5px] leading-[1.55] text-nevo-near-black/68">
          We check for transfers through the day. This page updates as soon as
          yours clears, and there is nothing else for you to do.
        </p>
      </div>

      {/*
        * "We haven't matched your payment yet" - OB-04's second state, offered
        * rather than triggered. Nothing here counts hours and decides a school
        * has a problem; it is simply the answer to "I transferred it, where is
        * it?", available whenever they think to ask.
        */}
      <div className={cn(CARD, "mt-4 px-[26px] py-[22px]")}>
        <h3 className="m-0 text-[15.5px] font-semibold text-nevo-near-black">
          Transferred it already?
        </h3>
        <p className="mt-2 max-w-[62ch] text-[14.5px] leading-[1.55] text-nevo-near-black/68">
          {/* "It can take a few hours to show" came out with the 7 Oct
              ruling: no timeframe is promised. When to ask is not a promise
              about when it lands, so the day stays. */}
          If you&rsquo;ve just made the transfer, your place is saved and
          nothing is lost. If it&rsquo;s been longer than a day, send us your
          reference and we&rsquo;ll track it down.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRecheck}
            disabled={rechecking}
            className="h-[44px] cursor-pointer rounded-[10px] bg-nevo-navy px-5 text-sm font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:cursor-default disabled:opacity-60"
          >
            {rechecking ? "Checking…" : "Check again"}
          </button>
          <SupportEmailLink className="h-[44px] cursor-pointer rounded-[10px] px-4 text-sm font-semibold leading-[44px] text-nevo-near-black/70 transition-colors hover:bg-nevo-near-black/[0.05]">
            Contact us
          </SupportEmailLink>
        </div>
        {recheckFailed ? (
          <p className="mt-3 max-w-[56ch] text-[13.5px] leading-[1.5] text-nevo-navy">
            We couldn&rsquo;t check just now, so we don&rsquo;t know yet
            whether it has arrived. Try again in a moment.
          </p>
        ) : null}
      </div>

      {/*
        * TWO COLUMNS FROM 1280 (Lydia, 16 Nov, SCRUM-347). D24 OB-04: "How to
        * pay" on the left and the invoice on the right, `1.1fr 1fr`, gap 20,
        * top-aligned. Below 1280 one column, How to pay first, as the tablet
        * frame draws it. With no invoice there is nothing beside How to pay,
        * so it stays one column.
        */}
      <div
        className={cn(
          "mt-4 flex flex-col",
          invoice && "xl:grid xl:grid-cols-[1.1fr_1fr] xl:items-start xl:gap-5",
        )}
      >
        <div className="min-w-0" data-column="how-to-pay">
          <HowToPayPanel
            account={account}
            reference={invoice?.invoiceNumber ?? null}
            amount={amount}
            invoiceId={invoice?.id ?? null}
            billedIn={currency}
          />
        </div>
        {/* OB-04's invoice card and "Download invoice" - the invoice this
            school is transferring against, with its PDF. */}
        {invoice ? (
          <div className="min-w-0" data-column="invoice">
            <InvoiceBreakdown invoice={invoice} className="xl:mt-0" />
          </div>
        ) : null}
      </div>

      {/*
        * ACTIVATION IS THE SERVER'S TO OFFER. `canActivate` gates it, so a
        * school still waiting on a transfer never sees a button that would
        * refuse them - see `mayActivate`.
        */}
      {canActivate ? (
        <div className="mt-6">
          <button
            type="button"
            onClick={onActivate}
            disabled={activating}
            className="h-[48px] cursor-pointer rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 disabled:cursor-default disabled:opacity-60"
          >
            {activating ? "Switching on…" : "Switch your school on"}
          </button>
          {activateFailed ? (
            <p className="mt-3 max-w-[56ch] text-[13.5px] leading-[1.5] text-nevo-navy">
              We couldn&rsquo;t switch it on just now. Your payment is still
              recorded &ndash; try again in a moment.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * OB-05's "What just happened", as far as the contract can say it.
 *
 * `POST /onboarding/activate` is documented as "Create the accounts, once the
 * invoice is paid and not before", and answers with the school's
 * `OnboardingState`. So the accounts it created - students across their
 * classes, and teachers - are established by the call that just returned, and
 * the counts are the ones it returned. Nothing is counted here.
 *
 * THE FRAME'S TWO SEND ROWS ARE THE SERVER'S COUNTS NOW (S53, live b9142de):
 * - "{n} teacher invitations sent · Each teacher gets a link to set their
 *   password", from `teacherInvitationsSent`. Without it (a server before
 *   S53) the row says ACCOUNTS CREATED, which activate establishes, and not
 *   that anything was sent.
 * - "Parent consent requests sent · To the parent email on each student row",
 *   only when `parentRequestsSent` says at least one went.
 * What didn't send is named under the list (L114, `DeliveryWarnings`).
 *
 * "Student sign-in details ready · Download or print them to hand out" is
 * back (9 Oct): `GET /students/sign-in-details` serves them, and the row
 * carries the download. It shows only when activate created student
 * accounts, because those are the children on the list.
 * TODO(api): counts and delivery state for anything activate sends, on the
 * activate response.
 */
type HappenedRow = { label: string; sub: string | null; signIn?: boolean };

function happenedRows(s: OnboardingState): HappenedRow[] {
  const rows: HappenedRow[] = [];
  const classes = s.classes.length;
  if (s.studentCount > 0) {
    rows.push({
      label: `${s.studentCount} student ${s.studentCount === 1 ? "account" : "accounts"} created`,
      sub: classes > 0 ? `Across your ${classes} ${classes === 1 ? "class" : "classes"}` : null,
    });
  }
  const invited = s.teacherInvitationsSent;
  if (typeof invited === "number") {
    if (invited > 0) {
      rows.push({
        label: `${invited} teacher ${invited === 1 ? "invitation" : "invitations"} sent`,
        sub: "Each teacher gets a link to set their password",
      });
    }
  } else if (s.teacherCount > 0) {
    rows.push({
      label: `${s.teacherCount} teacher ${s.teacherCount === 1 ? "account" : "accounts"} created`,
      sub: null,
    });
  }
  if (typeof s.parentRequestsSent === "number" && s.parentRequestsSent > 0) {
    rows.push({
      label: "Parent consent requests sent",
      sub: "To the parent email on each student row",
    });
  }
  if (s.studentCount > 0) {
    rows.push({
      label: "Student sign-in details ready",
      sub: "Download or print them to hand out",
      signIn: true,
    });
  }
  return rows;
}

/** OB-05. */
function Active({
  school,
  activated,
  state,
}: {
  school: School | null;
  /** What activate returned in this visit, or null on any later one. */
  activated: OnboardingState | null;
  /** The school's onboarding read as it stands now. */
  state: OnboardingState;
}) {
  const happened = activated ? happenedRows(activated) : [];
  /*
   * L114 + S53: who didn't get theirs, named - on EVERY visit now. Since
   * 7dc7964 (live with e074d67, 3 Dec) a Resend that sends clears its entry
   * on the server: a teacher's invitation once it reports `sent`, a child's
   * parent request once any consent request for that child is queued. So the
   * stored list is true whenever it is read, and this page reads it afresh on
   * every visit and whenever it comes back into view. In the activation visit
   * it is what activate answered.
   */
  const failures = (activated ?? state).deliveryFailures ?? [];
  return (
    <>
      <h2 className="mt-1.5 text-[23px] font-semibold tracking-[-0.018em] text-nevo-near-black xl:text-[28px]">
        {school?.name ? `${school.name} is active` : "Your school is active"}
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-[1.55] text-nevo-near-black/68">
        Your payment is confirmed and your school is switched on.
        {happened.length > 0 ? " Here’s what just happened." : ""}
      </p>

      {happened.length > 0 ? (
        <>
          <h3 className="m-0 mt-7 mb-3 text-[13px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase">
            What just happened
          </h3>
          <ul className={cn(CARD, "m-0 list-none overflow-hidden p-0")}>
            {happened.map((row, i) => (
              <li
                key={row.label}
                className={cn(
                  "flex items-center gap-3.5 px-[18px] py-4",
                  i < happened.length - 1 && "border-b border-nevo-near-black/7",
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-7 flex-none items-center justify-center rounded-full bg-nevo-navy text-nevo-cream"
                >
                  <CheckIcon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-nevo-near-black">
                    {row.label}
                  </span>
                  {row.sub ? (
                    <span className="mt-0.5 block text-[12.5px] text-nevo-near-black/68">
                      {row.sub}
                    </span>
                  ) : null}
                </span>
                {row.signIn ? <SignInDetailsDownload /> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <DeliveryWarnings
        className="mt-3.5"
        teacherNames={failures.filter((f) => f.kind === "teacher_invitation").map((f) => f.name)}
        // A parent request's failure names the CHILD (its userId is the student).
        consentRequests={failures
          .filter((f) => f.kind === "parent_request")
          .map((f) => ({ studentId: f.userId, name: f.name }))}
      />

      {/*
        * THE SCHOOL CODE, when there is one. `School.code` is null for SSO
        * schools - which is every school's eventual case and no school's
        * current one, since design deferred provider sign-in - so the card is
        * absent rather than blank.
        */}
      {school?.code ? (
        <div className={cn(CARD, "mt-6 px-[26px] py-[22px]")}>
          <h3 className="m-0 text-[13px] font-semibold tracking-[0.05em] text-nevo-near-black/68 uppercase">
            Your school code
          </h3>
          <p className="m-0 mt-2 text-[28px] font-semibold tracking-[0.04em] text-nevo-near-black">
            {school.code}
          </p>
          <p className="m-0 mt-2 max-w-[56ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68">
            Now on your dashboard overview &ndash; share it so staff and
            students can join.
          </p>
        </div>
      ) : null}

      {/*
        * OB-05's paper consent form, from `GET /api/v1/consents/form`. It was
        * held while design's 24 Sep ruling - nothing paper ships until
        * counsel's sections return - stood. Counsel is deferred until the
        * console is complete (12 Oct), so the form ships with its legal
        * sections still marked as placeholder by the backend that renders it.
        */}
      <p className="m-0 mt-6 max-w-[64ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68">
        Some parents won&rsquo;t reply to the emailed request. You can download
        the paper consent form and collect it in person &ndash; the written
        route.
      </p>
      <ConsentFormDownload className="mt-2" label="Download the paper consent form" />

      <Link
        href="/admin"
        className="mt-7 inline-flex h-[48px] cursor-pointer items-center rounded-[10px] bg-nevo-navy px-6 text-[15px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110"
      >
        Go to your dashboard
      </Link>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    // From 1280 the roster sits in its own column: one row each, label left
    // and value right, as D24 OB-03's roster panel.
    <div className="xl:flex xl:items-baseline xl:justify-between xl:gap-4">
      <dt className="text-[12.5px] text-nevo-near-black/68">{label}</dt>
      <dd className="m-0 mt-0.5 text-[19px] font-semibold text-nevo-near-black xl:mt-0">
        {value}
      </dd>
    </div>
  );
}
