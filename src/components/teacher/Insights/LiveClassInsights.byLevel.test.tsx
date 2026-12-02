import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const { useClassInsights, masteryByLevel } = vi.hoisted(() => ({
  useClassInsights: vi.fn(),
  masteryByLevel: vi.fn(),
}));
vi.mock("@/hooks/useClassInsights", () => ({ useClassInsights }));
vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return { ...actual, classesApi: { ...actual.classesApi, masteryByLevel: (id: string) => masteryByLevel(id) } };
});

import { clearSession, setSession } from "@/lib/auth/session";
const { CLASS_BY_LEVEL, LiveClassInsights } = await import("./LiveClassInsights");

/**
 * C09 by level (S60), HELD until a real class has data (L98): with the switch
 * off the bars stand and the class read is never made; on, the class's state
 * per level per concept, drawn by the pupil's By Level component.
 */

const CLASS = { classId: "c9", className: "Year 7 Maths" };

const state = () => ({
  misconceptions: [],
  concepts: [{ conceptId: "k1", name: "Ratios", understanding: 0.6, reading: 0.4 }],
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
});

beforeEach(() => {
  useClassInsights.mockReset().mockReturnValue(state());
  masteryByLevel.mockReset();
  clearSession();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
});

describe("C09 by level, held (S60)", () => {
  it("is off: the bars stand, and the class read is never made", () => {
    expect(CLASS_BY_LEVEL).toBe(false);
    render(<LiveClassInsights {...CLASS} />);

    expect(screen.getByText("Ratios")).toBeInTheDocument();
    expect(screen.queryByText("Knowing and understanding")).toBeNull();
    expect(masteryByLevel).not.toHaveBeenCalled();
  });

  it("switched on, draws the class's state per level from the class read", async () => {
    masteryByLevel.mockResolvedValue({
      classId: "c9",
      concepts: [
        {
          conceptId: "k1",
          conceptName: "Ratios",
          levels: { knowing_and_understanding: "reached", application: "working" },
          reading: "support",
        },
      ],
    });
    render(<LiveClassInsights {...CLASS} byLevel />);

    expect(await screen.findByText("Knowing and understanding")).toBeInTheDocument();
    expect(masteryByLevel).toHaveBeenCalledWith("c9");
    expect(screen.getByText("Reached")).toBeInTheDocument();
    expect(screen.getByText("Working at it")).toBeInTheDocument();
    // The bars' intro describes two tracks: untrue over this view.
    expect(screen.queryByText(/on two tracks/)).toBeNull();
  });

  it("keeps the bars where the class read sends no concepts", async () => {
    masteryByLevel.mockResolvedValue({ classId: "c9", concepts: [] });
    render(<LiveClassInsights {...CLASS} byLevel />);

    await waitFor(() => expect(masteryByLevel).toHaveBeenCalled());
    expect(screen.getByText("Ratios")).toBeInTheDocument();
    expect(screen.queryByText("Knowing and understanding")).toBeNull();
  });
});
