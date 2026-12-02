import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { AdaptationLogView } from "./AdaptationLogView";

/**
 * AN EMPTY STATE HAS TO NAME EVERY FILTER THAT COULD BE CAUSING IT.
 *
 * This branch discriminated on the class filter alone, so an admin who had
 * narrowed to one KIND of adaptation and found nothing was told "No
 * adaptations were made in the last 30 days" - a flat statement about their
 * school, produced by a control they had set two rows above - and was offered
 * no way back from it. The kind filter arrived after the branch was written
 * and nothing here noticed.
 */

const log = vi.fn();

vi.mock("@/lib/api/schoolIntelligence", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api/schoolIntelligence")>();
  return {
    ...actual,
    schoolIntelligenceApi: {
      ...actual.schoolIntelligenceApi,
      adaptationLog: (q: unknown) => log(q),
    },
  };
});

vi.mock("@/lib/api/classes", () => ({
  classesApi: { list: async () => [] },
}));

const empty = { events: [], total: 0, limit: 20, offset: 0 };

beforeEach(() => {
  log.mockReset();
  log.mockResolvedValue(empty);
});

function chip(container: HTMLElement, label: string) {
  return Array.from(container.querySelectorAll("button")).find(
    (b) => (b.textContent ?? "").trim() === label,
  );
}

/** The filtered-empty card, found by D21's heading. */
async function emptyCard(container: HTMLElement) {
  const heading = await waitFor(() => {
    const h = Array.from(container.querySelectorAll("h3")).find((e) =>
      /Nothing matches these filters/.test(e.textContent ?? ""),
    );
    expect(h).toBeTruthy();
    return h!;
  });
  return heading.parentElement!;
}

describe("the filtered-empty state", () => {
  it("names the kind filter when one is set", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );

    fireEvent.click(chip(container, "Suggested a break")!);
    // D21's heading (admin-insight-068).
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing matches these filters/),
    );
    expect(visibleText(container)).toMatch(/Try widening the filters\./);
    // And never the flat claim about the whole school.
    expect(visibleText(container)).toMatch(/No adaptations of that kind/);
  });

  it("offers a way back out of it", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );

    fireEvent.click(chip(container, "Suggested a break")!);
    // D21's one way out.
    await waitFor(() => expect(chip(container, "Clear filters")).toBeTruthy());

    fireEvent.click(chip(container, "Clear filters")!);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );
    expect(visibleText(container)).not.toMatch(/of that kind/);
  });

  // D21 draws "Clear filters" in the empty state itself, not only in the bar
  // above it, and wires the two to one reset (admin-insight-068). Scoped to the
  // card, so the bar's button cannot answer for it.
  it("carries its own Clear filters, and it is the bar's reset", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );

    fireEvent.click(chip(container, "Suggested a break")!);
    const card = await emptyCard(container);
    expect(
      Array.from(card.querySelectorAll("button")).map((b) => (b.textContent ?? "").trim()),
    ).toEqual(["Clear filters"]);

    fireEvent.click(card.querySelector("button")!);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );
    // Every filter is back where the page opened, so the bar's reset hides too.
    expect(chip(container, "Clear filters")).toBeUndefined();
  });

  // D21 draws that way out as the screen's navy primary, with an x (Hub,
  // 1 Dec). Lydia's one navy: the chips above are navy where SELECTED, which
  // says what is set (aria-pressed); no other ACTION on the page is navy.
  it("draws Clear filters as the page's one navy action, with D21's x", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );

    fireEvent.click(chip(container, "Suggested a break")!);
    const clear = (await emptyCard(container)).querySelector("button")!;
    expect(clear.className).toMatch(/(^|\s)bg-nevo-navy(\s|$)/);
    expect(clear.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    expect((clear.textContent ?? "").trim()).toBe("Clear filters");

    const navyActions = Array.from(container.querySelectorAll("button, a")).filter(
      (b) =>
        /(^|\s)bg-nevo-navy(\s|$)/.test(b.className) &&
        !b.hasAttribute("aria-pressed") &&
        b.getAttribute("role") !== "combobox",
    );
    expect(navyActions).toEqual([clear]);
  });

  // The bar's own Clear filters carries D21's x too - as navy TEXT, never
  // filled, so the empty state's stays the one navy primary (Hub, 1 Dec).
  it("puts D21's x on the bar's Clear filters, which stays text", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing to show for this range/),
    );

    fireEvent.click(chip(container, "Suggested a break")!);
    const card = await emptyCard(container);
    const bar = Array.from(container.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "Clear filters" && !card.contains(b),
    );
    expect(bar).toBeTruthy();
    expect(bar!.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    expect(bar!.className).toMatch(/(^|\s)text-nevo-navy(\s|$)/);
    expect(bar!.className).not.toMatch(/(^|\s)bg-nevo-navy(\s|$)/);
  });

  it("keeps the unfiltered wording when nothing is set", async () => {
    const { container } = render(<AdaptationLogView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        /No adaptations were made in the last/,
      ),
    );
    expect(visibleText(container)).not.toMatch(/of that kind/);
    expect(chip(container, "Clear filters")).toBeUndefined();
  });
});
