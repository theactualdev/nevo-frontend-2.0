"use client";

import Link from "next/link";
import { ME_PLAN_COPY } from "@/components/me/billing/MePlan";
import { lagosDate } from "@/lib/dates";
import type { RefusalUpgrade, RefusalUsage, UploadRefusal } from "@/lib/api/me/library";
import { naira, tierName } from "@/lib/api/me/tiers";
import { cn } from "@/lib/utils";

/**
 * FRAME 57: four places where Nevo cannot do the thing yet, and a fifth
 * Lydia added on 8 Dec (M15).
 *
 * Every one is a rule, not a fault, so every one is drawn the same way: a
 * violet-tinted panel inside the surface, with one route onward - pressable,
 * never disabled, never red, never a modal. Upload, Progress and Tiers each
 * render it where the rule applies.
 *
 * THE WORDS ARE FRAME 57'S, VERBATIM, with each blank filled from what the
 * server sent: the allowance and its reset date from the refusal's `usage`,
 * the next tier from `upgradeTo`, the guardian's address from
 * `guardianContact`, and the price from `GET /me/tiers`. Where a blank has
 * nothing to fill it, the panel is not drawn (rule 5) - never "They reset on
 * Invalid Date", and never "We sent  a page".
 *
 * - The reset date is LAGOS's day (`lagosDate`): the server counts in Lagos.
 * - The locked-progress words are the frame's, which add "bringing concepts
 *   back when they are ready" to the 24 Nov sheet (ME-R2 asks Lydia to
 *   confirm the frame wins, as her 19 Oct ruling has it).
 * - "25" on the top tier and "₦2,499" on locked progress are filled from the
 *   server's own figures, which read the same today and stay true if they
 *   change (ME-R5).
 * - OUT OF LESSONS WHILE A PAYMENT CONFIRMS (M15, ME-C9): frame 56's own
 *   heading and body, the same words Your plan draws (`ME_PLAN_COPY`), and
 *   Lydia's action, "Back to my lessons". The server offers nothing to buy,
 *   so nothing here invites a second payment.
 * - A consent refusal with nobody named draws nothing: "We sent  a page" is
 *   untrue.
 */

export type LimitPanelProps =
  | { kind: "allowance"; usage: RefusalUsage; upgradeTo: RefusalUpgrade }
  | { kind: "top"; usage: RefusalUsage }
  | { kind: "consent"; guardianContact: string; onResend: () => void }
  | { kind: "progress"; priceNaira: number }
  | { kind: "confirming" };

export const LIMIT_ACTIONS = {
  allowance: "See the tiers",
  top: "Get in touch",
  consent: "Send it again",
  progress: "See what's included",
  confirming: "Back to my lessons",
} as const;

const ROUTE_ONWARD = {
  allowance: "/me/tiers",
  top: "/me/enquiry",
  progress: "/me/tiers",
  confirming: "/me/lessons",
} as const;

/** A count of lessons the server sent: a whole number, never a blank or a fraction. */
const isCount = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0;

/** The panel's sentence, or null when the server left a blank unfilled. */
export function limitLine(props: LimitPanelProps): string | null {
  switch (props.kind) {
    case "allowance": {
      const resets = lagosDate(props.usage.resetsAt);
      const next = tierName(props.upgradeTo.tier);
      if (!resets || !next) return null;
      if (!isCount(props.usage.allowance) || !isCount(props.upgradeTo.lessonsPerMonth)) return null;
      return (
        `You have used all ${props.usage.allowance} of your lessons for this month. ` +
        `They reset on ${resets}. If you need more before then, ${next} gives you ` +
        `${props.upgradeTo.lessonsPerMonth} lessons a month.`
      );
    }
    case "top": {
      const resets = lagosDate(props.usage.resetsAt);
      if (!resets || !isCount(props.usage.allowance)) return null;
      return (
        `You have used all ${props.usage.allowance} of your lessons for this month. ` +
        `They reset on ${resets}. If you need more than ${props.usage.allowance} a month, ` +
        "tell us what you are working on and we will find a way."
      );
    }
    case "consent":
      if (!props.guardianContact.trim()) return null;
      return (
        "Uploading opens once your guardian agrees. " +
        `We sent ${props.guardianContact} a page to read, and you can send it again from here.`
      );
    case "progress": {
      const price = naira(props.priceNaira);
      if (!price) return null;
      return (
        "Nevo is already following how your mastery is building across every concept " +
        "you have worked on, and bringing concepts back when they are ready. " +
        `The ${price} tier shows you the picture: which of the three levels you have ` +
        "reached on each concept, and how it has moved over the last 90 days."
      );
    }
    case "confirming":
      return ME_PLAN_COPY.pending;
  }
}

/**
 * Which panel an upload refusal draws, from its code and offer - never from
 * the 403 alone. Null where no panel says the true thing yet.
 */
export function limitPanelFor(
  refusal: UploadRefusal,
  onResend: () => void,
): LimitPanelProps | null {
  if (refusal.code === "upload_consent_required") {
    return refusal.guardianContact
      ? { kind: "consent", guardianContact: refusal.guardianContact, onResend }
      : null;
  }
  if (refusal.code !== "upload_allowance_exhausted") return null;
  // Nothing on this panel needs the usage: it says no number.
  if (refusal.offer === "payment_confirming") return { kind: "confirming" };
  if (!refusal.usage) return null;
  if (refusal.offer === "upgrade" && refusal.upgradeTo) {
    return { kind: "allowance", usage: refusal.usage, upgradeTo: refusal.upgradeTo };
  }
  if (refusal.offer === "contact") return { kind: "top", usage: refusal.usage };
  return null;
}

const PRESS =
  "cursor-pointer transition-[transform,scale,filter] duration-150 ease-out hover:brightness-[0.985] active:scale-[0.99] motion-reduce:transition-none";

const BUTTON =
  "mt-5 inline-flex h-12 items-center rounded-[10px] bg-nevo-navy px-[22px] text-[15.5px] font-medium text-nevo-cream";

export function LimitPanel(props: LimitPanelProps & { className?: string }) {
  const line = limitLine(props);
  if (!line) return null;
  const { kind, className } = props;
  return (
    <div
      data-limit-panel={kind}
      className={cn(
        "flex w-full flex-col items-start rounded-[10px] bg-nevo-violet/14 px-[18px] pt-[18px] pb-5 md:px-6 md:pt-[22px] md:pb-6",
        kind === "progress" ? "max-w-[520px]" : "max-w-[460px]",
        className,
      )}
    >
      {kind === "confirming" && (
        <h2 className="mt-0 mb-2.5 text-[17px] leading-[normal] font-semibold tracking-[-0.008em] text-pretty text-nevo-near-black md:text-[18px]">
          {ME_PLAN_COPY.pendingHeading}
        </h2>
      )}
      <p className="m-0 text-[16px] leading-[1.68] text-pretty text-nevo-violet-text md:text-[17px] xl:text-[18px]">
        {line}
      </p>
      {props.kind === "consent" ? (
        <button type="button" onClick={props.onResend} className={cn(BUTTON, PRESS)}>
          {LIMIT_ACTIONS.consent}
        </button>
      ) : (
        <Link href={ROUTE_ONWARD[props.kind]} className={cn(BUTTON, PRESS)}>
          {LIMIT_ACTIONS[props.kind]}
        </Link>
      )}
    </div>
  );
}
