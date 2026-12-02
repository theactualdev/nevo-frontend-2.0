import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";

const { useTeacherClasses, useTeacherFlags, useTeacherHome, useCurrentUser, useHasSession } =
  vi.hoisted(() => ({
    useTeacherClasses: vi.fn(),
    useTeacherFlags: vi.fn(),
    useTeacherHome: vi.fn(),
    useCurrentUser: vi.fn(),
    useHasSession: vi.fn(),
  }));

vi.mock("@/hooks/useTeacherClasses", () => ({ useTeacherClasses }));
vi.mock("@/hooks/useTeacherFlags", () => ({ useTeacherFlags }));
vi.mock("@/hooks/useTeacherHome", () => ({ useTeacherHome }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser }));
vi.mock("@/hooks/useHasSession", () => ({ useHasSession }));

import { TeacherHome } from "./TeacherHome";

/**
 * C03, a new teacher with no classes (drawn 5 Nov; audit tc-023, 30 Nov).
 *
 * Home greeted "Welcome back" with a line of ours and nothing to press. The
 * frame: the school above the greeting, "Welcome to Nevo", no school code,
 * and the one forward step - "Go to my lesson library".
 */

const noClasses = { classes: [], liveClasses: [], options: [], live: true, loading: false, sample: false };

beforeEach(() => {
  useTeacherClasses.mockReset().mockReturnValue(noClasses);
  useTeacherFlags.mockReset().mockReturnValue({ flags: [], live: true, failed: false, loading: false, complete: true });
  useTeacherHome.mockReset().mockReturnValue({ pulse: [], activity: [], live: true, failed: false });
  useCurrentUser
    .mockReset()
    .mockReturnValue({ name: "Ms. Okafor", school: "Brightgate Academy", schoolCode: "K7DQ" });
  useHasSession.mockReset().mockReturnValue(true);
});

describe("Home for a teacher with no classes yet (C03)", () => {
  it("welcomes them to Nevo, under their school's name - not back", () => {
    const { container } = render(<TeacherHome />);

    expect(screen.getByRole("heading", { level: 1, name: "Welcome to Nevo, Ms. Okafor" })).toBeInTheDocument();
    expect(screen.getByText("Brightgate Academy")).toBeInTheDocument();
    expect(visibleText(container)).not.toMatch(/Welcome back/);
  });

  it("says they are set up and nothing waits on them, then No classes yet", () => {
    render(<TeacherHome />);

    expect(screen.getByText("You’re all set up. There’s nothing waiting on you yet.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No classes yet" })).toBeInTheDocument();
    // Desktop's two sentences, naming the school, and the tablet's one.
    expect(
      screen.getByText(
        "Your classes will appear here as soon as Brightgate Academy adds you to them. You don’t need to do anything for that.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/In the meantime you can start building your lesson library - anything you prepare now is ready to assign/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your classes appear here as soon as Brightgate Academy adds you. In the meantime you can start building your lesson library.",
      ),
    ).toBeInTheDocument();
    // Our old line is gone.
    expect(screen.queryByText(/your students’ week will show up here/)).toBeNull();
  });

  it("offers the one forward step: the lesson library", () => {
    render(<TeacherHome />);

    expect(screen.getByRole("link", { name: "Go to my lesson library" })).toHaveAttribute("href", "/teacher/lessons");
  });

  it("draws no school code - no class yet for a child to sign in to", () => {
    const { container } = render(<TeacherHome />);

    expect(visibleText(container)).not.toMatch(/School code|K7DQ/);
  });

  it("says your school where the profile names none, and keeps the date line", () => {
    useCurrentUser.mockReturnValue({ name: "Ms. Okafor", school: null, schoolCode: null });
    render(<TeacherHome />);

    expect(
      screen.getByText(
        "Your classes will appear here as soon as your school adds you to them. You don’t need to do anything for that.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^[A-Z][a-z]+day, \d{1,2} [A-Z][a-z]+$/)).toBeInTheDocument();
  });
});

describe("Home for a teacher with classes", () => {
  it("still welcomes them back, with the school code and no new-teacher card", () => {
    useTeacherClasses.mockReturnValue({
      ...noClasses,
      liveClasses: [{ classId: "c-1", className: "JSS 2A", classCode: "AB12" }],
    });
    const { container } = render(<TeacherHome />);

    expect(screen.getByRole("heading", { level: 1, name: "Welcome back, Ms. Okafor" })).toBeInTheDocument();
    expect(visibleText(container)).toMatch(/K7DQ/);
    expect(screen.queryByRole("link", { name: "Go to my lesson library" })).toBeNull();
  });
});
