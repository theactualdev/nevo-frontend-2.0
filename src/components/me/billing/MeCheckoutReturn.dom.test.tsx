import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clearSession, setSession } from "@/lib/auth/session";
import { lagosDate } from "@/lib/dates";
import { meFetch, type Fixtures } from "@/lib/mocks/me";
import { mePaymentPage } from "./MeCheckout";
import { ME_PLAN_TWO_MONTHS } from "./MePlan";
import type { MeHeldWords } from "@/components/me/app/heldWords";
import { CONFIRMING_READ_MS, ME_CHECKOUT_RETURN_COPY as COPY, MeCheckoutReturn } from "./MeCheckoutReturn";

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
  usePathname: () => "/me/billing/complete",
}));

const STATUS = "GET /api/v1/me/checkout/ref-1";
const SUB = "GET /api/v1/me/subscription";
const PENDING = { reference: "ref-1", tier: "monthly_12", status: "pending" };
const PAID = { reference: "ref-1", tier: "monthly_12", status: "success", periodEnd: "2027-03-03T23:00:00Z" };
const FAILED = { reference: "ref-1", tier: "monthly_12", status: "failed" };
const ABANDONED = { reference: "ref-1", tier: "monthly_25", status: "abandoned" };

let open: ReturnType<typeof vi.spyOn>;

function serve(fixtures: Fixtures) {
  const stub = meFetch(fixtures);
  vi.stubGlobal("fetch", vi.fn(stub.fetch));
  return stub;
}
const reads = (calls: string[]) => calls.filter((c) => c === STATUS).length;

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  held.words = {};
});

describe("/me's return from Paystack (frame 55, after the payment page)", () => {
  it("a payment still being confirmed is a wait, not a fault: one action, and it offers no payment", async () => {
    const stub = serve({ [STATUS]: PENDING });
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: COPY.confirmingHeading }),
    ).toBeInTheDocument();
    expect(screen.getByText(COPY.confirming)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/me/lessons");
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/me/plan",
      "/me/lessons",
    ]);
    expect(screen.queryByRole("button")).toBeNull();
    expect(stub.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("asks again every ten seconds while confirming, resolves in place when it lands, and stops asking", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let landed = false;
    const waiting = meFetch({ [STATUS]: PENDING });
    const done = meFetch({ [STATUS]: PAID });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => (landed ? done : waiting).fetch(input, init)),
    );
    render(<MeCheckoutReturn reference="ref-1" />);
    await screen.findByRole("heading", { name: COPY.confirmingHeading });
    expect(reads(waiting.calls)).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONFIRMING_READ_MS);
    });
    await waitFor(() => expect(reads(waiting.calls)).toBe(2));

    landed = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONFIRMING_READ_MS);
    });
    expect(await screen.findByRole("heading", { name: COPY.paidHeading })).toBeInTheDocument();
    const asked = reads(done.calls);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONFIRMING_READ_MS * 3);
    });
    expect(reads(done.calls)).toBe(asked);
  });

  it("paid: the month has started, and the one forward action is Start learning", async () => {
    const stub = serve({ [STATUS]: PAID });
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(await screen.findByRole("heading", { level: 1, name: COPY.paidHeading })).toBeInTheDocument();
    expect(screen.getByText(COPY.paid)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start learning" })).toHaveAttribute("href", "/me/lessons");
    expect(screen.queryByRole("link", { name: "Back to lessons" })).toBeNull();
    expect(stub.misses).toEqual([]);
  });

  describe("a month that starts later (periodStart, ME-K17, live 0fdbda0)", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

    it("queued behind the month running: Lydia's M11 line in the heading's place, never 'Your month has started.'", async () => {
      const starts = at(12);
      serve({ [STATUS]: { ...PAID, periodStart: starts, periodEnd: at(42) } });
      render(<MeCheckoutReturn reference="ref-1" />);
      const line = `Your new month starts on ${lagosDate(starts)}, when your current one ends.`;
      expect(await screen.findByRole("heading", { level: 1, name: line })).toBeInTheDocument();
      expect(COPY.startsLater(lagosDate(starts)!)).toBe(line);
      expect(screen.queryByText(COPY.paidHeading)).toBeNull();
      // "Your lessons are ready now" would speak of the month that has not started.
      expect(screen.queryByText(COPY.paid)).toBeNull();
      expect(screen.getByRole("link", { name: "Start learning" })).toHaveAttribute("href", "/me/lessons");
    });

    it("queued: Lydia's line under the heading once she gives it (M48 a)", async () => {
      held.words = { paidQueued: "QUEUED LINE" };
      const starts = at(12);
      serve({ [STATUS]: { ...PAID, periodStart: starts, periodEnd: at(42) } });
      render(<MeCheckoutReturn reference="ref-1" />);
      const heading = await screen.findByRole("heading", { level: 1, name: COPY.startsLater(lagosDate(starts)!) });
      const line = screen.getByText("QUEUED LINE");
      expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.queryByText(COPY.paid)).toBeNull();
    });

    it("her queued line is never said under a month that has started", async () => {
      held.words = { paidQueued: "QUEUED LINE" };
      serve({ [STATUS]: { ...PAID, periodStart: at(-0.01), periodEnd: at(30) } });
      render(<MeCheckoutReturn reference="ref-1" />);
      expect(await screen.findByRole("heading", { level: 1, name: COPY.paidHeading })).toBeInTheDocument();
      expect(screen.getByText(COPY.paid)).toBeInTheDocument();
      expect(screen.queryByText("QUEUED LINE")).toBeNull();
    });

    it("starting now (a periodStart already past): the month has started, as before", async () => {
      serve({ [STATUS]: { ...PAID, periodStart: at(-0.01), periodEnd: at(30) } });
      render(<MeCheckoutReturn reference="ref-1" />);
      expect(await screen.findByRole("heading", { level: 1, name: COPY.paidHeading })).toBeInTheDocument();
      expect(screen.getByText(COPY.paid)).toBeInTheDocument();
      expect(screen.queryByText(/^Your new month starts on/)).toBeNull();
    });

    it("a periodStart that does not read as a date claims no later start", async () => {
      serve({ [STATUS]: { ...PAID, periodStart: "soon" } });
      render(<MeCheckoutReturn reference="ref-1" />);
      expect(await screen.findByRole("heading", { level: 1, name: COPY.paidHeading })).toBeInTheDocument();
      expect(screen.queryByText(/^Your new month starts on/)).toBeNull();
    });
  });

  it("paid twice: the paid page carries Your plan's two-months notice, and Got it tells the server", async () => {
    const SEEN = "POST /api/v1/me/subscription/double-payment/seen";
    const stub = serve({
      [STATUS]: { ...PAID, paidTwice: true },
      [SEEN]: { __status: 204, body: null },
    });
    render(<MeCheckoutReturn reference="ref-1" />);
    await screen.findByRole("heading", { level: 1, name: COPY.paidHeading });
    expect(
      screen.getByRole("heading", { level: 2, name: ME_PLAN_TWO_MONTHS.heading }),
    ).toBeInTheDocument();
    expect(screen.getByText(ME_PLAN_TWO_MONTHS.body)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start learning" })).toHaveAttribute("href", "/me/lessons");
    expect(stub.calls.some((c) => c.startsWith("POST"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("heading", { name: ME_PLAN_TWO_MONTHS.heading })).toBeNull();
    await waitFor(() => expect(stub.calls).toContain(SEEN));
    expect(stub.misses).toEqual([]);
  });

  it("paid once: no two-months notice", async () => {
    serve({ [STATUS]: { ...PAID, paidTwice: false } });
    render(<MeCheckoutReturn reference="ref-1" />);
    await screen.findByRole("heading", { level: 1, name: COPY.paidHeading });
    expect(screen.queryByText(/two months/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Got it" })).toBeNull();
  });

  it("failed: the calm line, and Try again goes to the choosing step for the same tier - no second way drawn", async () => {
    serve({ [STATUS]: FAILED });
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(await screen.findByText(COPY.failed)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
    expect(screen.queryByText("Use a different method")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("abandoned with its page saved: finish that payment, or start again - never the failed line", async () => {
    const stub = serve({ [STATUS]: { ...ABANDONED, paymentUrl: "https://pay.example/old" } });
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: COPY.abandonedHeading }),
    ).toBeInTheDocument();
    expect(screen.getByText(COPY.abandonedLink)).toBeInTheDocument();
    expect(screen.queryByText(COPY.abandoned)).toBeNull();
    expect(screen.queryByText(/didn't go through/)).toBeNull();
    expect(screen.getByRole("link", { name: "Start again" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_25",
    );
    fireEvent.click(screen.getByRole("button", { name: "Finish this payment" }));
    expect(open).toHaveBeenCalledWith("https://pay.example/old");
    expect(stub.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it.each([
    ["no page saved", ABANDONED],
    ["a page that is not https", { ...ABANDONED, paymentUrl: "http://pay.example/old" }],
  ])("abandoned with %s: close the old page, and Start again only", async (_, status) => {
    serve({ [STATUS]: status });
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(await screen.findByText(COPY.abandoned)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finish this payment" })).toBeNull();
    expect(screen.getByRole("link", { name: "Start again" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_25",
    );
  });

  it("without a reference, shows the payment being confirmed", async () => {
    const stub = serve({
      [SUB]: { tier: "free", autoRenews: false, pendingPayment: { reference: "ref-1", tier: "monthly_12" } },
      [STATUS]: PENDING,
    });
    render(<MeCheckoutReturn reference={null} />);
    expect(await screen.findByRole("heading", { name: COPY.confirmingHeading })).toBeInTheDocument();
    expect(stub.calls).toEqual([SUB, STATUS]);
  });

  it("without a reference or anything confirming there is nothing to say here: Your plan", async () => {
    const stub = serve({ [SUB]: { tier: "free", autoRenews: false } });
    render(<MeCheckoutReturn reference={null} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/plan"));
    expect(reads(stub.calls)).toBe(0);
  });

  it("a reference that is not theirs (404) is not drawn: Your plan", async () => {
    serve({ [STATUS]: { __status: 404, body: { detail: "Not Found" } } });
    render(<MeCheckoutReturn reference="ref-1" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/me/plan"));
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("says so when it cannot read the payment, and draws it on Try again", async () => {
    let up = false;
    const good = meFetch({ [STATUS]: PAID });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        up ? good.fetch(input, init) : Promise.reject(new TypeError("Failed to fetch")),
      ),
    );
    render(<MeCheckoutReturn reference="ref-1" />);
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: COPY.paidHeading })).toBeInTheDocument();
  });

  it("nothing is final: back on the tab after paying on the old page, the paid state in place", async () => {
    let paid = false;
    const left = meFetch({ [STATUS]: ABANDONED });
    const done = meFetch({ [STATUS]: PAID });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => (paid ? done : left).fetch(input, init)),
    );
    render(<MeCheckoutReturn reference="ref-1" />);
    await screen.findByRole("heading", { name: COPY.abandonedHeading });
    paid = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByRole("heading", { name: COPY.paidHeading })).toBeInTheDocument();
  });

  it("keeps asking after a read that fails while confirming, and resolves once the payment lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let read = 0;
    const waiting = meFetch({ [STATUS]: PENDING });
    const done = meFetch({ [STATUS]: PAID });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        read += 1;
        // The first read confirming, the second lost to a blip, the third paid.
        if (read === 2) return Promise.reject(new TypeError("Failed to fetch"));
        return (read >= 3 ? done : waiting).fetch(input, init);
      }),
    );
    render(<MeCheckoutReturn reference="ref-1" />);
    await screen.findByRole("heading", { name: COPY.confirmingHeading });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONFIRMING_READ_MS);
    });
    await waitFor(() => expect(read).toBe(2));
    expect(screen.getByRole("heading", { name: COPY.confirmingHeading })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONFIRMING_READ_MS);
    });
    expect(await screen.findByRole("heading", { name: COPY.paidHeading })).toBeInTheDocument();
    expect(read).toBe(3);
  });
});
