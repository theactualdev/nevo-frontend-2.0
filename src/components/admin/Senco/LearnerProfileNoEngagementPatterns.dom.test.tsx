import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { Accommodations } from "@/lib/api/students";
import { LearnerProfileView } from "./LearnerProfileView";

/**
 * L147 (Lydia, 8 Dec, §25): D08b's engagement patterns section is dropped -
 * "A format preference held against a named child is out under rule 1." She
 * was offered behaviour-only lines and chose the drop, so "What Nevo has
 * noticed" is drawn in no state: not from the roster's observations, not from
 * the accommodation record's signal names, and not as a failure or an empty
 * line. The roster is still read, for the child's look.
 */

const h = vi.hoisted(() => ({ roster: vi.fn(), accommodations: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/senco/s1",
}));
// The profile also draws the safeguarding line (d2c77636), which reads the
// safety events. Nothing is flagged here, so this test sees only the roster's
// refusal and never that read's own failure line.
vi.mock("@/lib/api/safety", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/safety")>();
  return { ...actual, safetyApi: { ...actual.safetyApi, events: async () => [] } };
});
// The profile also draws "What changed, and when" (2fa78571), which reads the
// accommodation history. An empty history keeps this test on the roster's
// refusal, never on that read's own failure line.
vi.mock("@/lib/api/accommodationHistory", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/accommodationHistory")>();
  return {
    ...actual,
    accommodationHistoryApi: {
      ...actual.accommodationHistoryApi,
      forStudent: async (studentId: string) => ({ studentId, changes: [], adaptationsPerWeek: [] }),
    },
  };
});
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
        loginIdentifier: "NV-1",
        email: null,
        status: "active",
        ageBand: "11-14",
        classIds: ["c1"],
        firstUse: false,
        consent: { status: "confirmed", actorId: null, actorName: null, timestamp: null, channel: null },
      }),
      accommodations: () => h.accommodations(),
      mastery: async () => [],
      adaptations: async () => [],
    },
    // Below the server's floor, so help-seeking draws nothing of its own.
    conversationEvidenceApi: {
      forStudent: async () => ({
        studentId: "s1",
        periodDays: 14,
        interactionCount: 0,
        categories: {},
        privacy: "withheld_below_minimum",
        minimumInteractions: 3,
      }),
    },
  };
});
vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return {
    ...actual,
    classesApi: {
      ...actual.classesApi,
      list: async () => [
        {
          id: "c1",
          name: "JSS 2A",
          code: null,
          yearGroup: "jss2",
          source: null,
          subjects: [],
          studentCount: 1,
          section: null,
          academicSession: null,
          capacity: null,
          teacherCount: 0,
          teachers: [],
          archivedAt: null,
        },
      ],
      classStudents: (id: string) => h.roster(id),
    },
  };
});

/** The route's refusal, as v43 sends it. */
const REFUSED = new ApiError(403, "Forbidden", { detail: { code: "class_students_forbidden" } });

const withSignals = (frontendSignals: string[]): Accommodations => ({
  studentId: "s1",
  activeAccommodations: [],
  frontendSignals,
  signals: [],
  source: "inference",
  persistedAsLabel: false,
});

const onRoster = (observations: { pattern: string; count?: number | null }[]) => ({
  studentId: "s1",
  firstName: "Amara",
  lastName: "Okafor",
  displayName: "Amara Okafor",
  loginIdentifier: "NV-1",
  status: "active",
  profileStatus: "active",
  latestSessionAt: null,
  observations,
  seatContext: "active",
  consent: { status: "confirmed", actorId: null, actorName: null, timestamp: null, channel: null },
});

beforeEach(() => {
  h.roster.mockReset().mockRejectedValue(REFUSED);
  h.accommodations.mockReset().mockResolvedValue(withSignals([]));
});

/** Settled: the last section has drawn and the roster has been asked. */
async function settled(container: HTMLElement) {
  await screen.findByText("Concept mastery · dual-track");
  await waitFor(() => expect(h.roster).toHaveBeenCalledWith("c1"));
  return visibleText(container);
}

const NONE_OF_IT = [
  /What Nevo has noticed/i,
  /engagement pattern/i,
  /class roster/i,
  /Nothing consistent enough to describe/,
  /accommodation active/i,
  /signals on/i,
];

describe("L147: no engagement patterns on a learner's profile (D08b)", () => {
  it("draws none of the roster's observations, even with a window and a count", async () => {
    h.roster.mockResolvedValue([
      {
        ...onRoster([
          { pattern: "completed_lessons", count: 6 },
          { pattern: "tried_another_format", count: 2 },
        ]),
        observationWindowDays: 30,
      },
    ]);
    const { container } = render(<LearnerProfileView studentId="s1" />);
    const text = await settled(container);

    for (const re of NONE_OF_IT) expect(text).not.toMatch(re);
    expect(text).not.toMatch(/finishing lessons|more than one way|Tried another format/i);
    expect(text).not.toMatch(/6 lessons in the last 30 days/);
  });

  it("draws none of the accommodation record's signal names", async () => {
    h.accommodations.mockResolvedValue(
      withSignals(["attention_accommodation_active", "reading_accommodation_active"]),
    );
    const { container } = render(<LearnerProfileView studentId="s1" />);
    const text = await settled(container);

    for (const re of NONE_OF_IT) expect(text).not.toMatch(re);
  });

  it("says nothing when the roster route refuses this admin", async () => {
    const { container } = render(<LearnerProfileView studentId="s1" />);
    const text = await settled(container);

    for (const re of NONE_OF_IT) expect(text).not.toMatch(re);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says nothing when the roster read fails - it only carried the look", async () => {
    h.roster.mockRejectedValue(new ApiError(500, "down"));
    const { container } = render(<LearnerProfileView studentId="s1" />);
    const text = await settled(container);

    for (const re of NONE_OF_IT) expect(text).not.toMatch(re);
    expect(text).not.toMatch(/couldn.t read/i);
  });
});
