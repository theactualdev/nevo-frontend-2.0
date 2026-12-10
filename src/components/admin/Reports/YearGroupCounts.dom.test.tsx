import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { chooseOption, optionNames } from "@/test/nevoSelect";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { ConceptYearGroups, ReportConcepts } from "@/lib/api/analytics";

const h = vi.hoisted(() => ({ concepts: vi.fn(), counts: vi.fn() }));
vi.mock("@/lib/api/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/analytics")>();
  return {
    ...actual,
    analyticsApi: {
      ...actual.analyticsApi,
      getReportConcepts: () => h.concepts(),
      getConceptYearGroups: (id: string) => h.counts(id),
    },
  };
});

import { YearGroupCountsView, YEAR_GROUP_COUNT_HEADS } from "./YearGroupCountsView";

/**
 * D09d, Year Group Counts, as Lydia ruled it on 8 Dec (§3 to §6) and as
 * Teslim's S122 sends it (live at a5b5804): one concept at a time, a row per
 * year group, a child counted at every level reached, a "Not yet at any
 * level" column, reading counted where it is likely in the way, and a
 * withheld row saying "Too few to report" - no number, dash or zero.
 * Nothing is computed here: every count is the server's.
 */

const CONCEPTS: ReportConcepts = {
  concepts: [
    { conceptId: "c-eq", conceptName: "Equivalent fractions" },
    { conceptId: "c-pv", conceptName: "Place value to 10,000" },
  ],
};

const counts = (over: Partial<ConceptYearGroups> = {}): ConceptYearGroups => ({
  conceptId: "c-eq",
  conceptName: "Equivalent fractions",
  rows: [
    {
      yearGroup: "JSS 1",
      suppressed: false,
      counts: { knowingAndUnderstanding: 24, application: 19, analysisAndEvaluation: 11, notYet: 4, reading: 6 },
    },
    { yearGroup: "JSS 2", suppressed: true, withheldLabel: "Too few to report" },
    {
      yearGroup: "JSS 3",
      suppressed: false,
      counts: { knowingAndUnderstanding: 22, application: 20, analysisAndEvaluation: 3, notYet: 0, reading: 9 },
    },
  ],
  ...over,
});

beforeEach(() => {
  h.concepts.mockReset().mockResolvedValue(CONCEPTS);
  h.counts.mockReset().mockImplementation((id: string) =>
    Promise.resolve(
      id === "c-pv"
        ? counts({
            conceptId: "c-pv",
            conceptName: "Place value to 10,000",
            rows: [
              {
                yearGroup: "JSS 1",
                suppressed: false,
                counts: { knowingAndUnderstanding: 30, application: 12, analysisAndEvaluation: 5, notYet: 2, reading: 1 },
              },
            ],
          })
        : counts(),
    ),
  );
});

const rowOf = async (group: string) => {
  const label = await screen.findByText(group);
  return label.closest("[data-year-group]") as HTMLElement;
};

describe("D09d, Year Group Counts", () => {
  it("is a view of Reports, marked current, beside the other two", async () => {
    render(<YearGroupCountsView />);
    const views = await screen.findByRole("navigation", { name: "Reports" });
    expect(within(views).getByRole("link", { name: "By year group" })).toHaveAttribute("aria-current", "page");
    expect(within(views).getByRole("link", { name: "By year group" })).toHaveAttribute(
      "href",
      "/admin/reports/year-groups",
    );
    expect(within(views).getByRole("link", { name: "Cohort analytics" })).toHaveAttribute("href", "/admin/reports");
    expect(within(views).getByRole("link", { name: "School transformation" })).toHaveAttribute(
      "href",
      "/admin/reports/transformation",
    );
  });

  it("says what it counts in the frame's heading and lead", async () => {
    render(<YearGroupCountsView />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "How many children, by year group" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("How many children in each year group have reached each level. One concept at a time."),
    ).toBeInTheDocument();
  });

  it("offers the server's concepts in its order and reads the first one", async () => {
    render(<YearGroupCountsView />);
    const picker = await screen.findByRole("combobox", { name: "Concept" });
    await waitFor(() => expect(h.counts).toHaveBeenCalledWith("c-eq"));
    expect(optionNames(picker)).toEqual(["Equivalent fractions", "Place value to 10,000"]);
    expect(picker).toHaveTextContent("Equivalent fractions");
  });

  it("heads the columns as Lydia ruled: levels reached, Not yet at any level, Reading likely in the way", async () => {
    render(<YearGroupCountsView />);
    await rowOf("JSS 1");
    expect(YEAR_GROUP_COUNT_HEADS).toEqual([
      "Reached knowing and understanding",
      "Reached application",
      "Reached analysis and evaluation",
      "Not yet at any level",
      "Reading likely in the way",
    ]);
    const heads = screen.getByTestId("year-group-count-heads");
    expect(within(heads).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Year group",
      ...YEAR_GROUP_COUNT_HEADS,
    ]);
  });

  it("draws every count the server sent, in the heads' order, a three and a zero included", async () => {
    render(<YearGroupCountsView />);
    const jss1 = await rowOf("JSS 1");
    expect(within(jss1).getAllByRole("cell").map((c) => c.textContent)).toEqual(["24", "19", "11", "4", "6"]);
    const jss3 = await rowOf("JSS 3");
    expect(within(jss3).getAllByRole("cell").map((c) => c.textContent)).toEqual(["22", "20", "3", "0", "9"]);
  });

  it("keeps a withheld row's place and label, and puts the server's words where the counts would be", async () => {
    render(<YearGroupCountsView />);
    const jss2 = await rowOf("JSS 2");
    expect(jss2).toHaveTextContent("Too few to report");
    expect(jss2).toHaveTextContent(
      "Nevo reports a year group only where there are enough children for the figure to describe the group rather than individuals.",
    );
    // One cell where the five counts would be, and no number, dash or zero in it.
    const cells = within(jss2).getAllByRole("cell");
    expect(cells).toHaveLength(1);
    expect(visibleText(cells[0])).not.toMatch(/\d|–|—/);
    expect(jss2).not.toHaveTextContent("Not reported for this year group");
  });

  it("reads another concept when one is chosen, and draws its rows", async () => {
    render(<YearGroupCountsView />);
    await rowOf("JSS 2");
    await chooseOption(screen.getByRole("combobox", { name: "Concept" }), "Place value to 10,000");
    await waitFor(() => expect(h.counts).toHaveBeenLastCalledWith("c-pv"));
    const jss1 = await rowOf("JSS 1");
    await waitFor(() =>
      expect(within(jss1).getAllByRole("cell").map((c) => c.textContent)).toEqual(["30", "12", "5", "2", "1"]),
    );
    expect(screen.queryByText("JSS 2")).toBeNull();
  });

  it("draws the frame's empty state when no concept has data, and reads no counts", async () => {
    h.concepts.mockResolvedValue({ concepts: [] });
    render(<YearGroupCountsView />);
    expect(
      await screen.findByRole("heading", { name: "Counts appear once a class has worked through a concept" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Each year group gets a row, with how many children reached each level. Nothing to prepare in the meantime.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Concept" })).toBeNull();
    expect(h.counts).not.toHaveBeenCalled();
  });

  it("draws the empty state when the server sends no rows for the concept", async () => {
    h.counts.mockResolvedValue(counts({ rows: [] }));
    render(<YearGroupCountsView />);
    expect(
      await screen.findByRole("heading", { name: "Counts appear once a class has worked through a concept" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("year-group-count-heads")).toBeNull();
  });

  it("offers a retry when a read fails, and says no access on a 403", async () => {
    h.concepts.mockRejectedValueOnce(new Error("down"));
    const first = render(<YearGroupCountsView />);
    await waitFor(() => expect(visibleText(first.container)).toMatch(/the year-group counts/));
    screen.getByRole("button", { name: "Try again" }).click();
    await waitFor(() => expect(h.counts).toHaveBeenCalledWith("c-eq"));
    first.unmount();

    h.concepts.mockRejectedValueOnce(new ApiError(403, "forbidden"));
    const { container } = render(<YearGroupCountsView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/don't have access to the year-group counts/));
  });

  it("owns a failed counts read with its own retry, keeping the picker", async () => {
    h.counts.mockRejectedValueOnce(new Error("down"));
    render(<YearGroupCountsView />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("combobox", { name: "Concept" })).toBeInTheDocument();
    retry.click();
    await rowOf("JSS 1");
    expect(h.counts).toHaveBeenCalledTimes(2);
  });
});
