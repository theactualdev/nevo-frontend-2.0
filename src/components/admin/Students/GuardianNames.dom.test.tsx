import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { AdminStudentRow } from "@/lib/api/students";
import { StudentsView } from "./StudentsView";

/**
 * D07's Parent / guardian column (L48, Lydia 25 Nov: "Confirmed, they may
 * show"), from `guardianNames` on each Students row (S19, backend b9142de).
 * Names only - the read sends no guardian's email - and nothing where a
 * child has none, or the read says nothing.
 */

vi.mock("@/context/PermissionContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/context/PermissionContext")>();
  const { createContext } = await import("react");
  return {
    ...actual,
    PermissionContext: createContext({
      scopes: ["roster"],
      resolved: true,
      status: "ready",
      refresh: () => {},
    } as never),
  };
});

const rows: AdminStudentRow[] = [
  {
    id: "s1",
    name: "Chisom Eze",
    loginIdentifier: "chisom",
    status: "active",
    ageBand: "11-14",
    consent: { status: "confirmed", actorId: null, actorName: null, timestamp: null, channel: null },
    guardianNames: ["Ngozi Eze", "Emeka Eze"],
  },
  {
    id: "s2",
    name: "Tunde Bello",
    loginIdentifier: "tunde",
    status: "active",
    ageBand: "11-14",
    consent: { status: "confirmed", actorId: null, actorName: null, timestamp: null, channel: null },
  },
];

vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: { ...actual.studentsApi, list: async () => rows, parentLinks: async () => [] },
  };
});
vi.mock("@/lib/api/classes", () => ({ classesApi: { list: async () => [] } }));
vi.mock("@/lib/api/ageChecks", () => ({ ageChecksApi: { held: async () => [] } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("the Students list's Parent / guardian column", () => {
  it("is headed as D07 heads it, and names each child's guardians", async () => {
    render(<StudentsView />);

    await screen.findByText("Chisom Eze");
    expect(screen.getByText("Parent / guardian")).toBeInTheDocument();
    expect(screen.getByText("Ngozi Eze, Emeka Eze")).toBeInTheDocument();
  });

  it("names no one for a child the read gives none", async () => {
    render(<StudentsView />);

    const row = (await screen.findByText("Tunde Bello")).closest("button")!;
    expect(row.textContent).not.toMatch(/Eze/);
  });
});
