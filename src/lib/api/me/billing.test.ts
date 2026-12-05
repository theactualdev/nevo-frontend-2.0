import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api,
}));

import { ApiError } from "@/lib/api/client";
import { checkoutRefusal, meBillingApi, type MeSubscription } from "./billing";

/** /me's plan read, against the live contract (e074d67, `me_billing.py`). */

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});

describe("the learner's plan", () => {
  it("reads GET /me/subscription and hands back what the server sent, untouched", async () => {
    const sent: MeSubscription = {
      tier: "monthly_12",
      periodEnd: "2027-01-03T23:00:00Z",
      autoRenews: false,
      pendingPayment: { reference: "ref-2", tier: "monthly_25" },
    };
    api.get.mockResolvedValue(sent);
    await expect(meBillingApi.subscription()).resolves.toBe(sent);
    expect(api.get).toHaveBeenCalledWith("/api/v1/me/subscription");
  });

  it("on free, the dates are simply absent", async () => {
    api.get.mockResolvedValue({ tier: "free", autoRenews: false });
    const plan = await meBillingApi.subscription();
    expect(plan.tier).toBe("free");
    expect(plan.periodEnd).toBeUndefined();
    expect(plan.pendingPayment).toBeUndefined();
  });

  it("tells the server the two-months notice has been read, with no body, and resolves to nothing", async () => {
    api.post.mockResolvedValue(undefined);
    await expect(meBillingApi.doublePaymentSeen()).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledWith("/api/v1/me/subscription/double-payment/seen");
  });
});

describe("starting a payment, and where one stands", () => {
  it("asks for a month of a tier, not paying again unless the learner said so", async () => {
    api.post.mockResolvedValue({ authorizationUrl: "https://pay.example/x", reference: "r" });
    await meBillingApi.checkout("monthly_12");
    await meBillingApi.checkout("monthly_25", true);
    expect(api.post.mock.calls).toEqual([
      ["/api/v1/me/checkout", { tier: "monthly_12", payAgain: false }],
      ["/api/v1/me/checkout", { tier: "monthly_25", payAgain: true }],
    ]);
  });

  it("reads one payment by its reference, kept whole in the path", async () => {
    api.get.mockResolvedValue({ reference: "a/b c", tier: "monthly_12", status: "pending" });
    await meBillingApi.checkoutStatus("a/b c");
    expect(api.get).toHaveBeenCalledWith("/api/v1/me/checkout/a%2Fb%20c");
  });

  it("reads a refusal's code and what it carries - the payment confirming, the page left unfinished", () => {
    const body = (detail: unknown) => ({ detail });
    expect(
      checkoutRefusal(new ApiError(409, "x", body({ code: "payment_pending", reference: "r1" }))),
    ).toEqual({ status: 409, code: "payment_pending", reference: "r1", paymentUrl: undefined });
    expect(
      checkoutRefusal(
        new ApiError(409, "x", body({ code: "payment_abandoned", reference: "r2", paymentUrl: "https://p" })),
      ),
    ).toEqual({ status: 409, code: "payment_abandoned", reference: "r2", paymentUrl: "https://p" });
    expect(checkoutRefusal(new ApiError(503, "x", body({ code: "payment_provider_unavailable" })))).toEqual({
      status: 503,
      code: "payment_provider_unavailable",
      reference: undefined,
      paymentUrl: undefined,
    });
  });

  it("is not a refusal without a code: a bare 404, a network failure", () => {
    expect(checkoutRefusal(new ApiError(404, "x", { detail: "Not Found" }))).toBeNull();
    expect(checkoutRefusal(new TypeError("Failed to fetch"))).toBeNull();
  });
});
