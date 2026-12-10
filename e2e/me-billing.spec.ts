import { expect, test, type Page, type Response } from "@playwright/test";
import { ME_CHECKOUT_COPY } from "../src/components/me/billing/MeCheckout";
import { ME_CHECKOUT_RETURN_COPY } from "../src/components/me/billing/MeCheckoutReturn";
import { ME_PLAN_COPY, ME_PLAN_TWO_MONTHS } from "../src/components/me/billing/MePlan";
import type { MeCheckoutStatus, MeSubscription } from "../src/lib/api/me/billing";
import type { MeUsage } from "../src/lib/api/me/library";
import { naira, tierNameOf, tierOf, type MeTiers } from "../src/lib/api/me/tiers";
import { lagosDate } from "../src/lib/dates";
import { scenarioAccount, signInAs } from "./me/session";

/**
 * /ME'S MONTH AND ITS PAYMENTS, SIGNED IN AS SEEDED SCENARIOS (plan section
 * E, rows 5 and 7): Your plan, checkout as far as the choosing step, and the
 * page Paystack sends a learner back to.
 *
 * READ, NEVER PAY. Paystack is on its live key. Nothing here presses Pay,
 * Finish this payment or Got it, or sends `POST /me/checkout`. Each test
 * refuses all three at the network as well, so a wrong click fails the test
 * and never reaches the server.
 *
 * AS LITTLE PAYSTACK TRAFFIC AS THE CHECK NEEDS (Hub, 5 Dec). The server asks
 * Paystack about each pending or abandoned payment on every read of the
 * subscription or of a payment - for a seeded reference Paystack answers "not
 * found" and the server writes nothing (`_ask_paystack`, e074d67), but it is
 * live-key traffic about references Paystack never issued. So:
 *  - this file never reads the API itself: what each page is checked against
 *    is the answer the page itself was given, taken off the wire;
 *  - each page is read once - the first state it draws is asserted, then the
 *    test moves on, long before the ten-second re-reads of a payment still
 *    being confirmed;
 *  - no retries.
 *
 * THE SERVER SAYS WHAT IS TRUE NOW. A seed's dates count from when it was
 * seeded, so `renewal-first-reminder-due` is a lapsed month a week later.
 * Your plan is checked against the subscription it was sent, and when that
 * is no longer what the seed meant, a note says so by scenario name, for a
 * re-seed (ME-K14). Payment states have no clock and are asserted as seeded.
 *
 * Dates are checked in Lagos time on a device set far from Lagos, so a date
 * drawn in the device's own zone shows as wrong on most days of the month.
 *
 * Each scenario account here is signed in by THIS file only. A sign-in
 * replaces the account's previous session, and the teacher lane's suite owns
 * every other row. Tests run in order, one at a time, and one failing does
 * not skip the rest: each signs in as its own scenario.
 */

const LIVE = { timeout: 25_000 };

// A sign-in and two pages against the live API: more than the config's 30s allows for.
test.describe.configure({ mode: "default", retries: 0, timeout: 60_000 });
// UTC+14: a device-zone date differs from Lagos's whenever UTC is 10:00-23:00.
test.use({ timezoneId: "Pacific/Kiritimati" });

/** What the seed meant for the month (`states.py`, e074d67). */
type Month = "free" | "running" | "lapsed" | "confirming";

/** Row 5: plan, usage and dates. */
const ROW_5: readonly [scenario: string, seeded: Month][] = [
  ["free-partly-used", "free"],
  ["standard-running", "running"],
  ["full-running", "running"],
  ["renewal-first-reminder-due", "running"],
  ["renewal-lapse-notice-due", "lapsed"],
  ["lapsed-to-free", "lapsed"],
];

/**
 * Row 7: the payment scenarios. `index` is the seeded purchase Paystack would
 * send the learner back with; null when the return page is opened bare and
 * finds the payment being confirmed itself, from the subscription.
 */
const ROW_7: readonly {
  scenario: string;
  index: number | null;
  status: MeCheckoutStatus["status"];
}[] = [
  { scenario: "taking-payment", index: null, status: "pending" },
  { scenario: "checkout-left-unfinished", index: null, status: "pending" },
  { scenario: "payment-confirming", index: 0, status: "pending" },
  { scenario: "return-from-paystack-confirming", index: 0, status: "pending" },
  { scenario: "return-from-paystack-abandoned", index: 0, status: "abandoned" },
  { scenario: "return-from-paystack-failed", index: 0, status: "failed" },
  { scenario: "return-from-paystack-paid", index: 0, status: "success" },
  { scenario: "late-payment-from-old-checkout", index: 0, status: "abandoned" },
  { scenario: "paid-twice-through-abandoned-page", index: 1, status: "success" },
];

/** The seed's reference for a scenario's purchase (`harness/seed.py`, e074d67). */
const seededReference = (scenario: string, index: number) =>
  `nevo-me-seed-${scenario.slice(0, 40)}-${index}`;

/** What must never leave the page in this file. */
const NEVER: readonly { what: string; method: string; url: RegExp }[] = [
  { what: "POST /me/checkout", method: "POST", url: /\/api\/v1\/me\/checkout\/?(\?|$)/ },
  {
    what: "Got it on the two-months notice",
    method: "POST",
    url: /\/api\/v1\/me\/subscription\/double-payment\/seen\/?(\?|$)/,
  },
  { what: "Paystack's page", method: "*", url: /^https:\/\/checkout\.paystack\.com\// },
];
let refused: string[] = [];

test.beforeEach(async ({ page }) => {
  refused = [];
  await page.route(
    (url) => NEVER.some((rule) => rule.url.test(url.href)),
    async (route) => {
      const request = route.request();
      const rule = NEVER.find(
        (r) => r.url.test(request.url()) && (r.method === "*" || r.method === request.method()),
      );
      if (!rule) return route.continue();
      refused.push(rule.what);
      return route.abort("blockedbyclient");
    },
  );
});

test.afterEach(() => {
  expect(refused, "This file never pays, never sends Got it and never opens Paystack").toEqual([]);
});

/** A GET the page itself makes, to the backend path matching `path`. */
function gets(page: Page, path: RegExp): Promise<Response> {
  return page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      path.test(new URL(res.url()).pathname.replace(/\/+$/, "")),
    LIVE,
  );
}
const bodyOf = async <T>(res: Response): Promise<T | null> =>
  res.ok() ? ((await res.json()) as T) : null;

const SUBSCRIPTION = /\/api\/v1\/me\/subscription$/;
const USAGE = /\/api\/v1\/me\/usage$/;
const TIERS = /\/api\/v1\/me\/tiers$/;
const PAYMENT = /\/api\/v1\/me\/checkout\/[^/]+$/;

function monthOf(sub: MeSubscription): Month {
  if (sub.pendingPayment) return "confirming";
  if (lagosDate(sub.periodEnd)) return "running";
  if (lagosDate(sub.endedAt)) return "lapsed";
  return "free";
}

/** The value beside a row's label in the plan's card. */
const row = (page: Page, label: string) =>
  page.locator("dl > div").filter({ has: page.locator("dt", { hasText: label }) }).locator("dd");

/**
 * The two-months notice (Lydia's ruling 12, 6 Dec) where the server says two
 * payments came through, and nowhere else. There to be read, never pressed:
 * Got it tells the server it was seen, and the seed's account would lose it.
 */
async function twoMonths(page: Page, shown: boolean) {
  const heading = page.getByRole("heading", { level: 2, name: ME_PLAN_TWO_MONTHS.heading });
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (shown) {
    await expect(heading).toBeVisible();
    await expect(page.getByText(ME_PLAN_TWO_MONTHS.body)).toBeVisible();
    await expect(gotIt).toBeEnabled();
  } else {
    await expect(heading).toHaveCount(0);
    await expect(gotIt).toHaveCount(0);
  }
}

/**
 * Open Your plan and check it against the subscription, usage and tiers it
 * was sent: the rows, the line, where Buy another month goes, and the
 * two-months notice.
 */
async function openPlan(page: Page, scenario: string) {
  const subscription = gets(page, SUBSCRIPTION);
  const used = gets(page, USAGE);
  const offered = gets(page, TIERS);
  await page.goto("/me/plan");
  const subRes = await subscription;
  expect(subRes.status(), `${scenario}: the plan's subscription read answered ${subRes.status()}`).toBe(
    200,
  );
  const sub = (await subRes.json()) as MeSubscription;
  const [usage, tiers] = await Promise.all([
    used.then((res) => bodyOf<MeUsage>(res)),
    offered.then((res) => bodyOf<MeTiers>(res)),
  ]);

  await expect(page.getByRole("heading", { level: 1, name: ME_PLAN_COPY.heading })).toBeVisible(
    LIVE,
  );
  const month = monthOf(sub);
  const ends = lagosDate(sub.periodEnd);
  const ended = lagosDate(sub.endedAt);

  if (ends) await expect(row(page, ME_PLAN_COPY.endsOn)).toHaveText(ends);
  else await expect(row(page, ME_PLAN_COPY.endsOn)).toHaveCount(0);
  if (!ends && ended) await expect(row(page, ME_PLAN_COPY.endedOn)).toHaveText(ended);
  else await expect(row(page, ME_PLAN_COPY.endedOn)).toHaveCount(0);

  const allowance = tiers?.tiers.find((t) => t.key === sub.tier)?.lessonsPerMonth;
  const have = ends
    ? typeof allowance === "number"
      ? ME_PLAN_COPY.lessonsAMonth(allowance)
      : null
    : tierNameOf(tierOf(tiers, sub.tier));
  if (have) await expect(row(page, ME_PLAN_COPY.whatYouHave)).toHaveText(have);
  if (usage && Number.isInteger(usage.used) && Number.isInteger(usage.allowance)) {
    await expect(row(page, ME_PLAN_COPY.used)).toHaveText(
      ME_PLAN_COPY.usedOf(usage.used, usage.allowance),
    );
  }

  const buy = page.getByRole("link", { name: ME_PLAN_COPY.buy });
  if (month === "confirming") {
    // Never a second payment while one is being confirmed.
    await expect(page.getByRole("heading", { name: ME_PLAN_COPY.pendingHeading })).toBeVisible();
    await expect(buy).toHaveCount(0);
    await expect(page.getByRole("link", { name: ME_PLAN_COPY.tiers })).toHaveCount(0);
  } else if (month === "running") {
    await expect(page.getByText(ME_PLAN_COPY.running(ends!))).toBeVisible();
    await expect(buy).toHaveAttribute("href", `/me/checkout?tier=${encodeURIComponent(sub.tier)}`);
  } else if (month === "lapsed") {
    await expect(page.getByText(ME_PLAN_COPY.lapsed(ended!))).toBeVisible();
    // The tier that ran out (endedTier, ME-K16), or the tiers when none is sent.
    await expect(buy).toHaveAttribute(
      "href",
      sub.endedTier ? `/me/checkout?tier=${encodeURIComponent(sub.endedTier)}` : "/me/tiers",
    );
  } else {
    await expect(buy).toHaveCount(0);
    await expect(page.getByRole("link", { name: ME_PLAN_COPY.tiers })).toHaveAttribute(
      "href",
      "/me/tiers",
    );
  }
  await twoMonths(page, Boolean(sub.doublePayment));
  return { sub, month, tiers };
}

test.describe("row 5: Your plan, its usage and its dates", () => {
  for (const [scenario, seeded] of ROW_5) {
    test(`${scenario}: the month the server holds, dated in Lagos time`, async ({
      page,
      request,
    }) => {
      test.skip(!scenarioAccount(scenario), `${scenario}: no account in ME_SCENARIO_ACCOUNTS`);
      await signInAs(page, request, scenario);
      const { sub, month, tiers } = await openPlan(page, scenario);
      if (month !== seeded) {
        test.info().annotations.push({
          type: "seed",
          description: `${scenario}: seeded ${seeded}, the server now holds ${month}. The page was checked against the server; re-seed for the seeded state (ME-K14).`,
        });
      }

      // A running month: Buy another month opens checkout at the choosing
      // step for the same tier, which is as far as anything here goes.
      if (month !== "running") return;
      const offer = tiers?.tiers.find((t) => t.key === sub.tier);
      const name = tierNameOf(offer);
      const price = naira(offer?.priceNaira);
      await page.getByRole("link", { name: ME_PLAN_COPY.buy }).click();
      if (!tiers?.purchasable || !name || !price) {
        // Buying is switched off, or this tier is not for sale: the tiers.
        await expect(page).toHaveURL(/\/me\/tiers$/, LIVE);
        test.info().annotations.push({
          type: "billing",
          description: `${scenario}: the tier is not for sale now, so checkout went to the tiers`,
        });
        return;
      }
      await expect(page).toHaveURL(
        (url) => url.pathname === "/me/checkout" && url.searchParams.get("tier") === sub.tier,
        LIVE,
      );
      await expect(
        page.getByRole("heading", { level: 1, name: ME_CHECKOUT_COPY.buyA(name) }),
      ).toBeVisible(LIVE);
      await expect(page.getByText(ME_CHECKOUT_COPY.foot)).toBeVisible();
      // There to be seen, never to be pressed.
      await expect(page.getByRole("button", { name: ME_CHECKOUT_COPY.pay(price) })).toBeEnabled();
    });
  }
});

test.describe("row 7: the payment scenarios, Your plan and the return from Paystack", () => {
  for (const { scenario, index, status } of ROW_7) {
    test(`${scenario}: the plan and the return page say ${status}`, async ({ page, request }) => {
      test.skip(!scenarioAccount(scenario), `${scenario}: no account in ME_SCENARIO_ACCOUNTS`);
      await signInAs(page, request, scenario);
      await openPlan(page, scenario);

      // Paystack's return carries the reference; without one the page finds
      // the payment being confirmed from the subscription.
      const read = gets(page, PAYMENT);
      const reference = index === null ? null : seededReference(scenario, index);
      await page.goto(
        reference
          ? `/me/billing/complete?reference=${encodeURIComponent(reference)}&trxref=${encodeURIComponent(reference)}`
          : "/me/billing/complete",
      );
      const res = await read;
      if (res.status() === 404) {
        // Buying switched off, or the seed's references have moved: not one
        // of theirs to draw, so Your plan.
        await expect(page).toHaveURL(/\/me\/plan$/, LIVE);
        test.info().annotations.push({
          type: "billing",
          description: `${scenario}: GET /me/checkout/{reference} answered 404 - buying switched off, or the seed's references have moved`,
        });
        return;
      }
      expect(res.status(), `${scenario}: GET /me/checkout/{reference} answered ${res.status()}`).toBe(
        200,
      );
      const payment = (await res.json()) as MeCheckoutStatus;
      expect(payment.status, `${scenario}: seeded ${status} - re-seed (ME-K14)`).toBe(status);
      const choose = `/me/checkout?tier=${encodeURIComponent(payment.tier)}`;

      if (payment.status === "pending") {
        await expect(
          page.getByRole("heading", { level: 1, name: ME_CHECKOUT_RETURN_COPY.confirmingHeading }),
        ).toBeVisible(LIVE);
        await expect(page.getByText(ME_CHECKOUT_RETURN_COPY.confirming)).toBeVisible();
        await expect(
          page.getByRole("link", { name: ME_CHECKOUT_COPY.backToLessons }),
        ).toHaveAttribute("href", "/me/lessons");
        // A wait, not a fault: nothing on the page offers to pay.
        await expect(page.locator("main").getByRole("button")).toHaveCount(0);
      } else if (payment.status === "abandoned") {
        await expect(
          page.getByRole("heading", { level: 1, name: ME_CHECKOUT_RETURN_COPY.abandonedHeading }),
        ).toBeVisible(LIVE);
        const finish = page.getByRole("button", { name: ME_CHECKOUT_RETURN_COPY.finishThis });
        if (payment.paymentUrl?.startsWith("https://")) {
          await expect(page.getByText(ME_CHECKOUT_RETURN_COPY.abandonedLink)).toBeVisible();
          // There to be seen, never pressed: it reopens Paystack's page.
          await expect(finish).toBeEnabled();
        } else {
          await expect(page.getByText(ME_CHECKOUT_RETURN_COPY.abandoned)).toBeVisible();
          await expect(finish).toHaveCount(0);
        }
        await expect(
          page.getByRole("link", { name: ME_CHECKOUT_RETURN_COPY.startAgain }),
        ).toHaveAttribute("href", choose);
        // Nothing was taken: never the failed line.
        await expect(page.getByText(ME_CHECKOUT_RETURN_COPY.failed)).toHaveCount(0);
      } else if (payment.status === "failed") {
        await expect(page.getByText(ME_CHECKOUT_RETURN_COPY.failed)).toBeVisible(LIVE);
        await expect(
          page.getByRole("link", { name: ME_CHECKOUT_RETURN_COPY.tryAgain }),
        ).toHaveAttribute("href", choose);
      } else {
        await expect(
          page.getByRole("heading", { level: 1, name: ME_CHECKOUT_RETURN_COPY.paidHeading }),
        ).toBeVisible(LIVE);
        await expect(
          page.getByRole("link", { name: ME_CHECKOUT_RETURN_COPY.startLearning }),
        ).toHaveAttribute("href", "/me/lessons");
        await twoMonths(page, payment.paidTwice === true);
      }
      // The first state drawn is the one checked: leave before the page asks again.
      await page.goto("about:blank");
    });
  }
});
