import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { AdminStudentDetail } from "@/lib/api/students";
import { StudentDetailView } from "./StudentDetailView";

/**
 * S31 (backend b9142de): D07b's enrolled date - in the header and the
 * enrolment card - and each guardian's relationship, "Primary contact" and
 * last active, from the record's `enrolledAt` and `guardians`. A record that
 * sends none of them keeps today's page.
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

const h = vi.hoisted(() => ({ extra: {} as Partial<AdminStudentDetail> }));

vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: {
      ...actual.studentsApi,
      get: async () => ({
        id: "s1",
        firstName: "Amara",
        lastName: "Okafor",
        loginIdentifier: "amara.okafor",
        email: null,
        status: "active",
        ageBand: "11-14",
        classIds: [],
        firstUse: false,
        consent: {
          status: "confirmed",
          actorId: null,
          actorName: "Ngozi Okafor",
          timestamp: "2026-07-03T09:00:00Z",
          channel: "email",
        },
        ...h.extra,
      }),
      parentLinks: async () => [
        {
          id: "pl1",
          schoolId: "sch1",
          studentId: "s1",
          parentId: "p1",
          parentName: "Ngozi Okafor",
          parentContact: "ngozi.okafor@gmail.com",
          contactMethod: "email" as const,
          accountCreated: true,
        },
      ],
    },
  };
});
vi.mock("@/lib/api/classes", () => ({
  classesApi: { list: async () => [], classStudents: async () => [] },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  h.extra = {};
});

describe("the student record, with what S31 sends", () => {
  it("says when the child was enrolled, in the header and the enrolment card", async () => {
    h.extra = { enrolledAt: "2026-07-03T08:00:00Z" };
    const { container } = render(<StudentDetailView studentId="s1" />);

    await waitFor(() => expect(visibleText(container)).toMatch(/No class · enrolled 3 July 2026/));
    expect(screen.getByText("Enrolled")).toBeInTheDocument();
  });

  it("names each guardian's relationship, the primary contact, and when they were last active", async () => {
    h.extra = {
      guardians: [
        {
          parentLinkId: "pl1",
          name: "Ngozi Okafor",
          relationship: "mother",
          primaryContact: true,
          accountCreated: true,
          lastActiveAt: new Date(Date.now() - 2 * 864e5).toISOString(),
        },
      ],
    };
    const { container } = render(<StudentDetailView studentId="s1" />);

    await waitFor(() => expect(screen.getByText("Mother")).toBeInTheDocument());
    expect(screen.getByText("Primary contact")).toBeInTheDocument();
    expect(visibleText(container)).toMatch(/ngozi\.okafor@gmail\.com · last active 2 days ago/);
  });

  it("keeps today's page where the record sends none of it", async () => {
    const { container } = render(<StudentDetailView studentId="s1" />);

    await waitFor(() => expect(visibleText(container)).toMatch(/ngozi\.okafor@gmail\.com/));
    expect(visibleText(container)).not.toMatch(/enrolled|Primary contact|last active/i);
  });
});
