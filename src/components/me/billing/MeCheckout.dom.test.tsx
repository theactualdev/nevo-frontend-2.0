import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearSession, setSession } from "@/lib/auth/session";
import { meFetch, type Fixtures } from "@/lib/mocks/me";
import type { MeHeldWords } from "@/components/me/app/heldWords";
import { ME_CHECKOUT_COPY, MeCheckout, mePaymentPage } from "./MeCheckout";

/** Lydia's open words (`ME_HELD_WORDS`), set per test; none by default. */
const held = vi.hoisted(() => ({ words: {} as Partial<MeHeldWords> }));
vi.mock("@/components/me/app/heldWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/me/app/heldWords")>();
  return {
    ...real,
    get ME_HELD_WORDS() {
      return { ...real.ME_HELD_WORDS, ...held.words };
    },
  };
});

// One router for the whole render, as Next's own is.
const { replace, router } = vi.hoisted(() => {
  const replace = vi.fn();
  return { replace, router: { replace, push: vi.fn(), back: vi.fn() } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/me/checkout",
}));

const TIERS = "GET /api/v1/me/tiers";
const SUB = "GET /api/v1/me/subscription";
const CHECKOUT = "POST /api/v1/me/checkout";

const TIER_LIST = {
  tiers: [
    { key: "free", name: "Free", lessonsPerMonth: 3, priceNaira: null, currency: "NGN" },
    { key: "monthly_12", name: "Standard", lessonsPerMonth: 12, priceNaira: 2499, currency: "NGN" },
    { key: "monthly_25", name: "Full", lessonsPerMonth: 25, priceNaira: 4499, currency: "NGN" },
  ],
  purchasable: true,
  aboveTopTier: "contact",
};
const FREE = { tier: "free", autoRenews: false };
// Never a real Paystack page: nothing in these tests can complete a payment.
const STARTED = { authorizationUrl: "https://pay.example/started", reference: "ref-new" };
const refused = (status: number, detail: Record<string, unknown>) => ({
  __status: status,
  body: { detail },
});

let open: ReturnType<typeof vi.spyOn>;

/** The stub, and every body sent to `POST /me/checkout`. */
function serve(over: Fixtures = {}) {
  const stub = meFetch({
    [TIERS]: TIER_LIST,
    [SUB]: FREE,
    [CHECKOUT]: { __status: 201, body: STARTED },
    ...over,
  });
  const sent: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") sent.push(JSON.parse(String(init.body)));
      return stub.fetch(input, init);
    }),
  );
  return { stub, sent };
}
const posts = (calls: string[]) => calls.filter((c) => c === CHECKOUT).length;

beforeEach(() => {
  replace.mockReset();
  open = vi.spyOn(mePaymentPage, "open").mockImplementation(() => undefined);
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
  open.mockRestore();
  vi.unstubAllGlobals();
  held.words = {};
});

describe("/me checkout (frame 55), before Paystack's page", () => {
  it("offers the tier from the query as data - its name, its allowance, its price - and starts nothing on arrival", async () => {
    const { stub } = serve();
    render(<MeCheckout tier="monthly_12" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Buy a month of Standard" }),
    ).toBeInTheDocument();
    const rows = [...document.querySelectorAll("dt")].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(rows).toEqual([
      ["What you get", "12 lessons a month"],
      ["What it costs", "₦2,499"],
    ]);
    expect(screen.getByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
    expect(screen.getByText(ME_CHECKOUT_COPY.foot)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Your plan" })).toHaveAttribute("href", "/me/plan");
    expect(posts(stub.calls)).toBe(0);
    expect(stub.misses).toEqual([]);
  });

  it("while a paid month runs, the foot's 'starts as soon as the payment goes through' is untrue (every month queues since ME-K17), so it is not drawn", async () => {
    serve({ [SUB]: { tier: "monthly_25", periodEnd: "2027-03-17T23:00:00Z", autoRenews: false } });
    render(<MeCheckout tier="monthly_12" />);
    expect(await screen.findByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
    expect(screen.queryByText(ME_CHECKOUT_COPY.foot)).toBeNull();
  });

  it("while a paid month runs, the foot is Lydia's line for that once she gives it (M48 b)", async () => {
    held.words = { checkoutQueued: "QUEUED FOOT" };
    serve({ [SUB]: { tier: "monthly_25", periodEnd: "2027-03-17T23:00:00Z", autoRenews: false } });
    render(<MeCheckout tier="monthly_12" />);
    expect(await screen.findByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
    expect(screen.getByText("QUEUED FOOT")).toBeInTheDocument();
    expect(screen.queryByText(ME_CHECKOUT_COPY.foot)).toBeNull();
  });

  it("her line for a running month is never said when none runs, nor when the plan cannot be read", async () => {
    held.words = { checkoutQueued: "QUEUED FOOT" };
    serve();
    render(<MeCheckout tier="monthly_12" />);
    await screen.findByRole("button", { name: "Pay ₦2,499" });
    expect(screen.getByText(ME_CHECKOUT_COPY.foot)).toBeInTheDocument();
    expect(screen.queryByText("QUEUED FOOT")).toBeNull();
    cleanup();

    serve({ [SUB]: refused(503, { code: "unavailable" }) });
    render(<MeCheckout tier="monthly_12" />);
    await screen.findByRole("button", { name: "Pay ₦2,499" });
    expect(screen.queryByText("QUEUED FOOT")).toBeNull();
    expect(screen.queryByText(ME_CHECKOUT_COPY.foot)).toBeNull();
  });

  it("after a month ran out (back on Free), the month bought starts at once: the foot stays", async () => {
    serve({ [SUB]: { ...FREE, endedAt: "2027-01-17T23:00:00Z", endedTier: "monthly_12" } });
    render(<MeCheckout tier="monthly_12" />);
    await screen.findByRole("button", { name: "Pay ₦2,499" });
    expect(screen.getByText(ME_CHECKOUT_COPY.foot)).toBeInTheDocument();
  });

  it("when the plan cannot be read, whether a month runs is not known, so the foot claims nothing", async () => {
    serve({ [SUB]: { __status: 503, body: { detail: { code: "unavailable" } } } });
    render(<MeCheckout tier="monthly_12" />);
    await screen.findByRole("button", { name: "Pay ₦2,499" });
    expect(screen.queryByText(ME_CHECKOUT_COPY.foot)).toBeNull();
  });

  it("draws no payment-method list: the server takes no method and Paystack's page offers them all (out for good, Lydia 6 Dec)", async () => {
    serve();
    render(<MeCheckout tier="monthly_25" />);
    await screen.findByRole("heading", { name: "Buy a month of Full" });
    expect(screen.queryByText(/Pay with|Bank transfer|USSD|^Card$/)).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("the working ring is frame 55's as it renders: 40 inside its 3px border, 46 across (Hub 8 Dec)", async () => {
    serve();
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    const ring = screen.getByRole("status").querySelector("span");
    expect(ring).toHaveClass("box-content", "size-10", "border-[3px]");
    await waitFor(() => expect(open).toHaveBeenCalled());
  });

  it("Pay says it is taking them to the payment page, starts one payment for this tier, and follows Paystack's page", async () => {
    const { stub, sent } = serve();
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    expect(screen.getByRole("status")).toHaveTextContent(ME_CHECKOUT_COPY.working);
    await waitFor(() => expect(open).toHaveBeenCalledWith(STARTED.authorizationUrl));
    expect(sent).toEqual([{ tier: "monthly_12", payAgain: false }]);
    expect(posts(stub.calls)).toBe(1);
  });

  it("a payment being confirmed stands in front of the choosing step: no Pay, no way past it, back to lessons", async () => {
    const { stub } = serve({ [SUB]: { ...FREE, pendingPayment: { reference: "ref-1", tier: "monthly_12" } } });
    render(<MeCheckout tier="monthly_12" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: ME_CHECKOUT_COPY.pendingHeading }),
    ).toBeInTheDocument();
    expect(screen.getByText(ME_CHECKOUT_COPY.pending)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/me/lessons");
    expect(screen.queryByRole("button", { name: /^Pay/ })).toBeNull();
    expect(posts(stub.calls)).toBe(0);
  });

  it("and when the server refuses because one is confirming (409 payment_pending), the same state", async () => {
    serve({ [CHECKOUT]: refused(409, { code: "payment_pending", reference: "ref-1" }) });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    expect(await screen.findByRole("heading", { name: ME_CHECKOUT_COPY.pendingHeading })).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it("an unfinished payment (409 payment_abandoned): Finish that payment reopens its page and starts nothing", async () => {
    const { stub } = serve({
      [CHECKOUT]: refused(409, {
        code: "payment_abandoned",
        reference: "ref-old",
        paymentUrl: "https://pay.example/old",
      }),
    });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ME_CHECKOUT_COPY.unfinishedHeading }),
    ).toBeInTheDocument();
    expect(screen.getByText(ME_CHECKOUT_COPY.unfinished)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish that payment" }));
    expect(open).toHaveBeenCalledWith("https://pay.example/old");
    expect(screen.getByRole("status")).toHaveTextContent(ME_CHECKOUT_COPY.working);
    expect(posts(stub.calls)).toBe(1);
  });

  it("Start a new payment asks for one knowing the old page stays open (payAgain), and follows the new page", async () => {
    let first = true;
    const abandoned = meFetch({
      [TIERS]: TIER_LIST,
      [SUB]: FREE,
      [CHECKOUT]: refused(409, {
        code: "payment_abandoned",
        reference: "ref-old",
        paymentUrl: "https://pay.example/old",
      }),
    });
    const fresh = meFetch({ [CHECKOUT]: { __status: 201, body: STARTED } });
    const sent: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== "POST") return abandoned.fetch(input, init);
        sent.push(JSON.parse(String(init.body)));
        const stub = first ? abandoned : fresh;
        first = false;
        return stub.fetch(input, init);
      }),
    );
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start a new payment" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(STARTED.authorizationUrl));
    expect(sent).toEqual([
      { tier: "monthly_12", payAgain: false },
      { tier: "monthly_12", payAgain: true },
    ]);
  });

  it("an under-18 still waiting on a guardian goes to the wait (409 upload_consent_required)", async () => {
    serve({ [CHECKOUT]: refused(409, { code: "upload_consent_required" }) });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/waiting"));
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ["the free tier", "free", TIER_LIST],
    ["a tier the server does not list", "monthly_99", TIER_LIST],
    ["no tier at all", null, TIER_LIST],
    ["buying switched off", "monthly_12", { ...TIER_LIST, purchasable: false }],
  ])("%s is not for sale here: back to the tiers, nothing offered", async (_, tier, list) => {
    const { stub } = serve({ [TIERS]: list });
    render(<MeCheckout tier={tier} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/tiers"));
    expect(screen.queryByRole("button")).toBeNull();
    expect(posts(stub.calls)).toBe(0);
  });

  it.each([
    ["not for sale (422)", refused(422, { code: "tier_not_for_sale" })],
    ["switched off since the page opened (404)", { __status: 404, body: { detail: "Not Found" } }],
  ])("a tier %s at Pay goes back to the tiers", async (_, answer) => {
    serve({ [CHECKOUT]: answer });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/tiers"));
  });

  it.each([
    ["not set up (503 payment_provider_unavailable)", refused(503, { code: "payment_provider_unavailable" })],
    ["refusing (502)", refused(502, { code: "paystack_error" })],
  ])(
    "Paystack %s: Lydia's line above Pay on the same step, never the failed line or the error screen - nothing was paid - and Pay again starts it (M13)",
    async (_, down) => {
      let up = false;
      const sent: unknown[] = [];
      const off = meFetch({ [TIERS]: TIER_LIST, [SUB]: FREE, [CHECKOUT]: down });
      const on = meFetch({ [TIERS]: TIER_LIST, [SUB]: FREE, [CHECKOUT]: { __status: 201, body: STARTED } });
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          if (init?.method === "POST") sent.push(JSON.parse(String(init.body)));
          return (up ? on : off).fetch(input, init);
        }),
      );
      render(<MeCheckout tier="monthly_12" />);
      fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(ME_CHECKOUT_COPY.unreachable);
      expect(screen.getByRole("heading", { level: 1, name: ME_CHECKOUT_COPY.buyA("Standard") })).toBeInTheDocument();
      expect(screen.queryByText("Something went wrong")).toBeNull();
      expect(screen.queryByText(/didn't go through/)).toBeNull();
      expect(open).not.toHaveBeenCalled();
      up = true;
      fireEvent.click(screen.getByRole("button", { name: "Pay ₦2,499" }));
      await waitFor(() => expect(open).toHaveBeenCalledWith(STARTED.authorizationUrl));
      expect(sent).toEqual([
        { tier: "monthly_12", payAgain: false },
        { tier: "monthly_12", payAgain: false },
      ]);
    },
  );

  it("Paystack not there after Start a new payment: the unfinished step again, with the line, and Finish that payment still there (M13)", async () => {
    let posted = 0;
    const abandoned = meFetch({
      [TIERS]: TIER_LIST,
      [SUB]: FREE,
      [CHECKOUT]: refused(409, {
        code: "payment_abandoned",
        reference: "ref-old",
        paymentUrl: "https://pay.example/old",
      }),
    });
    const down = meFetch({ [CHECKOUT]: refused(503, { code: "payment_provider_unavailable" }) });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== "POST") return abandoned.fetch(input, init);
        posted += 1;
        return (posted === 1 ? abandoned : down).fetch(input, init);
      }),
    );
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start a new payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ME_CHECKOUT_COPY.unreachable);
    expect(screen.getByRole("heading", { level: 1, name: ME_CHECKOUT_COPY.unfinishedHeading })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish that payment" }));
    expect(open).toHaveBeenCalledWith("https://pay.example/old");
    expect(posted).toBe(2);
  });

  it("any other refusal at Pay is still the house error screen, and Go back returns to the choosing step without the line", async () => {
    const { stub } = serve({ [CHECKOUT]: { __status: 500, body: { detail: "boom" } } });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(await screen.findByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(posts(stub.calls)).toBe(1);
  });

  it("says so when it cannot read the offer, and draws it on Try again", async () => {
    let up = false;
    const good = meFetch({ [TIERS]: TIER_LIST, [SUB]: FREE });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        up ? good.fetch(input, init) : Promise.reject(new TypeError("Failed to fetch")),
      ),
    );
    render(<MeCheckout tier="monthly_12" />);
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
  });

  it("never follows a payment page that is not https", async () => {
    serve({ [CHECKOUT]: { __status: 201, body: { ...STARTED, authorizationUrl: "javascript:alert(1)" } } });
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it("a second press while the first is out sends nothing more", async () => {
    let answer!: (r: Response) => void;
    const stub = meFetch({ [TIERS]: TIER_LIST, [SUB]: FREE });
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : stub.fetch(input, init),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<MeCheckout tier="monthly_12" />);
    const button = await screen.findByRole("button", { name: "Pay ₦2,499" });
    fireEvent.click(button);
    fireEvent.click(button);
    const sends = () => fetcher.mock.calls.filter(([, init]) => init?.method === "POST").length;
    await waitFor(() => expect(sends()).toBe(1));
    await act(async () => {
      answer(new Response(JSON.stringify(STARTED), { status: 201, headers: { "Content-Type": "application/json" } }));
    });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(sends()).toBe(1);
  });

  it("back from Paystack's page by the browser's Back button, it reads again rather than still saying it is on its way", async () => {
    const { stub } = serve();
    render(<MeCheckout tier="monthly_12" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay ₦2,499" }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(await screen.findByRole("button", { name: "Pay ₦2,499" })).toBeInTheDocument();
    expect(stub.calls.filter((c) => c === TIERS)).toHaveLength(2);
  });
});

describe("/me checkout: the tier's name is the server's (ME-K7)", () => {
  /** The tiers read with the standard tier's name replaced, or dropped. */
  const twelveNamed = (name?: string) => ({
    ...TIER_LIST,
    tiers: TIER_LIST.tiers.map((tier) =>
      tier.key !== "monthly_12"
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

  it("titles the month with the name GET /me/tiers gives the tier", async () => {
    serve({ [TIERS]: twelveNamed("Plus") });
    render(<MeCheckout tier="monthly_12" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Buy a month of Plus" })).toBeInTheDocument();
    expect(screen.queryByText(/Standard/)).toBeNull();
  });

  it("a tier the read names nothing for is not offered: back to the tiers, no key and no name of ours", async () => {
    const { stub } = serve({ [TIERS]: twelveNamed() });
    render(<MeCheckout tier="monthly_12" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/tiers"));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.queryByText(/monthly_12|Standard/)).toBeNull();
    expect(posts(stub.calls)).toBe(0);
  });
});
