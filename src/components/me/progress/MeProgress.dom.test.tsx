import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { MeHeldWords } from "@/components/me/app/heldWords";

const { mastery, progress, tiers } = vi.hoisted(() => ({
  mastery: vi.fn(),
  progress: vi.fn(),
  tiers: vi.fn(),
}));
vi.mock("@/lib/api/me/progress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/progress")>();
  return { ...actual, meProgressApi: { mastery, progress } };
});
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers } };
});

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

import { MeProgress } from "./MeProgress";

/**
 * /me's Progress tab in Lydia's fallback (M23, 8 Dec): 57's locked panel,
 * concept rows with 58's chips, and 29's /me empty state. Contract:
 * `src/nevo/api/me_mastery.py` and `GET /me/tiers`, backend 67f0a00.
 */

const TIERS = {
  tiers: [
    { key: "free", name: "Free", lessonsPerMonth: 3, priceNaira: null, currency: "NGN", history: "none" },
    {
      key: "monthly_12",
      name: "Standard",
      lessonsPerMonth: 12,
      priceNaira: 2499,
      currency: "NGN",
      recommended: true,
      history: "rolling",
      historyDays: 90,
    },
    { key: "monthly_25", name: "Full", lessonsPerMonth: 25, priceNaira: 6999, currency: "NGN", history: "all" },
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
  held.words = {};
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

  it("prices whichever tier the server says unlocks it, with that tier's days of history (ME-K29)", async () => {
    const [free, twelve, twentyFive] = TIERS.tiers;
    tiers.mockResolvedValue({
      ...TIERS,
      tiers: [free, twelve, { ...twentyFive, history: "rolling", historyDays: 60 }],
    });
    progress.mockResolvedValue({ locked: true, unlocksWith: "monthly_25" });
    await open();

    expect(page()).toHaveTextContent("The ₦6,999 tier shows you the picture");
    expect(page()).toHaveTextContent("and how it has moved over the last 60 days.");
  });

  it.each([
    ["the tiers cannot be read", () => tiers.mockRejectedValue(new ApiError(503, "HTTP 503"))],
    ["no tier has that key", () => progress.mockResolvedValue({ locked: true, unlocksWith: "monthly_40" })],
    ["the tier has no price", () => progress.mockResolvedValue({ locked: true, unlocksWith: "free" })],
    ["it names no tier", () => progress.mockResolvedValue({ locked: true })],
    // "Over the last 90 days" would be untrue of a tier that shows all of it, days or not.
    [
      "the tier shows all of the history",
      () => {
        tiers.mockResolvedValue({
          ...TIERS,
          tiers: TIERS.tiers.map((t) => (t.key === "monthly_25" ? { ...t, historyDays: 90 } : t)),
        });
        progress.mockResolvedValue({ locked: true, unlocksWith: "monthly_25" });
      },
    ],
    [
      "the tier sends no days",
      () =>
        tiers.mockResolvedValue({
          ...TIERS,
          tiers: TIERS.tiers.map((t) => (t.key === "monthly_12" ? { ...t, historyDays: null } : t)),
        }),
    ],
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

  it("draws 29's figure cropped to the figure, so it stands at 29's height rather than inside its margin", async () => {
    await open();

    const art = page().querySelector("[data-empty-art] img");
    // next/image asks for it through its optimiser, by its own address.
    expect(decodeURIComponent(art?.getAttribute("src") ?? "")).toContain("/illustrations/empty-progress-cut.png");
  });

  it("with a level reached in the window and no concept: the timeline is held - nothing drawn, never the empty line", async () => {
    progress.mockResolvedValue({
      ...OPEN,
      events: [
        { conceptId: "c-1", conceptName: "Osmosis", level: "application", reachedAt: "2026-11-20T10:00:00Z" },
      ],
    });
    await open();

    expect(page().dataset.meProgress).toBe("unshown:held");
    expect(page().textContent).toBe("");
  });
});

describe("concept rows (M23)", () => {
  const rows = () => Array.from(page().querySelectorAll("li[data-concept]")) as HTMLElement[];
  const chips = (row: HTMLElement) =>
    Array.from(row.querySelectorAll("[data-chip]")).map((c) => `${c.textContent}:${(c as HTMLElement).dataset.chip}`);

  it("draws each concept by the server's name, with 58's chips named Knowing, Application, Analysis", async () => {
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    expect(page().dataset.meProgress).toBe("rows");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Progress");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Osmosis");
    expect(chips(rows()[0])).toEqual(["Knowing:reached", "Application:working"]);
    expect(page()).not.toHaveTextContent("Your progress will show here");
  });

  it("fills a level reached and outlines one being worked on, as 58 draws them", async () => {
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    const [reached, working] = Array.from(rows()[0].querySelectorAll("[data-chip]"));
    expect(reached).toHaveClass("bg-nevo-navy", "text-nevo-cream", "h-[34px]", "rounded-full", "text-[15px]");
    expect(reached).not.toHaveClass("border-nevo-violet");
    expect(working).toHaveClass("border-[1.5px]", "border-nevo-violet", "text-nevo-near-black", "h-[34px]");
    expect(working).not.toHaveClass("bg-nevo-navy");
    // Soft Violet is a border here, never a text colour.
    expect(page().innerHTML).not.toMatch(/text-nevo-violet(?!-text)/);
  });

  it("draws the levels lowest first, whatever order the server sends them in", async () => {
    mastery.mockResolvedValue({
      concepts: [
        {
          ...CONCEPT,
          levels: { analysis_and_evaluation: "working", knowing_and_understanding: "reached", application: "reached" },
        },
      ],
    });
    await open();

    expect(chips(rows()[0])).toEqual(["Knowing:reached", "Application:reached", "Analysis:working"]);
  });

  it("draws no chip for a level marked not, one with no entry, or a state it does not know", async () => {
    mastery.mockResolvedValue({
      concepts: [
        {
          ...CONCEPT,
          levels: { knowing_and_understanding: "reached", application: "not", analysis_and_evaluation: "mastered" },
        },
      ],
    });
    await open();

    expect(chips(rows()[0])).toEqual(["Knowing:reached"]);
    expect(page()).not.toHaveTextContent("Application");
    expect(page()).not.toHaveTextContent("Analysis");
  });

  it("draws a reading-only concept as its name alone", async () => {
    mastery.mockResolvedValue({
      concepts: [CONCEPT, { conceptId: "c-2", conceptName: "The water cycle", levels: {} }],
    });
    await open();

    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toHaveTextContent("The water cycle");
    expect(rows()[1].querySelectorAll("[data-chip]")).toHaveLength(0);
    expect(rows()[1].children).toHaveLength(1);
  });

  it("keeps the server's order, and leaves out a concept with no name - never a blank row", async () => {
    mastery.mockResolvedValue({
      concepts: [
        { conceptId: "c-3", conceptName: "Photosynthesis", levels: { knowing_and_understanding: "working" } },
        { conceptId: "c-4", conceptName: "  ", levels: { knowing_and_understanding: "reached" } },
        CONCEPT,
      ],
    });
    await open();

    expect(rows().map((r) => r.dataset.concept)).toEqual(["c-3", "c-1"]);
  });

  it("is only rows with no name to draw: the empty state", async () => {
    mastery.mockResolvedValue({ concepts: [{ conceptId: "c-4", conceptName: "", levels: {} }] });
    await open();

    expect(page().dataset.meProgress).toBe("nothing-yet");
  });

  it("draws no number, bar or percentage - two kinds of chip carry it", async () => {
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    progress.mockResolvedValue({
      ...OPEN,
      events: [{ conceptId: "c-1", conceptName: "Osmosis", level: "knowing_and_understanding", reachedAt: "2026-11-20T10:00:00Z" }],
    });
    await open();

    expect(page().textContent).not.toMatch(/[0-9%]/);
    expect(page().querySelector("[role='progressbar'], progress, meter")).toBeNull();
  });

  it("is never drawn on the free tier, where 57's locked panel stands", async () => {
    progress.mockResolvedValue(LOCKED);
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    expect(page().dataset.meProgress).toBe("locked");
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

describe("what a screen reader hears of a chip (Lydia, M43)", () => {
  const chipsOf = () => Array.from(page().querySelectorAll("[data-chip]")) as HTMLElement[];

  it("is the level's name alone until she words its state", async () => {
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    expect(chipsOf().map((c) => c.textContent)).toEqual(["Knowing", "Application"]);
  });

  it("is the name, then her word for reached or being worked on, heard and never drawn", async () => {
    held.words = { levelReached: "REACHED", levelWorking: "WORKING" };
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    const [reached, working] = chipsOf();
    expect(reached.textContent).toBe("Knowing, REACHED");
    expect(working.textContent).toBe("Application, WORKING");
    for (const chip of [reached, working]) {
      const heard = chip.querySelector("span") as HTMLElement;
      expect(heard).toHaveClass("sr-only");
    }
  });

  it("says no state for one word while the other has none", async () => {
    held.words = { levelReached: "REACHED" };
    mastery.mockResolvedValue({ concepts: [CONCEPT] });
    await open();

    expect(chipsOf().map((c) => c.textContent)).toEqual(["Knowing", "Application"]);
  });
});
