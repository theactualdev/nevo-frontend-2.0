import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { SafetyEvent } from "@/lib/api/safety";
import type { LearningSupportHolders } from "@/lib/api/learningSupport";

const { events } = vi.hoisted(() => ({ events: vi.fn() }));

vi.mock("@/lib/api/safety", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/safety")>();
  return { ...actual, safetyApi: { events } };
});
vi.mock("@/lib/auth/session", () => ({ getSession: () => ({ userId: "u-me" }) }));

import { SafeguardingRecord } from "./SafeguardingRecord";

/**
 * D08b's safeguarding line: plain, dated, routed to the list - and absent
 * whenever there is nothing to say or the reader doesn't hold the role.
 */

const HOLDS: LearningSupportHolders = {
  viewerHoldsIt: true,
  holders: [{ userId: "u-grace", name: "Grace Eze", role: "senco_admin", grantedAt: "2026-10-01T00:00:00Z", grantedBy: "u-root" }],
};

const event = (over: Partial<SafetyEvent>): SafetyEvent => ({
  id: "e1",
  studentId: "s-amara",
  phase: "input:ask_nevo",
  action: "safeguard",
  categories: ["self_harm"],
  policyVersion: "child-safety-2026-10-v1",
  createdAt: "2026-10-18T13:14:00Z",
  acknowledgedAt: "2026-10-18T15:00:00Z",
  acknowledgedBy: "u-grace",
  acknowledgedByName: "Grace Eze",
  studentName: "Amara Okafor",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the safeguarding line on a profile", () => {
  it("is dated, names who saw it, says seeing isn't resolving, and leads to the list", async () => {
    events.mockResolvedValue([event({ studentId: "s-other", id: "e0" }), event({})]);
    const { container } = render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);
    expect(
      await screen.findByText(
        "A safeguarding concern was recorded for Amara on 18 October 2026. What Amara asked is never shown here.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Grace Eze recorded this as seen on 18 October 2026.")).toBeInTheDocument();
    expect(container.textContent).toMatch(/Seeing it is not the same as resolving it\./);
    expect(screen.getByRole("link", { name: /Open the safeguarding list/ })).toHaveAttribute(
      "href",
      "/admin/safeguarding",
    );
  });

  it("is absent when this child has no entry", async () => {
    events.mockResolvedValue([event({ studentId: "s-other" })]);
    const { container } = render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);
    await waitFor(() => expect(events).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  /*
   * admin-insight-019 (30 Nov audit): the route has no per-child filter, and
   * only the newest 200 entries school-wide were read - so a child whose
   * concern was older drew nothing, which reads as "not flagged".
   */
  it("pages back past the newest 200 until this child's entry turns up", async () => {
    const others = Array.from({ length: 200 }, (_, i) =>
      event({ id: `o${i}`, studentId: "s-other", createdAt: `2026-11-${String(28 - (i % 20)).padStart(2, "0")}T10:00:00Z` }),
    );
    others[199] = event({ id: "o199", studentId: "s-other", createdAt: "2026-11-01T09:00:00Z" });
    events.mockResolvedValueOnce(others).mockResolvedValueOnce([event({})]);
    render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);
    expect(
      await screen.findByText(
        "A safeguarding concern was recorded for Amara on 18 October 2026. What Amara asked is never shown here.",
      ),
    ).toBeInTheDocument();
    expect(events).toHaveBeenCalledTimes(2);
    expect(events).toHaveBeenNthCalledWith(1, { limit: 200, before: undefined });
    expect(events).toHaveBeenNthCalledWith(2, { limit: 200, before: "2026-11-01T09:00:00Z" });
  });

  it("stops at the end of the list, and draws nothing when this child has no entry in it", async () => {
    const full = Array.from({ length: 200 }, (_, i) => event({ id: `o${i}`, studentId: "s-other", createdAt: "2026-11-20T10:00:00Z" }));
    full[199] = event({ id: "o199", studentId: "s-other", createdAt: "2026-11-02T10:00:00Z" });
    events.mockResolvedValueOnce(full).mockResolvedValueOnce([event({ id: "p1", studentId: "s-other", createdAt: "2026-10-01T10:00:00Z" })]);
    const { container } = render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);
    await waitFor(() => expect(events).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toHaveBeenCalledTimes(2);
    expect(container.textContent).toBe("");
  });

  it("is absent, and asks nothing, for someone who doesn't hold Learning Support", () => {
    const { container } = render(
      <SafeguardingRecord studentId="s-amara" firstName="Amara" holders={{ ...HOLDS, viewerHoldsIt: false }} />,
    );
    expect(events).not.toHaveBeenCalled();
    expect(container.textContent).toBe("");
  });

  it("is absent when the server refuses the read - the record is not this viewer's", async () => {
    events.mockRejectedValue(new ApiError(403, "Forbidden"));
    const { container } = render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);
    await waitFor(() => expect(events).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

/**
 * TO-DO 13 (Hub, 25 Nov): a read that FAILED drew nothing, and on this line
 * nothing reads as "not flagged" - an untrue state about a child.
 */
describe("the safeguarding line when its read fails", () => {
  it("says the read failed - never silence - and reads again on Try again", async () => {
    events.mockRejectedValueOnce(new ApiError(500, "down")).mockResolvedValueOnce([event({})]);
    const { container } = render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={HOLDS} />);

    await waitFor(() =>
      expect(container.textContent).toMatch(/couldn.t read Amara.s safeguarding record just now/),
    );
    expect(container.textContent).toMatch(/Safeguarding/);
    expect(container.textContent).toMatch(/not a record that it.s empty/);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText(
        "A safeguarding concern was recorded for Amara on 18 October 2026. What Amara asked is never shown here.",
      ),
    ).toBeInTheDocument();
    expect(events).toHaveBeenCalledTimes(2);
  });

  it("still asks when who holds Learning Support could not be read", async () => {
    events.mockResolvedValue([event({})]);
    render(<SafeguardingRecord studentId="s-amara" firstName="Amara" holders={null} />);

    expect(
      await screen.findByText(/A safeguarding concern was recorded for Amara/),
    ).toBeInTheDocument();
  });
});
