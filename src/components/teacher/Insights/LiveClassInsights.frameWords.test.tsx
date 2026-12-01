import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { useClassInsights } = vi.hoisted(() => ({ useClassInsights: vi.fn() }));
vi.mock("@/hooks/useClassInsights", () => ({ useClassInsights }));

const { LiveClassInsights } = await import("./LiveClassInsights");

/**
 * C09's own words, their true part only (audit tc-086, tc-090, tc-094; Hub,
 * 1 Dec). Never new words: where a frame sentence would be untrue, it is
 * left out, and where the frame draws nothing, ours stay.
 */

const CLASS = { classId: "c9", className: "Year 7 Maths" };

const state = (over: Record<string, unknown> = {}) => ({
  misconceptions: [],
  concepts: [],
  flags: [],
  loading: false,
  failed: false,
  state: null,
  summary: null,
  lookingAhead: null,
  gathering: false,
  settledWeek: false,
  narrativeFailed: false,
  sectionFailed: { misconceptions: false, mastery: false, flags: false },
  ...over,
});

const misconception = (over: Record<string, unknown> = {}) => ({
  conceptId: "k1",
  conceptName: "algebraic fractions",
  description: "Adding the numerators and denominators straight across.",
  studentCount: 5,
  pattern: "same method",
  ...over,
});

beforeEach(() => {
  useClassInsights.mockReset();
});

describe("Still gathering", () => {
  it("says the frame's body without the parts that can be untrue", () => {
    useClassInsights.mockReturnValue(state({ gathering: true }));
    render(<LiveClassInsights {...CLASS} />);

    expect(
      screen.getByText("Once students have a few sessions behind them, the summary and flags will appear here."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/started recently|recommendations|anything worth a look/)).toBeNull();
  });
});

describe("the misconception card", () => {
  it("is titled as C09 titles it", () => {
    useClassInsights.mockReturnValue(state({ misconceptions: [misconception()] }));
    render(<LiveClassInsights {...CLASS} />);

    expect(
      screen.getByRole("heading", { name: "Common misconception in algebraic fractions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("A shared sticking point")).toBeNull();
  });

  it("keeps our words for the further ones, which the frame does not draw", () => {
    useClassInsights.mockReturnValue(
      state({
        misconceptions: [
          misconception(),
          misconception({ conceptId: "k2", conceptName: "ratio", studentCount: 3 }),
        ],
      }),
    );
    render(<LiveClassInsights {...CLASS} />);

    expect(screen.getByText("ratio")).toBeInTheDocument();
    expect(screen.queryByText("Common misconception in ratio")).toBeNull();
  });
});

describe("Where the class stands", () => {
  it("is introduced in C09's words, without the sentence that names maths", () => {
    useClassInsights.mockReturnValue(
      state({
        concepts: [{ conceptId: "k1", name: "Equivalent fractions", understanding: 64, reading: 52, studentCount: 18 }],
      }),
    );
    render(<LiveClassInsights {...CLASS} />);

    expect(
      screen.getByText(
        "Class average for each concept, on two tracks: understanding, and the reading load underneath it.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/not the maths|pull apart|reading itself is shaping/)).toBeNull();
  });
});
