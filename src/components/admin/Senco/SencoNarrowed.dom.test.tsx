import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { AttentionFlag } from "@/lib/api/intelligence";

/**
 * S27 (backend b9142de): each list says whether it was narrowed for this
 * viewer (`X-Narrowed`), and its word decides whether a flag count is a total
 * - the holder rule stands only where the header did not arrive.
 */

const { holders, said } = vi.hoisted(() => ({
  holders: vi.fn(),
  said: { flags: null as boolean | null },
}));

const flag: AttentionFlag = {
  id: "f1",
  studentId: "s-1",
  flagType: "pacing",
  description: "Something worth a look",
  generatedAt: "2026-09-01T00:00:00Z",
  acknowledged: false,
};

vi.mock("@/lib/api/intelligence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/intelligence")>();
  return {
    ...actual,
    intelligenceApi: {
      ...actual.intelligenceApi,
      allFlags: async () => ({ flags: [flag], complete: true, narrowed: said.flags }),
    },
  };
});
vi.mock("@/lib/api/escalations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/escalations")>();
  return {
    ...actual,
    escalationsApi: { ...actual.escalationsApi, allOpen: async () => ({ open: [], complete: true, narrowed: null }) },
  };
});
vi.mock("@/lib/api/learningSupport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/learningSupport")>();
  return {
    ...actual,
    learningSupportApi: { ...actual.learningSupportApi, holders: () => holders() },
  };
});
vi.mock("@/lib/api/classes", () => ({ classesApi: { list: async () => [] } }));
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return { ...actual, studentsApi: { ...actual.studentsApi, list: async () => [] } };
});
vi.mock("@/lib/api/teachers", () => ({ teachersApi: { list: async () => [] } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { SencoView } from "./SencoView";

beforeEach(() => {
  said.flags = null;
});

describe("the flags count, on the server's word (S27)", () => {
  it("is a total for a viewer whose flags the server did not narrow, holder or not", async () => {
    holders.mockResolvedValue({ holders: [], viewerHoldsIt: false });
    said.flags = false;
    render(<SencoView />);

    expect(await screen.findByText("1 to look at")).toBeInTheDocument();
    expect(screen.queryByText(/At least 1 to look at/)).toBeNull();
  });

  it("is a floor where the server says it narrowed them, even for a holder", async () => {
    holders.mockResolvedValue({ holders: [], viewerHoldsIt: true });
    said.flags = true;
    render(<SencoView />);

    expect(await screen.findByText("At least 1 to look at")).toBeInTheDocument();
  });

  it("keeps the holder rule where the header did not arrive", async () => {
    holders.mockResolvedValue({ holders: [], viewerHoldsIt: false });
    render(<SencoView />);

    expect(await screen.findByText("At least 1 to look at")).toBeInTheDocument();
  });
});
