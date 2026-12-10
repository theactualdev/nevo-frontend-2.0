import { ApiError, api, apiErrorCode } from "../client";

/**
 * /ME'S PLAN AND PAYMENTS (plan section B rows 21-23; backend e074d67,
 * `nevo/api/me_billing.py`): the plan, checkout and one payment's status.
 * Paystack is on a LIVE key: nothing in this app, its tests or its harness
 * ever completes a payment.
 *
 * Dates are ISO strings as the server sends them. Anything shown to a learner
 * is a Lagos date ("1 March"), never the viewer's own zone: renewal times sit
 * at 23:00 UTC, which a local zone can print as the wrong day.
 */

/**
 * A tier's key, as the server names it: `free`, `monthly_12`, `monthly_25`
 * today. Kept a string because the server owns the list - an unknown key is
 * rendered as nothing rather than guessed at.
 */
export type MeTierKey = string;

/** A payment Paystack has not confirmed yet (`MePendingPayment`). */
export interface MePendingPayment {
  reference: string;
  tier: MeTierKey;
}

/** Two payments for one intention both went through (`MeDoublePayment`). */
export interface MeDoublePayment {
  /** The first payment, then the second. */
  references: string[];
  tier: MeTierKey;
  /** When paid access ends now, both months included. */
  periodEnd?: string;
}

/**
 * `MeSubscriptionResponse` (`GET /me/subscription`). The server omits what
 * does not apply (`response_model_exclude_none`), so every optional field is
 * ABSENT, never null, when there is nothing to say.
 */
export interface MeSubscription {
  tier: MeTierKey;
  /** When paid access ends, renewals already bought included. Absent on free. */
  periodEnd?: string;
  renewalReminderSentAt?: string;
  /** Back on free after a paid month ran out: when it ended. */
  endedAt?: string;
  /**
   * The tier of that last month (monthly_12 or monthly_25), with `endedAt`
   * and never without it, so "Buy another month" goes straight back to it
   * (ME-K16, live 0cc6e3a). Absent from a server before then.
   */
  endedTier?: MeTierKey;
  /** Nothing renews by itself. */
  autoRenews: false;
  /** While present, the payment is still being confirmed - never invite a second one. */
  pendingPayment?: MePendingPayment;
  /** Shown until `POST /me/subscription/double-payment/seen`. */
  doublePayment?: MeDoublePayment;
}

/** `MeCheckoutResponse` (201): Paystack's page, and the reference to come back with. */
export interface MeCheckoutStarted {
  authorizationUrl: string;
  reference: string;
}

/**
 * Where one of the learner's own payments stands (`MeCheckoutStatusResponse`).
 * pending: the money may have left and Paystack has not confirmed it - never
 * invite a second payment. abandoned: left on Paystack's page unpaid, still
 * payable. success: the month is granted. failed: it genuinely did not go
 * through. None is final: a late payment still lands.
 */
export interface MeCheckoutStatus {
  reference: string;
  tier: MeTierKey;
  status: "pending" | "abandoned" | "success" | "failed";
  /**
   * On success: when the month this payment bought starts. Later than now
   * when it is queued behind a month already running, as every paid month
   * is since 0fdbda0 (ME-K17, Lydia's M11). Absent from a server before then.
   */
  periodStart?: string;
  /** On success: when the month this payment bought ends. */
  periodEnd?: string;
  /** On abandoned, for checkouts begun from 28 Nov: Paystack's page, to finish it. */
  paymentUrl?: string;
  /** On success: this payment and another for the same month both went through. */
  paidTwice?: boolean;
}

/**
 * Why `POST /me/checkout` did not start one, read off its 409 / 503 / 502.
 * `payment_pending` carries the payment being confirmed; `payment_abandoned`
 * the unfinished one and its page. Null for anything that is not a refusal
 * with a code.
 */
export interface MeCheckoutRefusal {
  status: number;
  code: string;
  reference?: string;
  paymentUrl?: string;
}

export function checkoutRefusal(error: unknown): MeCheckoutRefusal | null {
  if (!(error instanceof ApiError)) return null;
  const code = apiErrorCode(error.detail);
  if (!code) return null;
  const inner = (error.detail as { detail: Record<string, unknown> }).detail;
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  return {
    status: error.status,
    code,
    reference: text(inner.reference),
    paymentUrl: text(inner.paymentUrl),
  };
}

export const meBillingApi = {
  /**
   * The learner's plan as it stands. The server asks Paystack about any
   * waiting payment first, so a payment confirmed a moment ago is already
   * reflected in `tier`.
   */
  subscription: () => api.get<MeSubscription>("/api/v1/me/subscription"),

  /**
   * The learner has read that both payments came through: the two-months
   * notice is not shown again. 204, and idempotent.
   */
  doublePaymentSeen: () =>
    api
      .post<unknown>("/api/v1/me/subscription/double-payment/seen")
      .then(() => undefined),

  /**
   * Start a payment for a month of `tier`. Without `payAgain` the server
   * refuses while one is being confirmed (409 `payment_pending`) or one was
   * left unfinished on a page that is still payable (409
   * `payment_abandoned`), so the learner is asked before paying twice.
   * Nothing is granted here: only Paystack's webhook grants a month.
   */
  checkout: (tier: MeTierKey, payAgain = false) =>
    api.post<MeCheckoutStarted>("/api/v1/me/checkout", { tier, payAgain }),

  /** One of the learner's own payments; 404 for anyone else's reference. */
  checkoutStatus: (reference: string) =>
    api.get<MeCheckoutStatus>(`/api/v1/me/checkout/${encodeURIComponent(reference)}`),
};
