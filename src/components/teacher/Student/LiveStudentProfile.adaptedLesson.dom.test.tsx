import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const { sessionsState, useTeacherClasses } = vi.hoisted(() => ({
  sessionsState: { value: { sessions: [] as unknown[], total: 0, loading: false, failed: false } },
  useTeacherClasses: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/hooks/useStudentSessions", () => ({
  useStudentSessions: () => sessionsState.value,
  useStudentSession: () => ({ detail: null, loading: false, failed: false }),
}));
vi.mock("@/hooks/useStudentFlags", () => ({
  useStudentFlags: () => ({ noticed: [], loading: false, failed: false }),
}));
vi.mock("@/hooks/useTeacherClasses", () => ({ useTeacherClasses }));

import { LiveStudentProfile } from "./LiveStudentProfile";
import type { StudentProfileState } from "@/hooks/useStudentProfile";

/**
 * C16c's rows name the lesson each change happened in, above Nevo's own
 * sentence (audit tc-135). `lessonTitle` has been on every row of the read;
 * the profile drew only the date and the sentence. C20's Adaptation history
 * draws the date and the sentence alone, so it stays as it is.
 */

const row = (over: Record<string, unknown> = {}) => ({
  id: "ad-1",
  studentId: "s-1",
  lessonId: "l-3",
  lessonTitle: "Fractions 3",
  timestamp: "2026-10-02T09:00:00Z",
  eventType: "adaptation",
  trigger: "paused on the second step",
  adaptation: "Offered the spoken version of the worked example.",
  suppressed: false,
  ...over,
});

const STATE = (adaptations: unknown[], learningSupport = false): StudentProfileState =>
  ({
    profile: {
      student: { id: "s-1", firstName: "Amara", lastName: "Okafor", ageBand: "11 to 12" },
      profile: null,
      openFlagCount: 0,
    },
    concepts: [],
    helpSeeking: "",
    recommendations: [],
    adaptations,
    sessions: [],
    accommodations: null,
    observed: true,
    learningSupport,
    loading: false,
    missing: false,
    failed: false,
  }) as unknown as StudentProfileState;

beforeEach(() => {
  sessionsState.value = { sessions: [], total: 0, loading: false, failed: false };
  useTeacherClasses.mockReturnValue({ liveClasses: [], classes: [], options: [], live: true, loading: false, sample: false });
});

const c16c = () => screen.getByRole("region", { name: "How Nevo has adapted for this student" });

describe("C16c's rows", () => {
  it("name the lesson above Nevo's sentence", () => {
    render(<LiveStudentProfile studentId="s-1" state={STATE([row()])} />);

    const lesson = within(c16c()).getByText("Fractions 3");
    const sentence = within(c16c()).getByText("Offered the spoken version of the worked example.");
    expect(lesson.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(c16c()).toHaveTextContent(/2 October\s*Fractions 3\s*Offered the spoken version/);
  });

  it("each name their own lesson", () => {
    render(
      <LiveStudentProfile
        studentId="s-1"
        state={STATE([
          row(),
          row({ id: "ad-2", lessonTitle: "Reading: The Coastline", adaptation: "Offered a listen-first version." }),
        ])}
      />,
    );

    expect(within(c16c()).getByText("Fractions 3")).toBeInTheDocument();
    expect(within(c16c()).getByText("Reading: The Coastline")).toBeInTheDocument();
  });

  it("say no lesson where the row carries no title, and keep the sentence", () => {
    render(<LiveStudentProfile studentId="s-1" state={STATE([row({ lessonTitle: "  " })])} />);

    expect(c16c()).toHaveTextContent(/2 October\s*Offered the spoken version/);
  });
});

describe("C20's Adaptation history", () => {
  it("stays the date and Nevo's sentence alone, as C20 draws it", () => {
    render(<LiveStudentProfile studentId="s-1" state={STATE([row()], true)} />);

    const section = screen.getByRole("region", { name: "Learning support" });
    expect(section).toHaveTextContent("Offered the spoken version of the worked example.");
    expect(within(section).queryByText("Fractions 3")).toBeNull();
  });
});
