import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const holds = vi.hoisted(() => ({ value: false }));
const asked = vi.hoisted(() => ({ with: [] as unknown[] }));
vi.mock("next/navigation", () => ({ usePathname: () => "/teacher/dashboard" }));
vi.mock("@/hooks/useHasSession", () => ({ useHasSession: () => true }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => null }));
vi.mock("@/hooks/useLearningSupport", () => ({ useHoldsLearningSupport: () => holds.value }));
vi.mock("@/hooks/useTeacherNotifications", () => ({
  useTeacherNotifications: (opts: unknown) => (asked.with.push(opts), {
    notes: [],
    unreadCount: 0,
    failed: false,
    loading: false,
    refresh: vi.fn(),
    markAllRead: vi.fn(),
    markRead: vi.fn(),
    archive: vi.fn(),
    undoArchive: vi.fn(),
    lastArchived: null,
  }),
}));

import { TeacherSidebar } from "./TeacherSidebar";

/** C20 through the real rail: the item is there for a holder, and only then. */
beforeEach(() => {
  holds.value = false;
  asked.with = [];
});

describe("the Learning Support item", () => {
  it("is offered to a teacher who holds the role, last, after Connect", () => {
    holds.value = true;
    render(<TeacherSidebar />);
    const hrefs = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"))
      .filter((h) => h?.startsWith("/teacher/") && h !== "/teacher/profile" && h !== "/teacher/help");

    expect(hrefs.indexOf("/teacher/learning-support")).toBe(hrefs.indexOf("/teacher/connect") + 1);
  });

  it("is not there at all - not greyed, not locked - without it", () => {
    render(<TeacherSidebar />);

    expect(
      screen.queryAllByRole("link").filter((a) => a.getAttribute("href") === "/teacher/learning-support"),
    ).toHaveLength(0);
  });
});

// Check 33: the bell's rows link to Learning Support on the same read as the
// rail, so a row never offers a screen the rail does not.
describe("the bell", () => {
  it("is told the teacher holds the role when the rail is", () => {
    holds.value = true;
    render(<TeacherSidebar />);

    expect(asked.with.at(-1)).toEqual({ holdsLearningSupport: true });
  });

  it("is told they do not when the rail is", () => {
    render(<TeacherSidebar />);

    expect(asked.with.at(-1)).toEqual({ holdsLearningSupport: false });
  });
});
