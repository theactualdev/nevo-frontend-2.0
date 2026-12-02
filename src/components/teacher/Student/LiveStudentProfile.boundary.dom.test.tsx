import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/hooks/useStudentFlags", () => ({
  useStudentFlags: () => ({ noticed: [], failed: false, loading: false }),
}));
vi.mock("@/hooks/useStudentSessions", () => ({
  useStudentSessions: () => ({ sessions: [], total: 0, loading: false, failed: false }),
  useStudentSession: () => ({ detail: null, loading: false, failed: false }),
}));
vi.mock("@/hooks/useTeacherClasses", () => ({
  useTeacherClasses: () => ({ classes: [], liveClasses: [], options: [], live: true, loading: false, sample: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { LiveStudentProfile } from "./LiveStudentProfile";
import type { StudentProfileState } from "@/hooks/useStudentProfile";

/**
 * C20's boundary (S55, backend b9142de; audit tc-163): a Learning Support
 * holder looking at a child they do not teach sees the frame's panel - the
 * child named where it says "her" - in place of the teaching views and the
 * two teaching actions. The Learning Support section stays.
 */

const state = (over: Partial<NonNullable<StudentProfileState["profile"]>>, learningSupport = true): StudentProfileState => ({
  profile: {
    student: { id: "s-42", firstName: "Amara", lastName: "Okafor", ageBand: "11 to 12" },
    profile: null,
    openFlagCount: 0,
    ...over,
  },
  concepts: [
    { conceptId: "c-1", name: "Fractions", understanding: 50, reading: 50, practiceCount: 3 },
  ],
  helpSeeking: "",
  recommendations: [],
  adaptations: [],
  sessions: [],
  accommodations: null,
  observed: true,
  loading: false,
  missing: false,
  failed: false,
  learningSupport,
});

const LINE =
  "You\u2019re seeing Amara for learning support. Amara\u2019s lesson views, concept mastery and recent sessions stay with Amara\u2019s own teachers in JSS 2A and JSS 2B.";

describe("C20's boundary, for a holder who does not teach the child", () => {
  it("says the frame's line with the child's name, never a pronoun, and the classes", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({ viewerTeaches: false, classNames: ["JSS 2A", "JSS 2B"] })} />);

    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(screen.queryByText(/\b(her|his|she|he)\b/i)).toBeNull();
  });

  it("draws none of the teaching views or the two teaching actions, and keeps Learning Support", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({ viewerTeaches: false, classNames: ["JSS 2A"] })} />);

    expect(screen.queryByRole("button", { name: "Recommend a lesson" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Flag for support" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Concept mastery" })).toBeNull();
    expect(screen.queryByText("Fractions")).toBeNull();
    expect(screen.getByRole("heading", { name: "Learning support" })).toBeInTheDocument();
  });

  it("says the line without a class where the read names none", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({ viewerTeaches: false, classNames: [] })} />);

    expect(
      screen.getByText(
        "You\u2019re seeing Amara for learning support. Amara\u2019s lesson views, concept mastery and recent sessions stay with Amara\u2019s own teachers.",
      ),
    ).toBeInTheDocument();
  });
});

describe("no boundary", () => {
  it("for a holder who teaches the child: the teaching views and actions, and no panel", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({ viewerTeaches: true, classNames: ["JSS 2A"] })} />);

    expect(screen.queryByText(/for learning support\./)).toBeNull();
    // The header's and the phone's foot button: the teaching actions are there.
    expect(screen.getAllByRole("button", { name: "Recommend a lesson" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Concept mastery" })).toBeInTheDocument();
  });

  it("where the server does not say - nothing is assumed", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({})} />);

    expect(screen.queryByText(/for learning support\./)).toBeNull();
    // The header's and the phone's foot button: the teaching actions are there.
    expect(screen.getAllByRole("button", { name: "Recommend a lesson" }).length).toBeGreaterThan(0);
  });

  it("for a teacher without the role, whatever the read says", () => {
    render(<LiveStudentProfile studentId="s-42" state={state({ viewerTeaches: false }, false)} />);

    expect(screen.queryByText(/for learning support\./)).toBeNull();
    // The header's and the phone's foot button: the teaching actions are there.
    expect(screen.getAllByRole("button", { name: "Recommend a lesson" }).length).toBeGreaterThan(0);
  });
});
