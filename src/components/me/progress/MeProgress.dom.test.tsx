import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const { mastery, progress, tiers } = vi.hoisted(() => ({
  mastery: vi.fn(),
  progress: vi.fn(),
  tiers: vi.fn(),
}));
vi.mock("@/lib/api/me/progress", () => ({ meProgressApi: { mastery, progress } }));
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers } };
});

import { MeProgress } from "./MeProgress";

/**
 * /me's Progress tab, reduced while ME-D2 has no frame: the two drawn states
 * (57's locked panel, 29's /me empty state) and nothing else. Contract:
 * `src/nevo/api/me_mastery.py` and `GET /me/tiers`, backend e074d67.
 */

const TIERS = {
  tiers: [
    { key: "free", lessonsPerMonth: 3, priceNaira: null, currency: "NGN" },
    { key: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499, currency: "NGN" },
    { key: "monthly_25", lessonsPerMonth: 25, priceNaira: 6999, currency: "NGN" },
  ],
  purchasable: true,
  aboveTopTier: "contact",
};
const LOCKED = { locked: true, unlocksWith: "monthly_12" };
const OPEN = { locked: false, window: "rolling", since: "2026-09-04T00:00:00Z", events: [] };
const CONCEPT = {
  conceptId: "c-1",
  conceptName: "Osmosis",
  level: "knowing_and_understanding",
  workingTowards: "application",
  levels: { knowing_and_understanding: "reached", application: "working" },
};

const page = () => document.querySelector("[data-me-progress]") as HTMLElement;

const open = async () => {
  render(<MeProgress />);
  await waitFor(() => expect(page().dataset.meProgress).not.toBe("reading"));
};

beforeEach(() => {
  mastery.mockReset().mockResolvedValue({ concepts: [] });
  progress.mockReset().mockResolvedValue(OPEN);
  tiers.mockReset().mockResolvedValue(TIERS);
});

describe("locked, on the free tier", () => {
  it("is frame 57's progress panel, naming the unlocking tier by the price the server holds", async () => {
    progress.mockResolvedValue(LOCKED);
    await open();

    expect(page().dataset.meProgress).toBe("locked");
    expect(page()).toHaveTextContent(
      "Nevo is already following how your mastery is building across every concept you have " +
        "worked on, and bringing concepts back when they are ready. The ₦2,499 tier shows you " +
        "the picture: which of the three levels you have reached on each concept, and how it " +
        "has moved over the last 90 days.",
    );
    expect(screen.getByRole("link", { name: "See what's included" })).toHaveAttribute(
      "href",
      "/me/tiers",
    );
    // 57 draws no heading over it, and nothing of the mastery under it.
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(mastery).not.toHaveBeenCalled();
  });

  it("prices whichever tier the server says unlocks it", async () => {
    progress.mockResolvedValue({ locked: true, unlocksWith: "monthly_25" });
    await open();

    expect(page()).toHaveTextContent("The ₦6,999 tier shows you the picture");
  });

  it.each([
    ["the tiers cannot be read", () => tiers.mockRejectedValue(new ApiError(503, "HTTP 503"))],
    ["no tier has that key", () => progress.mockResolvedValue({ locked: true, unlocksWith: "monthly_40" })],
    ["the tier has no price", () => progress.mockResolvedValue({ locked: true, unlocksWith: "free" })],
    ["it names no tier", () => progress.mockResolvedValue({ locked: true })],
  ])("says nothing when %s - never a price of ours", async (_, arrange) => {
    progress.mockResolvedValue(LOCKED);
    arrange();
    await open();

    expect(page().dataset.meProgress).toBe("unshown:unpriced");
    expect(page().textContent).toBe("");
  });
});

describe("unlocked", () => {
  it("with nothing reached and no concept: 29's /me Progress empty state", async () => {
    await open();

    expect(page().dataset.meProgress).toBe("nothing-yet");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Progress");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Your progress will show here as you complete lessons",
    );
  });

  it.each([
    ["a concept in the mastery read", () => mastery.mockResolvedValue({ concepts: [CONCEPT] })],
    [
      "a level reached in the window",
      () =>
        progress.mockResolvedValue({
          ...OPEN,
          events: [
            {
              conceptId: "c-1",
              conceptName: "Osmosis",
              level: "application",
              reachedAt: "2026-11-20T10:00:00Z",
            },
          ],
        }),
    ],
  ])("with %s: held for ME-D2 - nothing drawn, and never the empty line", async (_, arrange) => {
    arrange();
    await open();

    expect(page().dataset.meProgress).toBe("unshown:held");
    expect(page().textContent).toBe("");
    expect(page()).not.toHaveTextContent("Osmosis");
  });
});

describe("a read that fails", () => {
  it.each([
    ["progress", () => progress.mockRejectedValue(new ApiError(503, "HTTP 503"))],
    ["mastery", () => mastery.mockRejectedValue(new ApiError(503, "HTTP 503"))],
  ])("%s: nothing drawn", async (_, arrange) => {
    arrange();
    await open();

    expect(page().dataset.meProgress).toBe("unshown:unread");
    expect(page().textContent).toBe("");
  });
});
