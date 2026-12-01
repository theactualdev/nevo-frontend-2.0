import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { liveClasses } = vi.hoisted(() => ({ liveClasses: { value: [] as unknown[] } }));
vi.mock("@/hooks/useStudentFlags", () => ({
  useStudentFlags: () => ({ noticed: [], failed: false, loading: false }),
}));
vi.mock("@/hooks/useStudentSessions", () => ({
  useStudentSessions: () => ({ sessions: [], total: 0, loading: false, failed: false }),
  useStudentSession: () => ({ detail: null, loading: false, failed: false }),
}));
vi.mock("@/hooks/useTeacherClasses", () => ({
  useTeacherClasses: () => ({ classes: [], liveClasses: liveClasses.value, options: [], live: true, loading: false, sample: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { LiveStudentProfile } from "./LiveStudentProfile";
import type { StudentProfileState } from "@/hooks/useStudentProfile";

/**
 * C08's line under the child's name (audit tc-055): "{class} · {subjects}" -
 * "JSS 2A · Mathematics & English". It drew the age band and "Learning
 * profile building" / "No profile yet", which no frame draws.
 */

const STATE: StudentProfileState = {
  profile: {
    student: { id: "s-42", firstName: "Amara", lastName: "Okafor", ageBand: "11 to 12" },
    profile: null,
    openFlagCount: 0,
  },
  concepts: [],
  helpSeeking: "",
  recommendations: [],
  adaptations: [],
  sessions: [],
  accommodations: null,
  observed: true,
  loading: false,
  missing: false,
  failed: false,
};

const taught = (subject: string | null, classId = "c-1", className = "JSS 2A") => ({
  assignmentId: `a-${subject}`,
  classId,
  className,
  classCode: "AB12",
  role: "subject_teacher",
  assignedAt: "2026-09-01T00:00:00Z",
  subject,
});

const line = () => screen.getByRole("heading", { level: 1, name: "Amara Okafor" }).parentElement!.nextElementSibling;

describe("C08's line under the name", () => {
  it("is the class and the subjects this teacher takes it for, as the frame writes them", () => {
    liveClasses.value = [taught("Mathematics"), taught("English"), taught("Science", "c-2", "JSS 2B")];
    render(<LiveStudentProfile studentId="s-42" classId="c-1" state={STATE} />);

    expect(line()).toHaveTextContent(/^JSS 2A · Mathematics & English$/);
  });

  it("joins three subjects with commas, then &", () => {
    liveClasses.value = [taught("Mathematics"), taught("English"), taught("Science")];
    render(<LiveStudentProfile studentId="s-42" classId="c-1" state={STATE} />);

    expect(line()).toHaveTextContent(/^JSS 2A · Mathematics, English & Science$/);
  });

  it("is the class alone where no subject is named", () => {
    liveClasses.value = [taught(null)];
    render(<LiveStudentProfile studentId="s-42" classId="c-1" state={STATE} />);

    expect(line()).toHaveTextContent(/^JSS 2A$/);
  });

  it("never says the age band or a profile state", () => {
    liveClasses.value = [taught("Mathematics")];
    render(<LiveStudentProfile studentId="s-42" classId="c-1" state={STATE} />);

    expect(screen.queryByText(/11 to 12|Learning profile building|No profile yet/)).toBeNull();
  });

  it("is not drawn where the profile was opened outside a class", () => {
    liveClasses.value = [taught("Mathematics")];
    render(<LiveStudentProfile studentId="s-42" state={STATE} />);

    expect(screen.queryByText(/JSS 2A ·|Mathematics/)).toBeNull();
  });
});
