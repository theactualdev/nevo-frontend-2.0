import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ api }));

import { meBillingApi, type MeSubscription } from "./billing";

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
