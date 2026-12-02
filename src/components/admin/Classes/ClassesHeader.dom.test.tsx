import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { AdminClass } from "@/lib/api/classes";
import { ClassesView } from "./ClassesView";

/**
 * Pressing "Show archived" to LOOK at last year's groups changed the school's
 * own figures underneath the proprietor.
 *
 * The toggle refetches with `includeArchived`, so the list grows - and the
 * header summed straight across it. "14 classes · 312 students" became "17
 * classes · 383 students", with nothing saying why, and 71 of those children
 * are in classes nobody teaches any more.
 */

const list = vi.fn();

vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return {
    ...actual,
    classesApi: {
      ...actual.classesApi,
      list: (includeArchived?: boolean) => list(includeArchived),
      classTeachers: async () => [],
    },
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const klass = (
  id: string,
  studentCount: number,
  archivedAt: string | null = null,
  source: AdminClass["source"] = null,
): AdminClass => ({
  id,
  name: `Class ${id}`,
  code: null,
  yearGroup: "jss2",
  source,
  subjects: [],
  studentCount,
  section: null,
  academicSession: null,
  capacity: null,
  teacherCount: 0,
  teachers: [],
  archivedAt,
});

const ACTIVE = [klass("a", 20), klass("b", 12)];
const WITH_ARCHIVED = [...ACTIVE, klass("c", 71, "2026-07-31T00:00:00Z")];

async function showArchived() {
  fireEvent.click(await screen.findByRole("button", { name: "Show archived" }));
}

describe("ClassesView header", () => {
  it("keeps the school's own figures when archived classes are revealed", async () => {
    list.mockImplementation((includeArchived?: boolean) =>
      Promise.resolve(includeArchived ? WITH_ARCHIVED : ACTIVE),
    );

    const { container } = render(<ClassesView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/2 classes · 32 students/),
    );

    await showArchived();

    // The figures that describe the school do not move...
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/plus 1 archived/),
    );
    expect(visibleText(container)).toMatch(/2 classes · 32 students/);
    // ...and the numbers that used to appear are gone.
    expect(visibleText(container)).not.toMatch(/3 classes/);
    expect(visibleText(container)).not.toMatch(/103 students/);
  });

  it("says nothing about archived classes when there are none", async () => {
    list.mockResolvedValue(ACTIVE);

    const { container } = render(<ClassesView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/2 classes · 32 students/),
    );
    // The "Show archived" toggle always says the word; what must be absent is
    // the header's own clause about them.
    expect(visibleText(container)).not.toMatch(/plus \d+ archived/i);
  });

  it("still reveals the archived rows themselves", async () => {
    list.mockImplementation((includeArchived?: boolean) =>
      Promise.resolve(includeArchived ? WITH_ARCHIVED : ACTIVE),
    );

    const { container } = render(<ClassesView />);
    await screen.findByRole("button", { name: "Show archived" });
    expect(visibleText(container)).not.toMatch(/Class c/);

    await showArchived();
    // The toggle's actual job.
    await waitFor(() => expect(visibleText(container)).toMatch(/Class c/));
  });

  it("does not offer Create on an SSO school when an old manual class is revealed", async () => {
    /*
     * `ssoSourced` reads the same list. One archived manually-made class from
     * before the provider was connected would flip `every` the moment somebody
     * pressed the toggle, and Create - which the spec says is ABSENT, not
     * disabled, on an SSO school - would reappear.
     */
    const synced = [klass("a", 20, null, "roster_sync")];
    const withOldManual = [...synced, klass("old", 9, "2026-07-31T00:00:00Z")];
    list.mockImplementation((includeArchived?: boolean) =>
      Promise.resolve(includeArchived ? withOldManual : synced),
    );

    render(<ClassesView />);
    await screen.findByRole("button", { name: "Show archived" });
    expect(screen.queryByRole("button", { name: /Create a class/ })).toBeNull();

    await showArchived();
    await waitFor(() => expect(list).toHaveBeenCalledWith(true));
    expect(screen.queryByRole("button", { name: /Create a class/ })).toBeNull();
  });
  it("keeps Create absent on an SSO school whose only live class was archived", async () => {
    /*
     * The regression the narrowing introduced. `ssoSourced` moved to
     * `activeClasses` while the Create gate still read the raw list, so an SSO
     * school with zero ACTIVE classes short-circuited `ssoSourced` to false
     * while the archived rows still satisfied `classes.length > 0` - and
     * Create, which SCRUM-97 says must be ABSENT, came back.
     */
    const synced = [klass("a", 20, null, "roster_sync")];
    const allArchived = [klass("a", 20, "2026-07-31T00:00:00Z", "roster_sync")];
    list.mockImplementation((includeArchived?: boolean) =>
      Promise.resolve(includeArchived ? allArchived : synced),
    );

    render(<ClassesView />);
    await showArchived();
    await waitFor(() => expect(list).toHaveBeenCalledWith(true));

    expect(screen.queryByRole("button", { name: /Create a class/ })).toBeNull();
  });
});

describe("a school whose classes are all archived", () => {
  it("can still reach them from the empty state", async () => {
    // The list is fetched without archived classes, so this school landed on
    // "No classes yet" - and the Show archived toggle lives only in the list.
    list.mockImplementation((includeArchived?: boolean) =>
      Promise.resolve(includeArchived ? [klass("old", 30, "2026-07-31T00:00:00Z")] : []),
    );
    const { container } = render(<ClassesView />);

    await waitFor(() => expect(visibleText(container)).toMatch(/No classes yet/));
    fireEvent.click(screen.getByRole("button", { name: "Show archived classes" }));

    await waitFor(() => expect(visibleText(container)).toMatch(/Class old/));
  });
});

describe("the header's two create buttons (Olayinka, 23 Nov; D05)", () => {
  it("sit together in one group, Add a class first, 8 apart and 10 from xl - not spread across the row", async () => {
    list.mockResolvedValue(ACTIVE);
    const { container } = render(<ClassesView />);
    await screen.findByRole("button", { name: "Add several classes" });
    const group = container.querySelector("[data-class-actions]")!;
    expect([...group.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"))).toEqual([
      "Add a class",
      "Add several classes",
    ]);
    expect(group.className).toMatch(/\bgap-2\b/);
    expect(group.className).toMatch(/\bxl:gap-2\.5\b/);
  });

  /*
   * D05's tablet labels (30 Nov audit, AO-092): "Add", "Several" and "Assign"
   * below 1280, the full words from it - each with a full accessible name that
   * CONTAINS the visible word (WCAG label-in-name).
   */
  it("shows D05's short labels below 1280 and the full ones from it, each named in full", async () => {
    list.mockResolvedValue(ACTIVE);
    const { container } = render(<ClassesView />);
    await screen.findByRole("button", { name: "Add several classes" });
    const pairs: [string, string, string][] = [
      ["Add a class", "Add", "Add a class"],
      ["Add several classes", "Several", "Add several"],
    ];
    for (const [name, short, full] of pairs) {
      const button = screen.getByRole("button", { name });
      const [tablet, desktop] = [...button.querySelectorAll("span")].filter(
        (s) => s.textContent === short || s.textContent === full,
      );
      expect(tablet.textContent).toBe(short);
      expect(tablet.className).toMatch(/(^|\s)xl:hidden(\s|$)/);
      expect(desktop.textContent).toBe(full);
      expect(desktop.className).toMatch(/(^|\s)max-xl:hidden(\s|$)/);
      // Label-in-name: what a voice user reads off the screen is in the name.
      expect(name.toLowerCase()).toContain(short.toLowerCase());
      expect(name.toLowerCase()).toContain(full.toLowerCase());
    }
    const assign = (await screen.findAllByRole("button", { name: "Assign a teacher" }))[0];
    const shortAssign = [...assign.querySelectorAll("span")].find((s) => s.textContent === "Assign")!;
    expect(shortAssign.className).toMatch(/(^|\s)xl:hidden(\s|$)/);
    expect(container.textContent).toMatch(/Assign a teacher/);
  });

  it("pulses the dot beside Assign a teacher in the Teacher column", async () => {
    list.mockResolvedValue(ACTIVE);
    const { container } = render(<ClassesView />);
    await screen.findAllByRole("button", { name: "Assign a teacher" });
    const dots = container.querySelectorAll("[data-assign-dot]");
    expect(dots.length).toBe(2);
    dots.forEach((d) => expect(d.className).toMatch(/\bmotion-safe:animate-nevo-dot-pulse\b/));
  });
});
