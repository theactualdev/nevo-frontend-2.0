import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/hooks/useStudentFlags", () => ({
  useStudentFlags: () => ({ noticed: [], failed: false, loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/hooks/useStudentSessions", () => ({
  useStudentSessions: () => ({ sessions: [], total: 0, loading: false, failed: false }),
  useStudentSession: () => ({ detail: null, loading: false, failed: false }),
}));

import { LiveStudentProfile } from "./LiveStudentProfile";
import type { StudentProfileState } from "@/hooks/useStudentProfile";
import type { AccommodationSignal, Accommodations } from "@/lib/api/students";

/**
 * "WHAT NEVO IS OFFERING" NAMES ONLY WHAT THE CONSOLE NAMES (Hub, 8 Dec; the
 * sibling of Admin's L147). Each support Nevo turned on is drawn under the
 * console's own name for it. An engine key the console does not name used to
 * be printed raw beside the child; engine names are never rendered
 * (Zero-Tag), so that row is left out, and with nothing named the section is
 * not drawn.
 */

const signal = (accommodation: string, over: Partial<AccommodationSignal> = {}) =>
  ({
    accommodation,
    frontendSignal: `${accommodation}_signal`,
    evidence: ["Slowed on longer passages"],
    lessonCount: 3,
    ...over,
  }) as AccommodationSignal;

const offering = (signals: AccommodationSignal[]): Accommodations =>
  ({
    studentId: "s-1",
    activeAccommodations: signals.map((s) => s.accommodation),
    frontendSignals: signals.map((s) => s.frontendSignal),
    signals,
    source: "engine",
    persistedAsLabel: false,
  }) as Accommodations;

const show = (accommodations: Accommodations | null) => {
  const state: StudentProfileState = {
    profile: {
      student: { id: "s-1", firstName: "Amara", lastName: "Okafor", ageBand: "11 to 12" },
      profile: null,
      openFlagCount: 0,
    },
    concepts: [],
    helpSeeking: "",
    recommendations: [],
    adaptations: [],
    sessions: [],
    accommodations,
    observed: true,
    reads: {
      learnerProfile: "ready",
      mastery: "ready",
      recommendations: "ready",
      adaptations: "ready",
      accommodations: "ready",
    },
    loading: false,
    missing: false,
    failed: false,
  } as StudentProfileState;
  return render(<LiveStudentProfile studentId="s-1" state={state} />);
};

describe("What Nevo is offering", () => {
  it("names each support the console names", () => {
    show(offering([signal("reading"), signal("numerical", { lessonCount: 1 })]));

    expect(screen.getByText("What Nevo is offering")).toBeInTheDocument();
    expect(screen.getByText("Reading support")).toBeInTheDocument();
    expect(screen.getByText("Number support")).toBeInTheDocument();
    expect(screen.getByText("across 1 lesson")).toBeInTheDocument();
  });

  it("leaves out a support whose engine key the console does not name - never the key itself", () => {
    const { container } = show(offering([signal("attention"), signal("working_memory_load")]));

    expect(screen.getByText("Attention support")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/working_memory_load|working memory/i);
    expect(screen.getAllByText(/^across \d+ lessons?$/)).toHaveLength(1);
  });

  it("is not drawn when no support it names is on", () => {
    const { container } = show(offering([signal("working_memory_load"), signal("constructor")]));

    expect(screen.queryByText("What Nevo is offering")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/working_memory_load|constructor/);
  });

  it("is not drawn with nothing turned on", () => {
    show(offering([]));

    expect(screen.queryByText("What Nevo is offering")).not.toBeInTheDocument();
  });
});
