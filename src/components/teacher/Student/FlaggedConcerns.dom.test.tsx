import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";

const { all } = vi.hoisted(() => ({ all: vi.fn() }));
vi.mock("@/lib/api/escalations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/escalations")>();
  return { ...actual, escalationsApi: { ...actual.escalationsApi, all } };
});

import { LearningSupportSection } from "./FlaggedConcerns";
import { clearSession, setSession } from "@/lib/auth/session";
import type { Escalation } from "@/lib/api/escalations";

/**
 * C20's "Flagged concerns" in a holder's Learning support section (audit
 * tc-161, 30 Nov). It waited on a teacher's read of escalations (B-4); the
 * Learning Support list has read them since, scoped by the server to one
 * child - so the profile says the concern a teacher raised, as C20 draws it.
 */

const FAILED = "We couldn’t load these just now. Nothing has changed for Amara, so you can try again in a moment.";

const concern = (over: Partial<Escalation> = {}): Escalation => ({
  id: "e-1",
  studentId: "s-1",
  studentFirstName: "Amara",
  teacherId: "t-1",
  teacherName: "Ms. Adeyemi",
  note: "Taking noticeably longer on written segments.",
  recentPicture: "",
  generatedAt: "2026-10-02T09:00:00Z",
  acknowledged: false,
  ...over,
});

const show = () =>
  render(
    <LearningSupportSection
      studentId="s-1"
      first="Amara"
      failedLine={FAILED}
      adaptations={<p>the adaptation history</p>}
    />,
  );

beforeEach(() => {
  all.mockReset();
  clearSession();
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
});

describe("a holder's Flagged concerns", () => {
  it("asks for this child's concerns, the server scoping them", async () => {
    all.mockResolvedValue({ concerns: [concern()], complete: true });
    show();

    await screen.findByRole("heading", { name: "Flagged concerns" });
    expect(all).toHaveBeenCalledWith(10, { studentId: "s-1" });
  });

  it("draws each as C20 does: who flagged it and when, their words, and who saw it", async () => {
    all.mockResolvedValue({
      concerns: [
        concern({ id: "e-1" }),
        concern({
          id: "e-2",
          teacherName: "Mr. Bello",
          note: "Quiet in group work.",
          generatedAt: "2026-09-20T09:00:00Z",
          acknowledged: true,
          acknowledgedByName: "Adaora",
          acknowledgedAt: "2026-10-12T09:00:00Z",
        }),
      ],
      complete: true,
    });
    const { container } = show();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    // Newest first.
    expect(visibleText(items[0])).toMatch(/^Flagged by Ms\. Adeyemi · 2 October "Taking noticeably longer on written segments\."$/);
    expect(within(items[0]).queryByText(/saw this/)).toBeNull();
    expect(visibleText(items[1])).toMatch(/Flagged by Mr\. Bello · 20 September/);
    expect(within(items[1]).getByText("Adaora from learning support saw this on 12 October.")).toBeInTheDocument();
    // The history the profile already drew stays above them.
    expect(visibleText(container)).toMatch(/Adaptation history the adaptation history Flagged concerns/);
  });

  it("adds the desktop lead's second sentence only where a concern exists", async () => {
    all.mockResolvedValue({ concerns: [concern()], complete: true });
    const { container } = show();

    await screen.findByRole("heading", { name: "Flagged concerns" });
    expect(visibleText(container)).toMatch(
      /The same record an administrator with the role sees for Amara\. What Nevo changed and why, and the concern a teacher raised\./,
    );
  });

  it("draws no Flagged concerns and claims none in the lead when the child has none", async () => {
    all.mockResolvedValue({ concerns: [], complete: true });
    const { container } = show();

    await waitFor(() => expect(all).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Flagged concerns" })).toBeNull());
    expect(visibleText(container)).not.toMatch(/the concern a teacher raised/);
  });

  it("says a failed read under the heading, in the profile's own words", async () => {
    all.mockRejectedValue(new Error("500"));
    show();

    expect(await screen.findByRole("heading", { name: "Flagged concerns" })).toBeInTheDocument();
    expect(screen.getByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByText(/the concern a teacher raised/)).toBeNull();
  });

  it("drops a row the server sent for another child rather than draw it here", async () => {
    all.mockResolvedValue({
      concerns: [concern(), concern({ id: "e-9", studentId: "s-2", note: "Someone else's concern." })],
      complete: true,
    });
    show();

    await screen.findByRole("heading", { name: "Flagged concerns" });
    expect(screen.queryByText(/Someone else/)).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("does not draw the frame's Visible to you only - other holders see it too", async () => {
    all.mockResolvedValue({ concerns: [concern()], complete: true });
    show();

    await screen.findByRole("heading", { name: "Flagged concerns" });
    expect(screen.queryByText(/Visible to you only/)).toBeNull();
  });
});
