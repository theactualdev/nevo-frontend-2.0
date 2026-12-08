"use client";

import { useEffect, useRef, useState } from "react";
import { billingApi, type PlanOption, type PricingPlan } from "@/lib/api/billing";
import { feedbackApi } from "@/lib/api/feedback";
import { formatMoney, formatVatRate } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CheckIcon } from "../Roster/primitives";
import { failureKind } from "../NoAccess";
import { ReadFailed } from "../ReadFailed";
import { WINDOW } from "./CostSheet";

/**
 * D11d's plan choice - "D11d wins. The plan choice exists. There are two: the
 * annual partnership and the per-term plan." (Lydia, 7 Oct.)
 *
 * WHAT IS SHOWN IS WHAT THE SERVER SENDS (`GET /api/billing/plan-options`):
 * each plan's name, its published per-student rate and period, and what its
 * access window covers. VAT is the school's own rate, through `formatVatRate`.
 * D11d's "Saves ₦15,000 per student compared to paying per term" would be our
 * subtraction, so it is not drawn. Its "Recommended" / "Flexible" tags, its
 * "Plan changes take effect ..." line and its "Your cost on this plan" box
 * are drawn as the server sends them (S33, backend b9142de) - every figure in
 * the box is the server's own, none of ours - and not at all where it sends
 * none.
 *
 * PUBLISHED RATES, SAID SO. A founding-partner school pays its own rate, which
 * the cost sheet above shows; the line under the heading keeps the two apart.
 *
 * SWITCHING IS A REQUEST, NOT A SWITCH. Backend confirms a change "through the
 * relationship manager" and has no self-service route, on purpose - SCRUM-98:
 * "Nothing commercial is self-service". D11d's "Switch to this plan" would
 * promise an action this screen cannot take, so the control says what pressing
 * it does: it asks. Same route as "Request another account".
 *
 * ITS OWN READ AND ITS OWN FAILURE. A plan list that could not be read costs
 * this section, never the billing page above it - and SAYS so (backlog 107):
 * it used to hide the section, so a school could not tell "no plans to show"
 * from "couldn't ask". A refusal (403) is still absent: there is nothing this
 * admin could do with the plans.
 */

type Asked = "idle" | "sending" | "sent" | "failed";

export function PlanOptions({
  current,
  vatRate,
}: {
  current: PricingPlan;
  vatRate: string | null | undefined;
}) {
  const [plans, setPlans] = useState<PlanOption[] | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  /** Bumped by Try again, to read the plans again. */
  const [attempt, setAttempt] = useState(0);
  const [asked, setAsked] = useState<Asked>("idle");
  /*
   * GONE MEANS GONE. An answer that lands after this section has left the
   * page sets nothing. Without this, a plan list (or a request's outcome)
   * arriving late set state on an unmounted section - harmless in a browser,
   * but in the test run it landed after jsdom was torn down and failed other
   * lanes' CI with "window is not defined" (10 Nov).
   */
  const here = useRef(false);

  useEffect(() => {
    here.current = true;
    billingApi
      .planOptions()
      .then((rows) => {
        if (!here.current) return;
        setPlans(Array.isArray(rows) ? rows : []);
        setReadFailed(false);
      })
      .catch((err: unknown) => {
        if (!here.current) return;
        setPlans([]);
        setReadFailed(failureKind(err) === "failed");
      });
    return () => {
      here.current = false;
    };
  }, [attempt]);

  if (readFailed) {
    return (
      <section aria-labelledby="plans-heading" className="mt-10">
        <h2
          id="plans-heading"
          className="text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase"
        >
          Your plan
        </h2>
        <ReadFailed
          className="mt-2"
          what="Nevo's plans"
          onRetry={() => {
            setReadFailed(false);
            setPlans(null);
            setAttempt((a) => a + 1);
          }}
        />
      </section>
    );
  }

  if (!plans || plans.length === 0) return null;

  const vat = formatVatRate(vatRate);
  /* D11d's line under the cards, where a switch is offered and the server says when it applies. */
  const takesEffect = plans.find((p) => p.plan !== current && p.takesEffect?.trim())?.takesEffect?.trim() ?? null;
  /* D11d's "Your cost on this plan", for the plan the school is on: the server's own sheet. */
  const mine = plans.find((p) => p.plan === current);
  const cost = mine?.schoolCost ?? null;

  const ask = (plan: PlanOption) => {
    if (asked === "sending" || asked === "sent") return;
    setAsked("sending");
    feedbackApi
      .submit({
        type: "plan_change",
        note: `Requesting a switch to the ${plan.name} plan.`,
        context: "/admin/billing",
      })
      .then(() => {
        if (here.current) setAsked("sent");
      })
      .catch(() => {
        if (here.current) setAsked("failed");
      });
  };

  return (
    <section aria-labelledby="plans-heading" className="mt-10">
      <h2
        id="plans-heading"
        className="text-[13.5px] font-semibold tracking-[0.04em] text-nevo-near-black/68 uppercase"
      >
        Your plan
      </h2>
      <p className="mt-1.5 max-w-[62ch] text-[13.5px] leading-[1.55] text-nevo-near-black/68">
        Nevo&rsquo;s published rates. What your school pays is in your cost above.
      </p>
      <div className="mt-3 grid gap-3.5 md:grid-cols-2">
        {plans.map((plan) => {
          const isCurrent = plan.plan === current;
          return (
            <div
              key={plan.plan}
              className={cn(
                "flex flex-col rounded-xl bg-nevo-cream-elevated px-6 py-[22px] shadow-[0_2px_8px_rgba(0,0,0,0.06)]",
                isCurrent && "ring-2 ring-nevo-navy/70",
              )}
            >
              {plan.label ? (
                <span className="mb-3 inline-flex h-6 w-fit items-center rounded-full bg-nevo-violet/28 px-3 text-[10.5px] font-bold tracking-[0.16em] text-nevo-navy uppercase">
                  {plan.label}
                </span>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <h3 className="m-0 text-[16px] font-semibold text-nevo-near-black">{plan.name}</h3>
                {isCurrent ? (
                  <span className="rounded-full bg-nevo-navy/12 px-3 py-1 text-[12px] font-semibold text-nevo-navy">
                    Your current plan
                  </span>
                ) : null}
              </div>
              <p className="m-0 mt-3 text-[26px] leading-none font-semibold text-nevo-near-black tabular-nums">
                {formatMoney(plan.perStudentRate, plan.currency)}
              </p>
              <p className="m-0 mt-1.5 text-[13px] text-nevo-near-black/68">
                {`per student / ${plan.billingPeriod}`}
                {vat ? ` · plus VAT at ${vat}` : " · plus VAT"}
              </p>
              <p className="m-0 mt-3 text-[13.5px] leading-[1.55] text-nevo-near-black/68">
                {WINDOW[plan.accessWindow]}
              </p>
              {!isCurrent ? (
                <div className="mt-auto pt-4">
                  {/*
                    * L146 (Lydia, 8 Dec): there is no billing team and no
                    * queue - the ask goes as a feedback note. So the line
                    * after asking is hers, and "Switching is arranged with
                    * our billing team" went with it, under her 4 Nov rule
                    * (an untrue line goes, siblings included). The button
                    * already says it's an ask.
                    */}
                  {asked === "sent" ? (
                    <p
                      role="status"
                      className="m-0 flex items-center gap-2 text-[13.5px] font-semibold text-nevo-navy"
                    >
                      <span className="flex size-[20px] flex-none items-center justify-center rounded-full bg-nevo-navy text-nevo-cream">
                        <CheckIcon size={11} />
                      </span>
                      Asked. We have your request.
                    </p>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => ask(plan)}
                        disabled={asked === "sending"}
                        className="h-[42px] cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/30 px-4 text-[13.5px] font-semibold text-nevo-navy transition-colors hover:bg-nevo-navy/[0.05] disabled:cursor-wait disabled:opacity-55"
                      >
                        {asked === "sending" ? "Asking…" : `Ask to switch to ${plan.name}`}
                      </button>
                      {asked === "failed" ? (
                        <p className="m-0 mt-2 text-[13px] text-nevo-near-black/68">
                          That didn&rsquo;t send. Nothing has changed - try again in a moment.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {takesEffect ? (
        <p className="m-0 mt-4 text-[13px] text-nevo-near-black/68">{takesEffect}</p>
      ) : null}
      {mine && cost ? (
        <div className="mt-6 rounded-xl bg-[#ede8dc] px-[22px] py-[18px]">
          <div className="text-[11px] font-bold tracking-[0.2em] text-nevo-violet-text uppercase">
            {`Your cost on this plan · ${mine.name}`}
          </div>
          {/* The frame's sum, every figure the server's: count, rate, total
              before VAT, the VAT, and the total. "students", not the frame's
              "active students": the count is everyone billed (082). */}
          <p className="m-0 mt-2 text-[15px] leading-[1.5] font-medium text-nevo-near-black tabular-nums">
            {`${cost.studentCount} ${cost.studentCount === 1 ? "student" : "students"} × ${formatMoney(cost.perStudentRate, cost.currency)} = ${formatMoney(cost.totalBeforeVat, cost.currency)} + VAT (${formatMoney(cost.vatAmount, cost.currency)}) = ${formatMoney(cost.totalWithVat, cost.currency)} / ${mine.billingPeriod}`}
          </p>
        </div>
      ) : null}
    </section>
  );
}
