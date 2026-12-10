"use client";

import Link from "next/link";
import { ME_PLAN_COPY } from "@/components/me/billing/MePlan";
import { lagosDate } from "@/lib/dates";
import type { RefusalUpgrade, RefusalUsage, UploadRefusal } from "@/lib/api/me/library";
import { naira, tierNameOf, tierOf, type MeTiers } from "@/lib/api/me/tiers";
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
 * `guardianContact`, and the next tier's name, the price and the days of
 * history from `GET /me/tiers`. Where a blank has nothing to fill it, the
 * panel is not drawn (rule 5) - never "They reset on Invalid Date", and
 * never "We sent  a page".
 *
 * - The reset date is LAGOS's day (`lagosDate`): the server counts in Lagos.
 * - The locked-progress words are the frame's, which add "bringing concepts
 *   back when they are ready" to the 24 Nov sheet (ME-R2 asks Lydia to
 *   confirm the frame wins, as her 19 Oct ruling has it).
 * - "25" on the top tier, and "₦2,499" and "90 days" on locked progress, are
 *   filled from the server's own figures (the last the unlocking tier's
 *   `historyDays`, ME-K29), which read the same today and stay true if they
 *   change (ME-R5).
 * - The next tier's name, on the allowance panel, is the server's own for the
 *   key `upgradeTo` gives (the Hub, 10 Dec): the refusal carries a key and
 *   no name, so the upload screen reads `GET /me/tiers` for it. Where that
 *   read fails or the key is not in it, the panel is drawn reduced (the Hub,
 *   10 Dec 18:05Z): the first two sentences and "See the tiers", never the
 *   third - no bare key, and no name or words of ours. A panel that names
 *   no tier beats a refused upload that shows nothing at all.
 * - OUT OF LESSONS WHILE A PAYMENT CONFIRMS (M15, ME-C9): frame 56's own
 *   heading and body, the same words Your plan draws (`ME_PLAN_COPY`), and
 *   Lydia's action, "Back to my lessons". The server offers nothing to buy,
 *   so nothing here invites a second payment.
 * - A consent refusal with nobody named draws nothing: "We sent  a page" is
 *   untrue.
 */

export type LimitPanelProps =
  | {
      kind: "allowance";
      usage: RefusalUsage;
      upgradeTo: RefusalUpgrade;
      /**
       * What the server calls the next tier (`GET /me/tiers`), or null where
       * that read failed or does not hold the key: then the panel is drawn
       * without its third sentence.
       */
      next: string | null;
    }
  | { kind: "top"; usage: RefusalUsage }
  | { kind: "consent"; guardianContact: string; onResend: () => void }
  | { kind: "progress"; priceNaira: number; historyDays: number }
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

/**
 * Frame 57's first two sentences on a used allowance, both panels' - or null
 * where the count or the reset day cannot be read, and then no panel at all.
 */
function usedLine(usage: RefusalUsage): string | null {
  const resets = lagosDate(usage.resetsAt);
  if (!resets || !isCount(usage.allowance)) return null;
  return `You have used all ${usage.allowance} of your lessons for this month. They reset on ${resets}.`;
}

/** The panel's sentence, or null when the server left a blank unfilled. */
export function limitLine(props: LimitPanelProps): string | null {
  switch (props.kind) {
    case "allowance": {
      const used = usedLine(props.usage);
      if (!used) return null;
      // The third sentence only where the server named the next tier and its
      // count; otherwise the first two stand alone, still true (the Hub, 10 Dec).
      const next = props.next?.trim();
      if (!next || !isCount(props.upgradeTo.lessonsPerMonth)) return used;
      return (
        `${used} If you need more before then, ${next} gives you ` +
        `${props.upgradeTo.lessonsPerMonth} lessons a month.`
      );
    }
    case "top": {
      const used = usedLine(props.usage);
      if (!used) return null;
      return (
        `${used} If you need more than ${props.usage.allowance} a month, ` +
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
      // Plural, as the frame's sentence is: "the last 1 days" is not drawn.
      if (!price || !isCount(props.historyDays) || props.historyDays < 2) return null;
      return (
        "Nevo is already following how your mastery is building across every concept " +
        "you have worked on, and bringing concepts back when they are ready. " +
        `The ${price} tier shows you the picture: which of the three levels you have ` +
        `reached on each concept, and how it has moved over the last ${props.historyDays} days.`
      );
    }
    case "confirming":
      return ME_PLAN_COPY.pending;
  }
}

/**
 * Which panel an upload refusal draws, from its code and offer - never from
 * the 403 alone. Null where no panel says the true thing yet. `tiers` is
 * `GET /me/tiers`, read for an upgrade offer only (`refusalNamesTier`), or
 * null where it could not be.
 */
export function limitPanelFor(
  refusal: UploadRefusal,
  onResend: () => void,
  tiers: MeTiers | null = null,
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
    const next = tierNameOf(tierOf(tiers, refusal.upgradeTo.tier));
    return { kind: "allowance", usage: refusal.usage, upgradeTo: refusal.upgradeTo, next };
  }
  if (refusal.offer === "contact") return { kind: "top", usage: refusal.usage };
  return null;
}

/** Whether a refusal's panel names a tier, and so waits for `GET /me/tiers`. */
export function refusalNamesTier(refusal: UploadRefusal): boolean {
  return (
    refusal.code === "upload_allowance_exhausted" &&
    refusal.offer === "upgrade" &&
    !!refusal.upgradeTo &&
    !!refusal.usage
  );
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
