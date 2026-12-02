import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { LearnerProfileView } from "./LearnerProfileView";

/**
 * D08b's "Profile built from {n} lessons" under the learner's name (Lydia's
 * L28: completed lessons, all time - S25's `completedLessonCount` on
 * GET /students/{id}/profile, live b9142de). None finished, or a read that
 * didn't answer, draws no line.
 */

const profile = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("@/lib/api/accommodationHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/accommodationHistory")>()),
  accommodationHistoryApi: {
    forStudent: async () => ({ studentId: "s1", changes: [], adaptationsPerWeek: [] }),
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: {
      ...actual.studentsApi,
      get: async () => ({
        id: "s1",
        firstName: "Amara",
        lastName: "Obi",
        loginIdentifier: "NV-1",
        email: null,
        status: "active",
        ageBand: "11-14",
        classIds: [],
        firstUse: false,
        consent: { status: "confirmed", actorId: null, actorName: null, timestamp: null, channel: null },
      }),
      profile: () => profile.read(),
      accommodations: async () => null,
      adaptations: async () => [],
      mastery: async () => [],
    },
  };
});
vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return {
    ...actual,
    classesApi: { ...actual.classesApi, list: async () => [], classStudents: async () => [] },
  };
});

const read = (completedLessonCount: number) => ({
  student: { id: "s1", firstName: "Amara", lastName: "Obi" },
  profile: null,
  completedLessonCount,
  openFlagCount: 0,
});

beforeEach(() => {
  profile.read.mockReset();
});

describe("Profile built from {n} lessons (D08b, S25)", () => {
  it("says how many lessons the profile is built from, all time", async () => {
    profile.read.mockResolvedValue(read(14));
    render(<LearnerProfileView studentId="s1" />);
    expect(await screen.findByText("Profile built from 14 lessons")).toBeInTheDocument();
  });

  it("says one lesson in the singular", async () => {
    profile.read.mockResolvedValue(read(1));
    render(<LearnerProfileView studentId="s1" />);
    expect(await screen.findByText("Profile built from 1 lesson")).toBeInTheDocument();
  });

  it("draws no line for none finished, or when the read doesn't answer", async () => {
    profile.read.mockResolvedValue(read(0));
    const first = render(<LearnerProfileView studentId="s1" />);
    await waitFor(() => expect(profile.read).toHaveBeenCalled());
    await waitFor(() => expect(visibleText(first.container)).toMatch(/Amara/));
    expect(visibleText(first.container)).not.toMatch(/Profile built from/);
    first.unmount();

    profile.read.mockRejectedValue(new Error("403"));
    const second = render(<LearnerProfileView studentId="s1" />);
    await waitFor(() => expect(profile.read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(visibleText(second.container)).toMatch(/Amara/));
    expect(visibleText(second.container)).not.toMatch(/Profile built from/);
  });
});
