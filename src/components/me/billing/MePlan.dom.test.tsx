import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { clearSession, setSession } from "@/lib/auth/session";
import { fixturesFor, meFetch, type Fixtures } from "@/lib/mocks/me";
import { ME_PLAN_COPY, ME_PLAN_TWO_MONTHS, MePlan, MePlanTwoMonths, PENDING_READ_MS } from "./MePlan";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/me/plan",
}));

const SUB = "GET /api/v1/me/subscription";
const USAGE = "GET /api/v1/me/usage";
const TIERS = "GET /api/v1/me/tiers";

const TIER_LIST = {
  tiers: [
    { key: "free", name: "Free", lessonsPerMonth: 3, priceNaira: null, currency: "NGN" },
    { key: "monthly_12", name: "Standard", lessonsPerMonth: 12, priceNaira: 2499, currency: "NGN" },
    { key: "monthly_25", name: "Full", lessonsPerMonth: 25, priceNaira: 4499, currency: "NGN" },
  ],
  purchasable: true,
  aboveTopTier: "contact",
};
// 23:00 UTC is midnight in Lagos: the 18th there, whatever the viewer's zone.
const RUNNING = { tier: "monthly_12", periodEnd: "2027-02-17T23:00:00Z", autoRenews: false };
const LAPSED = { tier: "free", endedAt: "2027-01-17T23:00:00Z", autoRenews: false };
/** The same lapse as the server writes it since 0cc6e3a: the tier that ended beside it (ME-K16). */
const LAPSED_25 = { ...LAPSED, endedTier: "monthly_25" };
const NEVER = { tier: "free", autoRenews: false };
const usage = (tier: string, used: number, allowance: number) => ({
  tier,
  used,
  allowance,
  remaining: allowance - used,
  resetsAt: "2027-02-17T23:00:00Z",
});

function serve(sub: unknown, over: Fixtures = {}) {
  const stub = meFetch({
    [SUB]: sub,
    [USAGE]: usage("monthly_12", 7, 12),
    [TIERS]: TIER_LIST,
    ...over,
  });
  vi.stubGlobal("fetch", vi.fn(stub.fetch));
  return stub;
}
const card = () => document.querySelector("dl") as HTMLElement;
const rowsOf = (dl: HTMLElement) =>
  [...dl.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);

beforeEach(() => {
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
});
afterEach(() => {
  cleanup();
  clearSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("/me's Your Nevo month (frame 56)", () => {
  it("draws a running month as data, says nothing renews, and buys the same tier again", async () => {
    const stub = serve(RUNNING);
    render(<MePlan />);
    expect(await screen.findByRole("heading", { level: 1, name: "Your Nevo month" })).toBeInTheDocument();
    expect(rowsOf(card())).toEqual([
      ["What you have", "12 lessons a month"],
      ["Ends on", "18 February"],
      ["Used this month", "7 of 12"],
    ]);
    expect(
      screen.getByText(
        "Nothing renews on its own. Buy another month before 18 February and your lessons carry on without a break.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
    expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/me/profile");
    expect(screen.queryByText(/renew automatically|auto-renew/i)).toBeNull();
    expect(stub.misses).toEqual([]);
  });

  it("draws a lapsed month as the same card with its two values changed - no warning, and the tiers to buy from", async () => {
    serve(LAPSED, { [USAGE]: usage("free", 2, 3) });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([
      ["What you have", "Free"],
      ["Ended on", "18 January"],
      ["Used this month", "2 of 3"],
    ]);
    expect(
      screen.getByText(
        "Your month ended on 18 January. Your lessons are all still here and you can keep opening them, and your progress comes back into view when you buy another month.",
      ),
    ).toBeInTheDocument();
    // No endedTier (a server before 0cc6e3a): which tier ran out is not known, so the tiers.
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute("href", "/me/tiers");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a lapsed month's Buy another month goes straight back to the tier that ended (ME-K16, live 0cc6e3a)", async () => {
    serve(LAPSED_25, { [USAGE]: usage("free", 2, 3) });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([
      ["What you have", "Free"],
      ["Ended on", "18 January"],
      ["Used this month", "2 of 3"],
    ]);
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_25",
    );
    // The tiers are still one press away.
    expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
  });

  it("an endedTier without endedAt is not a lapse: the never-bought card, no Buy another month", async () => {
    serve({ ...NEVER, endedTier: "monthly_12" }, { [USAGE]: usage("free", 1, 3) });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(screen.queryByRole("link", { name: "Buy another month" })).toBeNull();
    expect(screen.queryByText(/Your month ended/)).toBeNull();
  });

  it("replaces the buy prompt with 56's panel while a payment is confirming, offering no second payment", async () => {
    serve({ ...LAPSED, pendingPayment: { reference: "ref-1", tier: "monthly_12" } });
    render(<MePlan />);
    const panel = (await screen.findByRole("heading", { name: ME_PLAN_COPY.pendingHeading })).parentElement!;
    expect(within(panel).getByText(ME_PLAN_COPY.pending)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Buy another month" })).toBeNull();
    expect(screen.queryByRole("link", { name: "See the tiers" })).toBeNull();
    expect(screen.queryByText(/^Your month ended on/)).toBeNull();
    expect(rowsOf(card())[0]).toEqual(["What you have", "Free"]);
  });

  it("asks again every ten seconds while the payment is confirming, and the card changes in place once it lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let paid = false;
    const confirming = meFetch({
      [SUB]: { ...NEVER, pendingPayment: { reference: "ref-1", tier: "monthly_12" } },
      [USAGE]: usage("free", 0, 3),
      [TIERS]: TIER_LIST,
    });
    const done = meFetch({ [SUB]: RUNNING, [USAGE]: usage("monthly_12", 0, 12), [TIERS]: TIER_LIST });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => (paid ? done : confirming).fetch(input, init)),
    );
    render(<MePlan />);
    await screen.findByRole("heading", { name: ME_PLAN_COPY.pendingHeading });
    expect(confirming.calls.filter((c) => c === SUB)).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS);
    });
    await waitFor(() => expect(confirming.calls.filter((c) => c === SUB)).toHaveLength(2));
    expect(screen.getByRole("heading", { name: ME_PLAN_COPY.pendingHeading })).toBeInTheDocument();

    paid = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS);
    });
    expect(await screen.findByRole("link", { name: "Buy another month" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: ME_PLAN_COPY.pendingHeading })).toBeNull();
    expect(rowsOf(card())[1]).toEqual(["Ends on", "18 February"]);

    // Settled: no more asking.
    const asked = done.calls.filter((c) => c === SUB).length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS * 3);
    });
    expect(done.calls.filter((c) => c === SUB)).toHaveLength(asked);
  });

  it("never asks again on a timer when nothing is confirming", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stub = serve(RUNNING);
    render(<MePlan />);
    await screen.findByRole("link", { name: "Buy another month" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS * 3);
    });
    expect(stub.calls.filter((c) => c === SUB)).toHaveLength(1);
  });

  it("for a learner who never bought (ME-C12): the rows that have data, Lydia's Free line with the server's allowance (M14), no 'another' - and the tiers", async () => {
    serve(NEVER, { [USAGE]: usage("free", 1, 3) });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([
      ["What you have", "Free"],
      ["Used this month", "1 of 3"],
    ]);
    expect(screen.getByText("You are on Free. Three lessons a month, and it does not expire.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Buy another month" })).toBeNull();
    expect(screen.queryByText(/Nothing renews|Your month ended/)).toBeNull();
    expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
  });

  it("never bought, and the free allowance did not come: no Free line - the number is the server's, never ours", async () => {
    serve(NEVER, {
      [USAGE]: usage("free", 1, 3),
      [TIERS]: { ...TIER_LIST, tiers: TIER_LIST.tiers.filter((tier) => tier.key !== "free") },
    });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(screen.queryByText(/You are on Free/)).toBeNull();
    expect(screen.getByRole("link", { name: "See the tiers" })).toBeInTheDocument();
  });

  it("spells a two-word count as Lydia's sentence would, and draws no Free line for a count it has no words for", async () => {
    const withFree = (lessonsPerMonth: number) => ({
      ...TIER_LIST,
      tiers: TIER_LIST.tiers.map((tier) => (tier.key === "free" ? { ...tier, lessonsPerMonth } : tier)),
    });
    serve(NEVER, { [USAGE]: usage("free", 1, 25), [TIERS]: withFree(25) });
    const first = render(<MePlan />);
    expect(
      await screen.findByText("You are on Free. Twenty five lessons a month, and it does not expire."),
    ).toBeInTheDocument();
    first.unmount();

    serve(NEVER, { [USAGE]: usage("free", 1, 120), [TIERS]: withFree(120) });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(screen.queryByText(/You are on Free/)).toBeNull();
    // Never a digit dropped into the sentence instead.
    expect(document.body.textContent).not.toMatch(/120 lessons a month/);
  });

  it("draws no row whose value did not come - an unknown tier, a failed usage read", async () => {
    serve(
      { ...RUNNING, tier: "monthly_99" },
      { [USAGE]: { __status: 500, body: { detail: { code: "x" } } } },
    );
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([["Ends on", "18 February"]]);
  });

  const SEEN = "POST /api/v1/me/subscription/double-payment/seen";

  it("paid twice: the two-months notice in Lydia's ruling-12 words, under the plan, until Got it", async () => {
    const stub = serve(
      {
        ...RUNNING,
        doublePayment: { references: ["a", "b"], tier: "monthly_12", periodEnd: RUNNING.periodEnd },
      },
      { [SEEN]: { __status: 204, body: null } },
    );
    render(<MePlan />);
    expect(ME_PLAN_TWO_MONTHS).toEqual({
      heading: "You've paid for two months.",
      body: "Two payments came through, so the month after this one is already paid for. You do not need to pay again until it ends.",
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: "You've paid for two months." }),
    ).toBeInTheDocument();
    expect(screen.getByText(ME_PLAN_TWO_MONTHS.body)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy another month" })).toBeInTheDocument();
    expect(stub.calls.some((c) => c.startsWith("POST"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("heading", { name: ME_PLAN_TWO_MONTHS.heading })).toBeNull();
    await waitFor(() => expect(stub.calls).toContain(SEEN));
    expect(stub.calls.filter((c) => c.startsWith("POST"))).toEqual([SEEN]);
    expect(stub.misses).toEqual([]);
  });

  it("no notice when nothing was paid twice", async () => {
    serve(RUNNING);
    render(<MePlan />);
    await screen.findByRole("link", { name: "Buy another month" });
    expect(screen.queryByText(/two months/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
  });

  // The panel on its own, with test words: what it holds, whoever's words.
  const WORDS = { heading: "Test heading", body: "Test body." };

  it("the two-months panel says what the learner has, offers no payment, and Got it tells the server", async () => {
    const stub = meFetch({ [SEEN]: { __status: 204, body: null } });
    vi.stubGlobal("fetch", vi.fn(stub.fetch));
    const gotIt = vi.fn();
    render(<MePlanTwoMonths words={WORDS} onGotIt={gotIt} />);
    expect(screen.getByRole("heading", { level: 2, name: "Test heading" })).toBeInTheDocument();
    expect(screen.getByText("Test body.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(gotIt).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(stub.calls).toEqual([SEEN]));
    expect(stub.misses).toEqual([]);
  });

  it("Got it lets the panel go even when the server cannot be told", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    const gotIt = vi.fn();
    render(<MePlanTwoMonths words={WORDS} onGotIt={gotIt} />);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(gotIt).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  });

  it("says so when it cannot read the plan, and draws it on Try again", async () => {
    let up = false;
    const good = meFetch({ [SUB]: RUNNING, [USAGE]: usage("monthly_12", 7, 12), [TIERS]: TIER_LIST });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        up ? good.fetch(input, init) : Promise.reject(new TypeError("Failed to fetch")),
      ),
    );
    render(<MePlan />);
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Your Nevo month" })).toBeInTheDocument();
  });

  it("reads again when the learner comes back to the tab", async () => {
    const stub = serve(RUNNING);
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(stub.calls.filter((c) => c === SUB)).toHaveLength(2));
  });

  it("keeps asking after a read that fails while confirming, so the card still changes once the payment lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let read = 0;
    const confirming = meFetch({
      [SUB]: { ...NEVER, pendingPayment: { reference: "ref-1", tier: "monthly_12" } },
      [USAGE]: usage("free", 0, 3),
      [TIERS]: TIER_LIST,
    });
    const done = meFetch({ [SUB]: RUNNING, [USAGE]: usage("monthly_12", 0, 12), [TIERS]: TIER_LIST });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("/me/subscription")) read += 1;
        // The first read confirming, the second lost to a blip, the third paid.
        if (read === 2) return Promise.reject(new TypeError("Failed to fetch"));
        return (read >= 3 ? done : confirming).fetch(input, init);
      }),
    );
    render(<MePlan />);
    await screen.findByRole("heading", { name: ME_PLAN_COPY.pendingHeading });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS);
    });
    await waitFor(() => expect(read).toBe(2));
    expect(screen.getByRole("heading", { name: ME_PLAN_COPY.pendingHeading })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_READ_MS);
    });
    expect(await screen.findByRole("link", { name: "Buy another month" })).toBeInTheDocument();
    expect(read).toBe(3);
  });
});

describe("/me's Your Nevo month: lapsing, and a month bought before the last one ends", () => {
  it("a second month queued behind the first: the end the server sends is the end drawn, and nothing is added to it", async () => {
    // Bought early, a month of the same tier starts when the running one
    // ends, and `periodEnd` already carries the later end (`subscription_for`,
    // e074d67). The page draws that date and does no arithmetic of its own.
    serve({ ...RUNNING, periodEnd: "2027-03-17T23:00:00Z" });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toContainEqual(["Ends on", "18 March"]);
    expect(
      screen.getByText(
        "Nothing renews on its own. Buy another month before 18 March and your lessons carry on without a break.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/18 February/)).toBeNull();
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
  });

  it("the day a month runs out (renewal-lapse-notice-due): ended today, the lapsed line, and that month to buy again - no warning", async () => {
    const stub = meFetch({
      ...fixturesFor("renewal-lapse-notice-due"),
      [USAGE]: usage("free", 0, 3),
      [TIERS]: TIER_LIST,
    });
    vi.stubGlobal("fetch", vi.fn(stub.fetch));
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([
      ["What you have", "Free"],
      ["Ended on", "1 February"],
      ["Used this month", "0 of 3"],
    ]);
    expect(screen.getByText(/^Your month ended on 1 February\./)).toBeInTheDocument();
    // The seed's month was monthly_12 (harness/states.py at 0cc6e3a).
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stub.misses).toEqual([]);
  });

  it("a month that runs out while the page is away: back on the tab, the lapsed card in its place", async () => {
    let ended = false;
    const running = meFetch({ [SUB]: RUNNING, [USAGE]: usage("monthly_12", 7, 12), [TIERS]: TIER_LIST });
    const lapsed = meFetch({ [SUB]: LAPSED, [USAGE]: usage("free", 0, 3), [TIERS]: TIER_LIST });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => (ended ? lapsed : running).fetch(input, init)),
    );
    render(<MePlan />);
    expect(await screen.findByText(/^Nothing renews on its own\./)).toBeInTheDocument();
    ended = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByText(/^Your month ended on 18 January\./)).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing renews on its own\./)).toBeNull();
    expect(rowsOf(card())).toContainEqual(["Ended on", "18 January"]);
    expect(screen.getByRole("link", { name: "Buy another month" })).toHaveAttribute("href", "/me/tiers");
  });
});

describe("/me's Your Nevo month: the tier's name is the server's (ME-K7)", () => {
  /** The tiers read with the free tier named `name`, or not named at all. */
  const freeNamed = (name?: string) => ({
    ...TIER_LIST,
    tiers: TIER_LIST.tiers.map((tier) =>
      tier.key !== "free"
        ? tier
        : {
            key: tier.key,
            lessonsPerMonth: tier.lessonsPerMonth,
            priceNaira: tier.priceNaira,
            currency: tier.currency,
            ...(name === undefined ? {} : { name }),
          },
    ),
  });

  it("names a lapsed month's tier exactly as GET /me/tiers names it", async () => {
    serve(LAPSED, { [USAGE]: usage("free", 2, 3), [TIERS]: freeNamed("Starter") });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())[0]).toEqual(["What you have", "Starter"]);
  });

  it("draws no 'What you have' row when the read names nothing for the tier: never its key, never a name of ours", async () => {
    serve(LAPSED, { [USAGE]: usage("free", 2, 3), [TIERS]: freeNamed() });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([
      ["Ended on", "18 January"],
      ["Used this month", "2 of 3"],
    ]);
    expect(screen.queryByText("free")).toBeNull();
    expect(screen.queryByText("Free")).toBeNull();
  });

  it("draws no 'What you have' row when the tiers cannot be read", async () => {
    serve(NEVER, { [USAGE]: usage("free", 1, 3), [TIERS]: { __status: 503, body: {} } });
    render(<MePlan />);
    await screen.findByRole("heading", { name: "Your Nevo month" });
    expect(rowsOf(card())).toEqual([["Used this month", "1 of 3"]]);
    expect(screen.queryByText("Free")).toBeNull();
  });
});
