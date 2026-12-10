import type { MeSlice } from "./index";

/**
 * Your plan, checkout and the return page, per scenario. Filled as each
 * screen is built.
 *
 * `GET /me/subscription` AS THE BACKEND SEEDS IT at e074d67, with 0cc6e3a's `endedTier`
 * (`harness/states.py`, `nevo/api/me_billing.py`). The seed's days are
 * relative to the moment it runs; here they are fixed around 1 February 2027
 * 09:00 UTC, so a date reads the same in every run. Every empty key is left
 * out, as the server's `response_model_exclude_none` does: Free has no
 * `periodEnd`, a learner who never paid has no `endedAt`, and nothing waiting
 * has no `pendingPayment`.
 */

const NOW = Date.parse("2027-02-01T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
/** The seed's `starts` / `ends`, in days from now. */
const at = (days: number) => new Date(NOW + days * DAY).toISOString();

const free = { tier: "free", autoRenews: false };
const paid = (tier: string, ends: number, extra: Record<string, unknown> = {}) => ({
  tier,
  periodEnd: at(ends),
  autoRenews: false,
  ...extra,
});
/** The seed's reference for a scenario's `index`th purchase (`REFERENCE_PREFIX`). */
const ref = (scenario: string, index = 0) => `nevo-me-seed-${scenario.slice(0, 40)}-${index}`;
const confirming = (scenario: string, index = 0) => ({
  pendingPayment: { reference: ref(scenario, index), tier: "monthly_12" },
});

/**
 * `POST /me/checkout` refused, as the server answers once Paystack has said
 * the earlier payment is still pending (409 `payment_pending`) or was left on
 * a page that is still payable (409 `payment_abandoned`). NOT what the seeded
 * server itself answers: its guard needs Paystack's word, and Paystack cannot
 * speak to a seeded reference. Past the guard, `start_checkout` refuses a
 * seeded learner on the live key with 403 `synthetic_account_live_payments`
 * before Paystack is called or a row is written; on a test key the checkout
 * runs in Paystack's test mode. Neither takes real money - and still the
 * harness never presses Pay, and no scenario here answers 201.
 */
const stillConfirming = (scenario: string, index = 0) => ({
  "POST /api/v1/me/checkout": {
    __status: 409,
    body: { detail: { code: "payment_pending", reference: ref(scenario, index) } },
  },
});
const leftUnfinished = (scenario: string) => ({
  "POST /api/v1/me/checkout": {
    __status: 409,
    body: {
      detail: {
        code: "payment_abandoned",
        reference: ref(scenario),
        paymentUrl: pageOf(scenario),
      },
    },
  },
});

/**
 * `GET /me/checkout/{reference}` for one seeded payment, as the server reads
 * it (Paystack cannot speak to a seeded reference, so the seeded status holds).
 */
const statusOf = (scenario: string, index: number, body: Record<string, unknown>) => ({
  [`GET /api/v1/me/checkout/${ref(scenario, index)}`]: {
    reference: ref(scenario, index),
    tier: "monthly_12",
    ...body,
  },
});
const pageOf = (scenario: string) => `https://checkout.paystack.com/seed-${scenario.slice(0, 40)}-0`;

export const billingSlice: MeSlice = {
  "january-learner-nothing-yet": { "GET /api/v1/me/subscription": free },
  "free-partly-used": { "GET /api/v1/me/subscription": free },
  "free-exhausted": { "GET /api/v1/me/subscription": free },
  "standard-running": { "GET /api/v1/me/subscription": paid("monthly_12", 20) },
  "standard-exhausted": { "GET /api/v1/me/subscription": paid("monthly_12", 20) },
  "full-running": { "GET /api/v1/me/subscription": paid("monthly_25", 20) },
  "paid-allowance-unused": { "GET /api/v1/me/subscription": paid("monthly_12", 29.5) },
  // A checkout begun a minute ago / three hours ago, never settled: both are
  // still pending to the server, so both read as being confirmed.
  "taking-payment": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("taking-payment") },
    ...stillConfirming("taking-payment"),
  },
  "checkout-left-unfinished": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("checkout-left-unfinished") },
    ...stillConfirming("checkout-left-unfinished"),
  },
  "payment-confirming": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("payment-confirming") },
    ...stillConfirming("payment-confirming"),
    ...statusOf("payment-confirming", 0, { status: "pending" }),
  },
  "return-from-paystack-confirming": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("return-from-paystack-confirming") },
    ...stillConfirming("return-from-paystack-confirming"),
    ...statusOf("return-from-paystack-confirming", 0, { status: "pending" }),
  },
  "return-from-paystack-abandoned": {
    "GET /api/v1/me/subscription": free,
    ...leftUnfinished("return-from-paystack-abandoned"),
    ...statusOf("return-from-paystack-abandoned", 0, {
      status: "abandoned",
      paymentUrl: pageOf("return-from-paystack-abandoned"),
    }),
  },
  "return-from-paystack-failed": {
    "GET /api/v1/me/subscription": free,
    ...statusOf("return-from-paystack-failed", 0, { status: "failed" }),
  },
  "return-from-paystack-paid": {
    "GET /api/v1/me/subscription": paid("monthly_12", 30),
    ...statusOf("return-from-paystack-paid", 0, {
      status: "success",
      periodEnd: at(30),
      paidTwice: false,
    }),
  },
  // Left two days ago; the late payment lands later (an interaction).
  "late-payment-from-old-checkout": {
    "GET /api/v1/me/subscription": free,
    ...leftUnfinished("late-payment-from-old-checkout"),
    ...statusOf("late-payment-from-old-checkout", 0, {
      status: "abandoned",
      paymentUrl: pageOf("late-payment-from-old-checkout"),
    }),
  },
  "exhausted-while-payment-confirming": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("exhausted-while-payment-confirming") },
    ...stillConfirming("exhausted-while-payment-confirming"),
  },
  "renewal-first-reminder-due": { "GET /api/v1/me/subscription": paid("monthly_12", 6.5) },
  // The running month is purchase 0; the renewal confirming is purchase 1.
  "confirming-while-renewal-due": {
    "GET /api/v1/me/subscription": paid("monthly_12", 6.5, confirming("confirming-while-renewal-due", 1)),
    ...stillConfirming("confirming-while-renewal-due", 1),
  },
  // The month ran out a couple of hours ago; the lapse email is due. Both
  // lapses seed a monthly_12 month, which `endedTier` names (ME-K16, 0cc6e3a).
  "renewal-lapse-notice-due": {
    "GET /api/v1/me/subscription": { ...free, endedAt: at(-0.1), endedTier: "monthly_12" },
  },
  "lapsed-to-free": {
    "GET /api/v1/me/subscription": { ...free, endedAt: at(-10), endedTier: "monthly_12" },
  },
  // Both months kept: access runs to the end of the second.
  "paid-twice-through-abandoned-page": {
    "GET /api/v1/me/subscription": paid("monthly_12", 60, {
      doublePayment: {
        references: [
          ref("paid-twice-through-abandoned-page", 0),
          ref("paid-twice-through-abandoned-page", 1),
        ],
        tier: "monthly_12",
        periodEnd: at(60),
      },
    }),
    // The second payment, the one made on the abandoned page.
    ...statusOf("paid-twice-through-abandoned-page", 1, {
      status: "success",
      periodEnd: at(60),
      paidTwice: true,
    }),
  },
};
