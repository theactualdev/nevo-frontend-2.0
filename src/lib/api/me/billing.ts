import { api } from "../client";

/**
 * /ME'S PLAN AND PAYMENTS (plan section B rows 21-23; backend e074d67,
 * `nevo/api/me_billing.py`). This first cut is the read the tiers page needs;
 * checkout, its status and the return page come with wave 2.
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
  /** Nothing renews by itself. */
  autoRenews: false;
  /** While present, the payment is still being confirmed - never invite a second one. */
  pendingPayment?: MePendingPayment;
  /** Shown until `POST /me/subscription/double-payment/seen`. */
  doublePayment?: MeDoublePayment;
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
};
