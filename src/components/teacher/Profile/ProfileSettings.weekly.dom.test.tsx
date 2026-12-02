import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { values } = vi.hoisted(() => ({
  values: { value: { attention: true, messages: true, weekly_summary: false } as Record<string, boolean> },
}));
vi.mock("@/hooks/useHasSession", () => ({ useHasSession: () => true }));
vi.mock("@/hooks/useCurrentUser", () => ({
  useCurrentUserStatus: () => ({
    identity: { userId: "t-1", name: "Ms A", initials: "MA", email: "a@school.test", school: "E2E", subjects: [], photoUrl: null, chosenName: null },
    status: "ready",
  }),
  publishIdentity: vi.fn(),
  uploadPhoto: vi.fn(),
}));
vi.mock("@/hooks/useTeacherSettings", () => ({
  useTeacherSettings: () => ({
    values: values.value,
    ready: true,
    failed: false,
    set: vi.fn(),
    save: vi.fn(),
    saveState: "idle",
    loading: false,
  }),
}));
vi.mock("@/context/AccessibilityContext", () => ({
  useAccessibility: () => ({ reducedMotion: false, textSize: "m", setReducedMotion: vi.fn(), setTextSize: vi.fn() }),
}));
vi.mock("@/components/shared/SystemMessages", () => ({
  useSystemMessages: () => ({ show: vi.fn(), resolve: vi.fn(), dismiss: vi.fn() }),
}));

import { ProfileSettings } from "./ProfileSettings";

/**
 * S45 (backend 6e6f609; Lydia, L109). C11's "Weekly summary" is back, over the
 * weekly notice's own category. tc-107 had taken it off when it wrote
 * `reports`, which governed nothing a teacher receives.
 *
 * The label alone: the frame's "A calm Monday overview of each class" is not
 * what arrives (weekly on the server's clock, only when flags are unseen, a
 * count of learners). "Something changed suddenly" keeps its label (L109).
 */
describe("C11's notification switches", () => {
  it("offer Weekly summary, showing the teacher's stored choice", () => {
    values.value = { attention: true, messages: true, weekly_summary: false };
    render(<ProfileSettings />);

    expect(screen.getByRole("switch", { name: "Weekly summary" })).toHaveAttribute("aria-checked", "false");
  });

  it("show it on where the teacher's choice is on", () => {
    values.value = { attention: true, messages: true, weekly_summary: true };
    render(<ProfileSettings />);

    expect(screen.getByRole("switch", { name: "Weekly summary" })).toHaveAttribute("aria-checked", "true");
  });

  it("never say the frame's Monday overview, which is not what arrives", () => {
    render(<ProfileSettings />);

    expect(screen.queryByText(/A calm Monday overview/)).toBeNull();
  });

  it("keep the other two, as they are", () => {
    render(<ProfileSettings />);

    expect(screen.getByRole("switch", { name: "Something changed suddenly" })).toBeInTheDocument();
    expect(screen.getByText("A student's pattern shifts noticeably")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Messages from students" })).toBeInTheDocument();
  });
});
