import type { MeSlice } from "./index";

/**
 * Your plan, checkout and the return page, per scenario. Filled as each
 * screen is built.
 *
 * `GET /me/subscription` AS THE BACKEND SEEDS IT at e074d67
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
const confirming = (scenario: string) => ({
  pendingPayment: { reference: `seed-${scenario}`, tier: "monthly_12" },
});

export const billingSlice: MeSlice = {
  "january-learner-nothing-yet": { "GET /api/v1/me/subscription": free },
  "free-partly-used": { "GET /api/v1/me/subscription": free },
  "free-exhausted": { "GET /api/v1/me/subscription": free },
  "standard-running": { "GET /api/v1/me/subscription": paid("monthly_12", 20) },
  "standard-exhausted": { "GET /api/v1/me/subscription": paid("monthly_12", 20) },
  "full-running": { "GET /api/v1/me/subscription": paid("monthly_25", 20) },
  "paid-allowance-unused": { "GET /api/v1/me/subscription": paid("monthly_12", 29.5) },
  "payment-confirming": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("payment-confirming") },
  },
  "exhausted-while-payment-confirming": {
    "GET /api/v1/me/subscription": { ...free, ...confirming("exhausted-while-payment-confirming") },
  },
  "renewal-first-reminder-due": { "GET /api/v1/me/subscription": paid("monthly_12", 6.5) },
  "confirming-while-renewal-due": {
    "GET /api/v1/me/subscription": paid("monthly_12", 6.5, confirming("confirming-while-renewal-due")),
  },
  "lapsed-to-free": {
    "GET /api/v1/me/subscription": { ...free, endedAt: at(-10) },
  },
  // Both months kept: access runs to the end of the second.
  "paid-twice-through-abandoned-page": {
    "GET /api/v1/me/subscription": paid("monthly_12", 60, {
      doublePayment: {
        references: [
          "seed-paid-twice-through-abandoned-page-1",
          "seed-paid-twice-through-abandoned-page-2",
        ],
        tier: "monthly_12",
        periodEnd: at(60),
      },
    }),
  },
};
