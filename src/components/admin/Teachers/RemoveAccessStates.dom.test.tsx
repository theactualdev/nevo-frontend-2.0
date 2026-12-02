import { chooseOption, optionNames } from "@/test/nevoSelect";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { AssignedClass } from "@/lib/api/classes";
import type { TeacherDetail, TeacherSummary } from "@/lib/api/teachers";
import { RemoveAccessSheet } from "./RemoveAccessSheet";

/**
 * A SHEET THAT COULD NOT BE COMPLETED AND DID NOT SAY WHY.
 *
 * `staff: []` is the value on first render, after a failed read, and for a
 * school that genuinely has nobody else active. All three rendered the same
 * thing: selects showing only their placeholder, a commit that could never
 * enable, and nothing on screen to act on.
 *
 * And when it did work, the sheet closed straight onto a list where the
 * teacher was still present - the reload happens afterwards - so the admin saw
 * nothing at all confirming it.
 */

const list = vi.fn();
const revoke = vi.fn();
const reassign = vi.fn();

vi.mock("@/lib/api/teachers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/teachers")>();
  return {
    ...actual,
    teachersApi: {
      ...actual.teachersApi,
      list: () => list(),
      revoke: (id: string) => revoke(id),
    },
  };
});

vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return {
    ...actual,
    classesApi: {
      ...actual.classesApi,
      reassign: (id: string, body: unknown) => reassign(id, body),
    },
  };
});

const teacher = {
  id: "t1",
  name: "Folake Adeyemi",
  email: "adeyemi.f@school.edu.ng",
  status: "active",
} as TeacherDetail;

const held: AssignedClass[] = [
  {
    assignmentId: "a1",
    classId: "c1",
    className: "JSS 2A",
    role: "primary",
    assignedAt: "2026-09-01T00:00:00Z",
  } as AssignedClass,
];

const other = (over: Partial<TeacherSummary> = {}): TeacherSummary =>
  ({
    id: "t2",
    name: "Bola Bello",
    email: "bello.b@school.edu.ng",
    status: "active",
    ...over,
  }) as TeacherSummary;

beforeEach(() => {
  list.mockReset();
  revoke.mockReset();
  reassign.mockReset();
  revoke.mockResolvedValue(undefined);
  reassign.mockResolvedValue(undefined);
});

describe("the staff read", () => {
  it("says the list could not be loaded, and offers a retry", async () => {
    list.mockRejectedValueOnce(new Error("500")).mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet
        teacher={teacher}
        held={held}
        onClose={() => {}}
        onRemoved={() => {}}
      />,
    );
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/couldn't load your staff list/),
    );
    // Absence of evidence is not evidence of absence: it must not claim the
    // school has nobody else.
    expect(visibleText(container)).not.toMatch(/no one else active/);
    expect(visibleText(container)).toMatch(/Nothing has changed for Folake Adeyemi/);

    fireEvent.click(
      Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent === "Try again",
      )!,
    );
    await waitFor(() =>
      expect(visibleText(container)).not.toMatch(/couldn't load your staff/),
    );
  });

  it("tells a school with nobody else what it can still do", async () => {
    list.mockResolvedValue([]);
    const { container } = render(
      <RemoveAccessSheet
        teacher={teacher}
        held={held}
        onClose={() => {}}
        onRemoved={() => {}}
      />,
    );
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/no one else active/),
    );
    // The way through is still open, and named.
    expect(visibleText(container)).toMatch(/remove Folake Adeyemi from each class/);
  });

  it("never offers a teacher who cannot sign in", async () => {
    list.mockResolvedValue([
      other(),
      other({ id: "t3", name: "Gone Person", status: "deactivated" }),
      other({ id: "t4", name: "Not Yet", status: "invited" }),
    ]);
    render(
      <RemoveAccessSheet
        teacher={teacher}
        held={held}
        onClose={() => {}}
        onRemoved={() => {}}
      />,
    );
    const select = screen.getByRole("combobox", { name: /Who takes/ });
    await waitFor(() => expect(optionNames(select).join(" ")).toMatch(/Bola Bello/));
    const options = optionNames(select);
    expect(options.join(" ")).not.toMatch(/Gone Person|Not Yet/);
  });
});

describe("a completed removal", () => {
  it("confirms before the sheet goes", async () => {
    list.mockResolvedValue([other()]);
    const onRemoved = vi.fn();
    const { container } = render(
      <RemoveAccessSheet
        teacher={teacher}
        held={held}
        onClose={() => {}}
        onRemoved={onRemoved}
      />,
    );
    await chooseOption(screen.getByRole("combobox", { name: /Who takes/ }), /^Bola Bello/);
    fireEvent.click(
      Array.from(container.querySelectorAll("button")).find(
        (b) => b.textContent === "Reassign and remove access",
      )!,
    );

    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        // D06b's words (30 Nov audit, AO-134); visibleText folds ’ to '.
        /Handed over\. Folake Adeyemi's access has ended\./,
      ),
    );
    // The confirmation is on screen BEFORE the parent is told to close.
    expect(onRemoved).not.toHaveBeenCalled();
    await waitFor(() => expect(onRemoved).toHaveBeenCalled(), { timeout: 3000 });
  });
});

describe("RemoveAccessSheet with nobody else to hand to", () => {
  it("offers to remove them from a class they are Primary in, as the note says it can", async () => {
    /*
     * The note reads "You can still remove Folake Adeyemi from each class below".
     * Primary rows had no remove option, so the commit stayed disabled behind
     * that instruction with no way through.
     */
    list.mockResolvedValue([]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={held} onClose={() => {}} onRemoved={() => {}} />,
    );
    await waitFor(() => expect(visibleText(container)).toMatch(/no one else active/i));

    const options = optionNames(screen.getByRole("combobox", { name: /Who takes/ }));
    expect(options.join("|")).toMatch(/Just remove Folake Adeyemi from this class/);
  });
});

describe("RemoveAccessSheet after a partial hand-over", () => {
  it("tells the page something moved, so reopening plans from what is left", async () => {
    const two: AssignedClass[] = [
      held[0],
      { ...held[0], assignmentId: "a2", classId: "c2", className: "JSS 2B" } as AssignedClass,
    ];
    list.mockResolvedValue([other()]);
    // The first class moves; the second fails.
    reassign.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("500"));
    const onClose = vi.fn();
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={two} onClose={onClose} onRemoved={() => {}} />,
    );
    await waitFor(() => expect(screen.getAllByRole("combobox", { name: /Who takes/ })).toHaveLength(2));
    for (const s of screen.getAllByRole("combobox", { name: /Who takes/ })) {
      await chooseOption(s, /^Bola Bello/);
    }
    const commit = Array.from(container.querySelectorAll("button")).find((b) =>
      /Reassign and remove access/.test(b.textContent ?? ""),
    )!;
    fireEvent.click(commit);

    await waitFor(() => expect(visibleText(container)).toMatch(/1 of 2 classes were handed over/));
    const close = Array.from(container.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "Close",
    )!;
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledWith(true);
  });
});

describe("removing a teacher with no classes", () => {
  it("says access can be restored, in D06b's words, now the undo exists (8 Oct)", async () => {
    list.mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={[]} onClose={() => {}} onRemoved={() => {}} />,
    );
    await waitFor(() => expect(visibleText(container)).toMatch(/no longer be able to open their Nevo console/));
    expect(visibleText(container)).toMatch(/you can restore their access whenever you need to/);
  });

  /*
   * BACKLOG 86: D06b's title, its opener - there is nothing to hand over - and
   * "Keep {name}'s access" for the stay-put choice. The frame's "his" is not
   * ours to use: nothing records how a teacher is referred to, so the name
   * stands in (Lydia, 14 Oct).
   */
  it("is D06b's calm confirm: its title, nothing to hand over, and Keep {name}'s access", async () => {
    list.mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={[]} onClose={() => {}} onRemoved={() => {}} />,
    );
    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        new RegExp(`Remove ${teacher.name}.s access`),
      ),
    );
    expect(visibleText(container)).toMatch(
      /isn.t teaching any classes yet, so there.s nothing to hand over\./,
    );
    expect(visibleText(container)).not.toMatch(/Their classes and notes stay/);
    const buttons = Array.from(container.querySelectorAll("button")).map((b) => b.textContent ?? "");
    // L45 (Lydia, 25 Nov): the first name, never the surname - and with no
    // first name on the read, the full name, never a first word cut from it.
    expect(buttons).toContain("Keep Folake Adeyemi’s access");
    expect(visibleText(container)).not.toMatch(/\b(his|her|he|she)\b/i);
  });

  // S59 (backend b9142de): the read's own first name, as L45 asks - even
  // where the full name carries a title the first word would have taken.
  it("says the read's first name where the teacher has one", async () => {
    list.mockResolvedValue([other()]);
    const titled = { ...teacher, name: "Ms. Folake Adeyemi", firstName: "Folake", lastName: "Adeyemi" };
    const { container } = render(
      <RemoveAccessSheet teacher={titled} held={[]} onClose={() => {}} onRemoved={() => {}} />,
    );
    await waitFor(() => expect(visibleText(container)).toMatch(/nothing to hand over/));

    const buttons = Array.from(container.querySelectorAll("button")).map((b) => b.textContent ?? "");
    expect(buttons).toContain("Keep Folake’s access");
    expect(buttons).not.toContain("Keep Ms.’s access");
  });
});

/**
 * BACKLOGS 84 AND 85: D06b's reassignment rows - a label for each role, "Just
 * remove" apart from the select under a Co-teacher row, the notes line under
 * the rows - and its ready line where our summary stood.
 */
describe("D06b's reassignment rows", () => {
  const coRow = { ...held[0], assignmentId: "a9", classId: "c9", className: "JSS 3B", role: "co_teacher" } as AssignedClass;

  it("asks each row's own question, and keeps the notes line under them", async () => {
    list.mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={[held[0], coRow]} onClose={() => {}} onRemoved={() => {}} />,
    );
    // The staff list lives in each row's menu: read until it is there.
    await waitFor(() =>
      expect(optionNames(screen.getAllByRole("combobox")[0]).join("|")).toMatch(/Bola Bello/),
    );

    const text = visibleText(container);
    expect(text).toMatch(/Who takes this class as Primary\?/);
    expect(text).toMatch(/Who else should have this class\?/);
    expect(text).toMatch(/notes stay with these classes and students\. Whoever takes over sees everything .+ wrote, kept under .+.s name\./);
    expect(text).not.toMatch(/Choose who takes this class/);
  });

  it("offers Just remove apart from the select, under a Co-teacher row only", async () => {
    list.mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={[held[0], coRow]} onClose={() => {}} onRemoved={() => {}} />,
    );
    // The staff list lives in each row's menu: read until it is there.
    await waitFor(() =>
      expect(optionNames(screen.getAllByRole("combobox")[0]).join("|")).toMatch(/Bola Bello/),
    );

    const removeLinks = Array.from(container.querySelectorAll("button")).filter((b) =>
      /^Just remove .+ from this class$/.test(b.textContent ?? ""),
    );
    expect(removeLinks).toHaveLength(1);
    for (const s of screen.getAllByRole("combobox")) {
      expect(optionNames(s).join("|")).not.toMatch(/Just remove/);
    }

    fireEvent.click(removeLinks[0]);

    expect(visibleText(container)).toMatch(/No replacement, just remove/);
  });

  it("says D06b's ready line once every class has a teacher", async () => {
    list.mockResolvedValue([other()]);
    const { container } = render(
      <RemoveAccessSheet teacher={teacher} held={held} onClose={() => {}} onRemoved={() => {}} />,
    );
    // The staff list lives in each row's menu: read until it is there.
    await waitFor(() =>
      expect(optionNames(screen.getAllByRole("combobox")[0]).join("|")).toMatch(/Bola Bello/),
    );
    expect(visibleText(container)).not.toMatch(/Every class has a teacher/);

    await chooseOption(screen.getByRole("combobox", { name: /Who takes/ }), /^Bola Bello/);

    expect(visibleText(container)).toMatch(/Every class has a teacher\. Ready when you are\./);
    expect(visibleText(container)).not.toMatch(/will be handed over first/);
  });
});
