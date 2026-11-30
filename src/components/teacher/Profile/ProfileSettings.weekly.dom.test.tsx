import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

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
    values: { attention: true, messages: true },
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
 * tc-107 (audit, 30 Nov). C11's "Weekly summary · A calm Monday overview of
 * each class" saved to `reports`, which carries only the admin roster-sync
 * notices (backend 47fe48f) - no teacher weekly overview exists. A switch that
 * governs nothing is an untrue state (Lydia, 4 Nov: "either the setting does
 * what it says or it does not exist"), so it is off the screen.
 */
describe("C11's notification switches", () => {
  it("offer no Weekly summary, which nothing a teacher receives answers to", () => {
    render(<ProfileSettings />);

    expect(screen.queryByRole("switch", { name: /Weekly summary/ })).toBeNull();
    expect(screen.queryByText(/Weekly summary|A calm Monday overview/)).toBeNull();
  });

  it("keep the two that remain, as they are", () => {
    render(<ProfileSettings />);

    expect(screen.getByRole("switch", { name: "Something changed suddenly" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Messages from students" })).toBeInTheDocument();
  });
});
