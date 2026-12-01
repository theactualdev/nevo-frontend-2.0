import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ParentChild } from "@/lib/api/parent";

const { myChildren, subjectProgress, getSession, learningEvidence } = vi.hoisted(() => ({
  myChildren: vi.fn(),
  subjectProgress: vi.fn(),
  getSession: vi.fn(),
  learningEvidence: vi.fn(),
}));

// Replaced wholesale - see ParentDataManagement.test.tsx for why importOriginal
// deadlocks the jsdom worker here.
vi.mock("@/lib/api/parent", () => ({
  parentApi: { myChildren, subjectProgress, learningEvidence },
}));
vi.mock("@/lib/auth/session", () => ({ getSession }));

import { ParentHome } from "./ParentHome";

/*
 * WAIT CHEAPLY, THEN ASSERT THE ROLE ONCE. The home's lines land after TWO
 * reads (the children, then this child's), and `findByRole` recomputes the
 * whole tree's accessibility on every poll - slow in jsdom, so on a loaded
 * machine it ran out the default 1s and failed at random (check 4, 9 Nov).
 * `findByText` polls cheaply, with room to wait; the link is then checked by
 * role, once.
 */
const SLOW_READS = { timeout: 5000 };

/**
 * D02b's way in, as D02 draws it (parent-57): "See what's changed since you
 * last looked" - only when the server has strengthened something for this
 * child since this guardian last looked (S57's lastViewedAt). The home's read
 * isn't a visit: it asks markViewed=false. Nothing new, or a read that
 * failed: no line (rule 5).
 */
const LINE = "See what’s changed since you last looked";

const CHILD: ParentChild = {
  studentId: "s-1",
  firstName: "Amara",
  lastName: "Okafor",
  status: "active",
  schoolId: "sc-1",
  schoolName: "Brightgate Academy",
};

const empty = { studentId: "s-1", strengthenedConcepts: [], scheduledReturns: [], outOfSchoolLearning: [] };

beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockReturnValue({ token: "t", expiresAt: "2026-12-01T00:00:00Z", userId: "p-1", role: "parent_guardian" });
  myChildren.mockResolvedValue([CHILD]);
  subjectProgress.mockResolvedValue({
    studentId: "s-1",
    window: { startsOn: "2026-10-05", endsOn: "2026-10-11", state: "in_term", inProgress: false },
    subjects: [],
  });
  learningEvidence.mockResolvedValue(empty);
});

describe("the way to what a child has strengthened", () => {
  it("appears in D02's words the first time there is something to show, and the look isn't a visit", async () => {
    learningEvidence.mockResolvedValue({
      ...empty,
      strengthenedConcepts: [
        { conceptId: "c1", conceptName: "Equivalent fractions", recordedAt: "2026-11-01T10:00:00Z" },
      ],
      lastViewedAt: null,
    });
    render(<ParentHome />);
    await screen.findByText(LINE, undefined, SLOW_READS);
    expect(screen.getByRole("link", { name: LINE })).toHaveAttribute(
      "href",
      "/parent-portal/changes?child=s-1",
    );
    expect(learningEvidence).toHaveBeenCalledWith("s-1", { markViewed: false });
  });

  it("appears when something was strengthened after the last look", async () => {
    learningEvidence.mockResolvedValue({
      ...empty,
      strengthenedConcepts: [
        { conceptId: "c1", conceptName: "Equivalent fractions", recordedAt: "2026-10-01T10:00:00Z" },
        { conceptId: "c2", conceptName: "Diffusion", recordedAt: "2026-11-20T10:00:00Z" },
      ],
      lastViewedAt: "2026-11-10T09:00:00Z",
    });
    render(<ParentHome />);
    expect(await screen.findByRole("link", { name: LINE }, SLOW_READS)).toBeInTheDocument();
  });

  it("is absent when nothing is new since the last look", async () => {
    learningEvidence.mockResolvedValue({
      ...empty,
      strengthenedConcepts: [
        { conceptId: "c1", conceptName: "Equivalent fractions", recordedAt: "2026-10-01T10:00:00Z" },
      ],
      lastViewedAt: "2026-11-10T09:00:00Z",
    });
    render(<ParentHome />);
    await waitFor(() => expect(learningEvidence).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("link", { name: LINE })).toBeNull();
  });

  it("is absent when nothing is strengthened", async () => {
    render(<ParentHome />);
    await waitFor(() => expect(learningEvidence).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("link", { name: LINE })).toBeNull();
  });

  it("is absent when the read fails", async () => {
    learningEvidence.mockRejectedValue(new Error("down"));
    render(<ParentHome />);
    await waitFor(() => expect(learningEvidence).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("link", { name: LINE })).toBeNull();
  });
});
