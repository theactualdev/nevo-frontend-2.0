import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { OnboardingState } from "@/lib/api/onboarding";
import { RosterImportView } from "./RosterImportView";

/**
 * D24 OB-01 "Add your roster" and OB-02 "What Nevo found".
 *
 * *"Nothing is created here"* is the server's promise and the screen's whole
 * pitch to a school about to hand over four hundred children. These pin the
 * parts of that promise the console is responsible for.
 */

const get = vi.fn();
const stageImport = vi.fn();
const confirm = vi.fn();
const template = vi.fn();
const decideMerges = vi.fn();
const correctClasses = vi.fn();

vi.mock("@/lib/api/onboarding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/onboarding")>();
  return {
    ...actual,
    onboardingApi: {
      ...actual.onboardingApi,
      get: () => get(),
      stageImport: (k: string, f: File) => stageImport(k, f),
      confirm: () => confirm(),
      template: (name: string) => template(name),
      decideMerges: (d: unknown) => decideMerges(d),
      correctClasses: (c: unknown) => correctClasses(c),
    },
  };
});

/*
 * The templates as the server writes them (backend `import_templates.py`): a
 * BOM for Excel, readable headings generated from the parser's columns, an
 * example row in the school's own class names, and a line saying to delete it.
 */
const STUDENT_TEMPLATE =
  "﻿First name,Surname,Class,Date of birth,Student ID / Admission Number,Guardian first name,Guardian surname,Guardian email,Relationship to the child\r\n" +
  "Amara,Okafor,JSS 1A,2015-04-23,ADM001,Ngozi,Okafor,ngozi.okafor@example.com,Mother\r\n" +
  "EXAMPLE ROW - DELETE THIS LINE BEFORE UPLOADING\r\n";
const TEACHER_TEMPLATE =
  "﻿First name,Surname,Email,Subject,Class\r\n" +
  "Bisi,Bello,bisi.bello@example.com,Mathematics,JSS 1A\r\n";
const csv = (text: string) => new Blob([text], { type: "text/csv" });

const state = (over: Partial<OnboardingState> = {}): OnboardingState => ({
  stage: "uploading",
  classes: [],
  teacherCount: 0,
  studentCount: 0,
  rejected: [],
  invoiceId: null,
  amountDue: null,
  currency: null,
  periodLabel: null,
  canConfirm: false,
  canPay: false,
  canActivate: false,
  inOnboarding: false,
  ...over,
});

const READ = state({
  studentCount: 336,
  teacherCount: 18,
  canConfirm: true,
  classes: [
    {
      name: "JSS 1A",
      normalisedName: "jss 1a",
      yearGroup: "jss1",
      section: "A",
      studentCount: 30,
      teacherCount: 1,
    },
  ],
  rejected: [
    { rowNumber: 12, field: "class", value: "JS1", reason: "No class called JS1." },
    { rowNumber: 40, field: "dob", value: "31/02/2013", reason: "Not a real date." },
  ],
});

const file = () => new File(["a,b"], "students.csv", { type: "text/csv" });

beforeEach(() => {
  vi.clearAllMocks();
  get.mockResolvedValue(state());
  stageImport.mockResolvedValue(READ);
  confirm.mockResolvedValue(state({ stage: "confirmed" }));
  template.mockImplementation((name: string) =>
    Promise.resolve(csv(name === "students" ? STUDENT_TEMPLATE : TEACHER_TEMPLATE)),
  );
});

describe("OB-01 upload", () => {
  it("stages each file under its own kind", async () => {
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));

    fireEvent.change(screen.getByLabelText(/Upload student file/i), {
      target: { files: [file()] },
    });

    await waitFor(() => expect(stageImport).toHaveBeenCalled());
    expect(stageImport.mock.calls[0][0]).toBe("student");
  });

  it("offers no way forward until something is actually staged", async () => {
    // A button leading to an empty screen is worse than one that is not there.
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));

    expect(screen.queryByRole("button", { name: /See what Nevo found/i })).toBeNull();

    fireEvent.change(screen.getByLabelText(/Upload student file/i), {
      target: { files: [file()] },
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /See what Nevo found/i })).toBeEnabled(),
    );
  });

  it("does not clear what was already staged when an upload fails", async () => {
    /*
     * Backend replaces a file of the same kind ON SUCCESS. A failure replaced
     * nothing, so wiping the screen would tell a school it had lost work it
     * still has.
     */
    get.mockResolvedValue(READ);
    stageImport.mockRejectedValue(new Error("500"));
    const { container } = render(<RosterImportView />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /See what Nevo found/i })).toBeEnabled(),
    );

    fireEvent.change(screen.getByLabelText(/Upload teacher file/i), {
      target: { files: [file()] },
    });

    await waitFor(() => expect(visibleText(container)).toMatch(/couldn.t read that/i));
    expect(screen.getByRole("button", { name: /See what Nevo found/i })).toBeEnabled();
    expect(visibleText(container)).toMatch(/Nothing has changed/i);
  });

  it("shows the server's reason for a refusal that retrying cannot fix", async () => {
    /*
     * A file missing a required column is a 400 naming what is absent. "Try
     * again in a moment" would send a school round the same loop forever.
     */
    stageImport.mockRejectedValue(
      new ApiError(400, "no", {
        detail: {
          code: "missing_columns",
          message: "This file is missing the columns first_name, last_name.",
        },
      }),
    );
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));

    fireEvent.change(screen.getByLabelText(/Upload student file/i), {
      target: { files: [file()] },
    });

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/missing the columns first_name, last_name/),
    );
    expect(visibleText(container)).not.toMatch(/try again/i);
  });

  it("keeps the retry wording when the server gave no reason", async () => {
    stageImport.mockRejectedValue(new Error("network"));
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));

    fireEvent.change(screen.getByLabelText(/Upload student file/i), {
      target: { files: [file()] },
    });

    await waitFor(() => expect(visibleText(container)).toMatch(/try again/i));
  });

  it("sends a confirmed school on to paying instead of offering an upload", async () => {
    /*
     * Past confirm the server refuses imports, and /admin/activate had no
     * inbound link anywhere - a school that confirmed its roster was stranded
     * one step from the end.
     */
    for (const stage of ["confirmed", "awaiting_payment"] as const) {
      get.mockResolvedValue(state({ stage, studentCount: 336, classes: READ.classes }));
      const { container, unmount } = render(<RosterImportView />);

      await waitFor(() =>
        expect(visibleText(container)).toMatch(/Your roster is confirmed/),
      );
      expect(visibleText(container)).toMatch(/336 students across 1 class/);
      expect(screen.queryByLabelText(/Upload student file/i)).toBeNull();
      expect(screen.getByRole("link", { name: /Pay for the year/ })).toHaveAttribute(
        "href",
        "/admin/activate",
      );
      unmount();
    }
  });

  it("sends an active school to Students and Teachers instead of offering an upload", async () => {
    /*
     * Backend, 25 Sep: confirm prices the whole file as a fresh roster, so a
     * running school uploading here would be invoiced twice for the same
     * children. The server refuses it; the page should not offer it.
     */
    get.mockResolvedValue(state({ stage: "activated" }));
    const { container } = render(<RosterImportView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/already set up/i),
    );
    expect(screen.queryByLabelText(/Upload student file/i)).toBeNull();
    expect(screen.getByRole("link", { name: /Go to Students/ })).toHaveAttribute(
      "href",
      "/admin/students",
    );
  });
});

describe("OB-02 what Nevo found", () => {
  const reachFound = async () => {
    get.mockResolvedValue(READ);
    const r = render(<RosterImportView />);
    const go = await screen.findByRole("button", { name: /See what Nevo found/i });
    fireEvent.click(go);
    await screen.findByText(/What Nevo found/);
    return r;
  };

  it("states each count as the server gave it", async () => {
    const { container } = await reachFound();
    const text = visibleText(container);

    expect(text).toMatch(/336/);
    expect(text).toMatch(/18/);
    expect(text).toMatch(/2 rows to fix/);
  });

  it("names every rejected row individually, never only a count", async () => {
    /*
     * "No error is only a count." A school creating thirty classes will not
     * notice a count of failures - and did not, when an import of four hundred
     * children reported only that some rows failed.
     */
    const { container } = await reachFound();
    const text = visibleText(container);

    expect(text).toMatch(/Row 12/);
    expect(text).toMatch(/No class called JS1/);
    expect(text).toMatch(/Row 40/);
    expect(text).toMatch(/Not a real date/);
    expect(text).not.toMatch(/undefined/);
  });

  it("moves a school straight on to paying once its roster is confirmed", async () => {
    confirm.mockResolvedValue(
      state({ stage: "confirmed", studentCount: 336, classes: READ.classes }),
    );
    await reachFound();
    fireEvent.click(screen.getByRole("button", { name: /Confirm 336 students/i }));

    const pay = await screen.findByRole("link", { name: /Pay for the year/ });
    expect(pay).toHaveAttribute("href", "/admin/activate");
  });

  it("lets a school confirm with rows still to fix", async () => {
    // The frame is explicit: they can be fixed now or left for later.
    await reachFound();

    const btn = screen.getByRole("button", { name: /Confirm 336 students/i });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
  });

  it("refuses the confirm the server has not allowed", async () => {
    get.mockResolvedValue({ ...READ, canConfirm: false });
    render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    await screen.findByText(/What Nevo found/);

    expect(screen.getByRole("button", { name: /Confirm 336 students/i })).toBeDisabled();
  });

  it("says nothing was created when a confirm fails", async () => {
    confirm.mockRejectedValue(new Error("500"));
    const { container } = await reachFound();

    fireEvent.click(screen.getByRole("button", { name: /Confirm 336 students/i }));
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Nothing has been created/i),
    );
    expect(visibleText(container)).toMatch(/your files are still here/i);
  });

  it("does not draw a teachers panel it has no names for", async () => {
    // An older answer, or a file with no teachers in it: no list, no panel.
    const { container } = await reachFound();
    expect(visibleText(container)).not.toMatch(/Teachers found/i);
  });

  it("names each found teacher and nothing more, even when classes are sent (Lydia, 14 Oct)", async () => {
    get.mockResolvedValue({
      ...READ,
      teachersFound: ["Adunni Okafor"],
      teacherDetailsFound: [
        { name: "Adunni Okafor", email: "a.okafor@school.edu.ng", classes: ["JSS 2A", "JSS 2B"] },
        { name: "Bola Eze", email: null, classes: [] },
      ],
    });
    render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    expect(await screen.findByText("Teachers found")).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(list).toHaveTextContent("Adunni Okafor");
    expect(list).toHaveTextContent("Bola Eze");
    // "Names do that": no class list under anyone.
    expect(list).not.toHaveTextContent("JSS 2A");
    expect(list.querySelectorAll("li")).toHaveLength(2);
  });

  it("names every teacher the file gave, as D24's Teachers found (9 Oct field)", async () => {
    get.mockResolvedValue({ ...READ, teachersFound: ["Adunni Okafor", "Bola Eze"] });
    render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    expect(await screen.findByText("Teachers found")).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(list).toHaveTextContent("Adunni Okafor");
    expect(list).toHaveTextContent("Bola Eze");
    // Names only: nothing carries the classes D24 draws under each.
    expect(list.querySelectorAll("li")).toHaveLength(2);
  });

  it("hides the rows-to-fix section entirely on a clean file", async () => {
    get.mockResolvedValue({ ...READ, rejected: [] });
    const { container } = render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    await screen.findByText(/What Nevo found/);

    expect(visibleText(container)).not.toMatch(/rows to fix/i);
    expect(visibleText(container)).not.toMatch(/\b0 row/);
  });
});

describe("OB-01's expected columns and templates", () => {
  /*
   * The frame shows the columns BEFORE upload. They are read off the server's
   * template - whose header the server generates from the parser's own columns
   * - and never held by the console, which once drew a list the parser refused.
   */
  const columnsOf = (name: RegExp) =>
    Array.from(screen.getByRole("list", { name }).querySelectorAll("li")).map((li) => li.textContent);

  it("shows each template's own header row before anything is uploaded", async () => {
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(screen.getByRole("list", { name: /for student file/ })).toBeInTheDocument());
    expect(columnsOf(/for student file/)).toEqual([
      "First name",
      "Surname",
      "Class",
      "Date of birth",
      "Student ID / Admission Number",
      "Guardian first name",
      "Guardian surname",
      "Guardian email",
      "Relationship to the child",
    ]);
    await waitFor(() => expect(screen.getByRole("list", { name: /for teacher file/ })).toBeInTheDocument());
    expect(columnsOf(/for teacher file/)).toEqual(["First name", "Surname", "Email", "Subject", "Class"]);
    expect(template).toHaveBeenCalledWith("students");
    expect(template).toHaveBeenCalledWith("teachers");
    expect(stageImport).not.toHaveBeenCalled();
    expect(visibleText(container)).toMatch(/The format is strict, which is why the columns are shown here/);
  });

  it("shows no list, and no sentence pointing at one, when a template can't be read", async () => {
    template.mockRejectedValue(new ApiError(500, "x"));
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));
    await waitFor(() => expect(template).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("list", { name: /Expected columns/ })).toBeNull();
    expect(visibleText(container)).not.toMatch(/Expected columns/i);
    expect(visibleText(container)).not.toMatch(/format is strict/);
    // The link is still there, and says so when it can't fetch either.
    fireEvent.click(screen.getByRole("button", { name: "Download the student template" }));
    await waitFor(() => expect(visibleText(container)).toMatch(/That didn.t download/));
    expect(template).toHaveBeenCalledTimes(3);
  });

  it("downloads the file it already read, under the server's own name", async () => {
    const saved: string[] = [];
    const created = vi.fn((b: Blob) => {
      void b;
      return "blob:template";
    });
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
    render(<RosterImportView />);
    await waitFor(() => expect(screen.getByRole("list", { name: /for teacher file/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Download the teacher template" }));
    await waitFor(() => expect(saved).toEqual(["nevo-teacher-import.csv"]));
    expect(template).toHaveBeenCalledTimes(2);
    expect(await (created.mock.calls[0][0] as Blob).text()).toContain("Bisi,Bello");
    click.mockRestore();
  });

  it("fetches nothing for a school past the upload step", async () => {
    get.mockResolvedValue(state({ stage: "activated" }));
    render(<RosterImportView />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(template).not.toHaveBeenCalled();
  });
});

describe("OB-02's class questions", () => {
  /*
   * The server holds Confirm closed while any spelling is unsettled
   * (`canConfirm` false; `POST /confirm` refuses with class_merges_unresolved).
   * This screen never asked, so a school whose file wrote "JSS2A" and "JSS 2A"
   * could not confirm its roster at all.
   */
  const PROPOSAL = {
    key: "m1",
    proposedName: "JSS 2A",
    studentCount: 34,
    reason: "Same letters and digits.",
    candidates: [
      { name: "JSS2A", normalisedName: "jss2a", studentCount: 3, teacherCount: 0 },
      { name: "JSS 2A", normalisedName: "jss 2a", studentCount: 31, teacherCount: 1 },
    ],
  };
  const ASKING = state({ ...READ, canConfirm: false, classMerges: [PROPOSAL] });
  const SETTLED = state({ ...READ, canConfirm: true, classMerges: [] });
  /** As a reader sees it: pieces joined as rendered, apostrophes straightened. */
  const said = (el: HTMLElement) =>
    (el.textContent ?? "").replace(/\u2019/g, "'").replace(/\s+/g, " ");

  const open = async () => {
    get.mockResolvedValue(ASKING);
    const r = render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    await screen.findByText(/What Nevo found/);
    return r;
  };
  const confirmButton = () => screen.getByRole("button", { name: /^Confirm \d+ student/ });

  it("asks each one, says why Confirm is closed, and leaves it closed", async () => {
    const { container } = await open();
    expect(said(container)).toMatch(/JSS2A \(3 students\) and JSS 2A \(31 students\): same class\?/);
    expect(said(container)).toMatch(/1 class question still to answer before you can go on\./);
    expect(confirmButton()).toBeDisabled();
  });

  it("sends Same class with the proposed name, and opens Confirm on the server's word", async () => {
    decideMerges.mockResolvedValue(SETTLED);
    const { container } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Same class" }));
    await waitFor(() =>
      expect(decideMerges).toHaveBeenCalledWith([{ key: "m1", merge: true, keepName: "JSS 2A" }]),
    );
    await waitFor(() => expect(said(container)).toMatch(/One class: JSS 2A · 34/));
    expect(said(container)).not.toMatch(/still to answer/);
    expect(confirmButton()).toBeEnabled();
    // Nothing undoes a merge, so nothing offers to.
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });

  it("sends Keep separate as a no, and says the classes stay as written", async () => {
    decideMerges.mockResolvedValue(SETTLED);
    const { container } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Keep separate" }));
    await waitFor(() =>
      expect(decideMerges).toHaveBeenCalledWith([{ key: "m1", merge: false, keepName: null }]),
    );
    await waitFor(() =>
      expect(said(container)).toMatch(/2 classes, kept exactly as your school wrote them: JSS2A, JSS 2A\./),
    );
  });

  it("keeps the question and says why when an answer doesn't save", async () => {
    decideMerges.mockRejectedValue(
      new ApiError(409, "x", { detail: { code: "stale", message: "Your file changed since this was asked." } }),
    );
    const { container } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Same class" }));
    await waitFor(() => expect(said(container)).toMatch(/Your file changed since this was asked\./));
    expect(screen.getByRole("button", { name: "Same class" })).toBeEnabled();
    expect(confirmButton()).toBeDisabled();
  });
});

describe("a refusal on the roster screen", () => {
  it("says it is about access, with no retry", async () => {
    get.mockRejectedValue(new ApiError(403, "forbidden"));
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/don't have access to the roster upload/));
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });
});

/**
 * RENAME AND DROP A DERIVED CLASS (Lydia, 11 Nov: allowed before anything in
 * that import is activated). `PATCH /onboarding/classes`, keyed on
 * `normalisedName`, which the server takes while the stage is "uploading" -
 * so until Confirm. D24 draws the row as a name and a count; the drop line is
 * Lydia's (16 Nov).
 */
describe("Classes Nevo derived: rename and drop", () => {
  const reachFound = async () => {
    get.mockResolvedValue(READ);
    const r = render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    await screen.findByText(/What Nevo found/);
    return r;
  };
  const row = () => screen.getByText("JSS 1A").closest("div.px-\\[22px\\]") as HTMLElement;

  it("renames a class by its normalised name, and shows the list the server sends back", async () => {
    correctClasses.mockResolvedValue({
      ...READ,
      classes: [{ ...READ.classes[0], name: "JSS 1 Alpha", normalisedName: "jss 1 alpha" }],
    });
    await reachFound();
    fireEvent.click(within(row()).getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for JSS 1A"), { target: { value: "JSS 1 Alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(correctClasses).toHaveBeenCalledWith([{ normalisedName: "jss 1a", renameTo: "JSS 1 Alpha" }]),
    );
    expect(await screen.findByText("JSS 1 Alpha")).toBeInTheDocument();
  });

  it("won't save a rename to the same name, or to nothing", async () => {
    await reachFound();
    fireEvent.click(within(row()).getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("New name for JSS 1A"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(correctClasses).not.toHaveBeenCalled();
  });

  it("asks before a drop in Lydia's words (16 Nov), and sends it only on the second press", async () => {
    correctClasses.mockResolvedValue({ ...READ, classes: [], studentCount: 306 });
    const { container } = await reachFound();
    fireEvent.click(within(row()).getByRole("button", { name: "Drop" }));
    expect(visibleText(container)).toMatch(
      /Remove this class from the import\. It has not been created yet, so nothing is deleted\./,
    );
    expect(correctClasses).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Drop JSS 1A" }));
    await waitFor(() => expect(correctClasses).toHaveBeenCalledWith([{ normalisedName: "jss 1a", drop: true }]));
    await waitFor(() => expect(screen.queryByText("JSS 1A")).toBeNull());
  });

  // Lydia 19 Nov (L29), approved by Olayinka: the positive action, not "Cancel".
  it("keeps the class when the admin says Keep these classes", async () => {
    await reachFound();
    fireEvent.click(within(row()).getByRole("button", { name: "Drop" }));
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Keep these classes" }));
    expect(screen.queryByRole("button", { name: "Drop JSS 1A" })).toBeNull();
    expect(correctClasses).not.toHaveBeenCalled();
  });

  it("confirmed meanwhile: reads again and moves on, without the server's console sentence", async () => {
    correctClasses.mockRejectedValue(
      new ApiError(409, "Conflict", {
        detail: {
          code: "onboarding_already_confirmed",
          message: "The roster is confirmed. Change classes in the admin console.",
        },
      }),
    );
    const { container } = await reachFound();
    get.mockResolvedValue(state({ stage: "confirmed", studentCount: 336, classes: READ.classes }));
    fireEvent.click(within(row()).getByRole("button", { name: "Drop" }));
    fireEvent.click(screen.getByRole("button", { name: "Drop JSS 1A" }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(visibleText(container)).not.toMatch(/Change classes in the admin console/);
  });

  it("says a failed save failed, and nothing changed", async () => {
    correctClasses.mockRejectedValue(new Error("offline"));
    await reachFound();
    fireEvent.click(within(row()).getByRole("button", { name: "Drop" }));
    fireEvent.click(screen.getByRole("button", { name: "Drop JSS 1A" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn’t save, and nothing has changed. Try again in a moment.",
    );
    expect(screen.getByText("JSS 1A")).toBeInTheDocument();
  });

  /*
   * S34 (live b9142de): a rename after Confirm reaches the class Confirm made,
   * until the school is active - so the confirmed screen lists the classes
   * with Rename. Not Drop: its words are true only before Confirm.
   */
  it("after Confirm, offers Rename on each class and no Drop", async () => {
    get.mockResolvedValue(state({ stage: "confirmed", studentCount: 336, classes: READ.classes }));
    correctClasses.mockResolvedValue(
      state({
        stage: "confirmed",
        studentCount: 336,
        classes: [{ ...READ.classes[0], name: "JSS 1 Alpha", normalisedName: "jss 1 alpha" }, ...READ.classes.slice(1)],
      }),
    );
    render(<RosterImportView />);
    await screen.findByText("Your roster is confirmed");
    expect(screen.getByText(/Classes Nevo derived/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Drop" })).toBeNull();
    fireEvent.click(within(row()).getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for JSS 1A"), { target: { value: "JSS 1 Alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(correctClasses).toHaveBeenCalledWith([{ normalisedName: "jss 1a", renameTo: "JSS 1 Alpha" }]),
    );
    expect(await screen.findByText("JSS 1 Alpha")).toBeInTheDocument();
  });

  it("a rename refused because the school went active reads the page again", async () => {
    get.mockResolvedValueOnce(state({ stage: "confirmed", studentCount: 336, classes: READ.classes }));
    get.mockResolvedValue(state({ stage: "activated", studentCount: 336, classes: READ.classes }));
    correctClasses.mockRejectedValue(
      new ApiError(409, "Conflict", {
        detail: { code: "onboarding_already_activated", message: "This school is running." },
      }),
    );
    render(<RosterImportView />);
    await screen.findByText("Your roster is confirmed");
    fireEvent.click(within(row()).getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for JSS 1A"), { target: { value: "JSS 1 Alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers neither for a class already created", async () => {
    get.mockResolvedValue({ ...READ, classes: [{ ...READ.classes[0], committed: true }] });
    render(<RosterImportView />);
    fireEvent.click(await screen.findByRole("button", { name: /See what Nevo found/i }));
    await screen.findByText(/What Nevo found/);
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Drop" })).toBeNull();
  });
});

/**
 * D24 OB-01's two panels, in its order and by its names (backlog 36): "Teacher
 * file", then "Student file" - they read "Students" then "Staff". Side by side
 * from 1280 only; one column below, as the tablet frame draws it.
 */
describe("OB-01's panels", () => {
  it("are the Teacher file then the Student file, two across from 1280 only", async () => {
    get.mockResolvedValue(state({ stage: "uploading" }));
    render(<RosterImportView />);
    await screen.findByText("Add your roster");
    const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles.indexOf("Teacher file")).toBeGreaterThanOrEqual(0);
    expect(titles.indexOf("Teacher file")).toBeLessThan(titles.indexOf("Student file"));
    expect(titles).not.toContain("Staff");
    expect(titles).not.toContain("Students");
    const grid = screen.getByText("Teacher file").closest("div.grid") as HTMLElement;
    expect(grid.className).toMatch(/(^|\s)xl:grid-cols-2(\s|$)/);
    expect(grid.className).not.toMatch(/md:grid-cols-2/);
  });
});

/**
 * OB-01's FILE LINE (L23): once a file goes in, its panel reads "{file} · N
 * rows" with Replace. Lydia's 25 Nov ruling has the server store it (S19,
 * `imports`), read first so the line survives a reload; the browser's own
 * name and count are the fallback for a server that sends none.
 */
describe("OB-01's file line", () => {
  const roster = () =>
    new File(["first_name,last_name,class\nAda,Obi,JSS 1A\nTunde,Bello,JSS 1A\n"], "brightgate-students.csv", {
      type: "text/csv",
    });

  it("names the file that went in, with its rows, and offers Replace", async () => {
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));
    fireEvent.change(screen.getByLabelText(/Upload student file/i), { target: { files: [roster()] } });
    await waitFor(() =>
      expect(container.querySelector("[data-attached]")).not.toBeNull(),
    );
    const line = container.querySelector("[data-attached]") as HTMLElement;
    expect(visibleText(line)).toMatch(/brightgate-students\.csv · 2 rows/);
    expect(within(line).getByRole("button", { name: "Replace" })).toBeInTheDocument();
    // Only the panel that took the file.
    expect(container.querySelectorAll("[data-attached]")).toHaveLength(1);
  });

  it("shows nothing for a file the server refused", async () => {
    stageImport.mockRejectedValue(new Error("500"));
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Add your roster/));
    fireEvent.change(screen.getByLabelText(/Upload student file/i), { target: { files: [roster()] } });
    await waitFor(() => expect(stageImport).toHaveBeenCalled());
    await waitFor(() => expect(visibleText(container)).toMatch(/Nothing has changed/));
    expect(container.querySelector("[data-attached]")).toBeNull();
  });

  it("with nothing stored, is gone after a reload", async () => {
    const first = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(first.container)).toMatch(/Add your roster/));
    fireEvent.change(screen.getByLabelText(/Upload student file/i), { target: { files: [roster()] } });
    await waitFor(() => expect(first.container.querySelector("[data-attached]")).not.toBeNull());
    first.unmount();

    const again = render(<RosterImportView />);
    await waitFor(() => expect(visibleText(again.container)).toMatch(/Add your roster/));
    expect(again.container.querySelector("[data-attached]")).toBeNull();
  });

  it("reads the stored file line after a reload, the latest of each kind (S19)", async () => {
    get.mockResolvedValue(
      state({
        imports: [
          { kind: "student", fileName: "old-students.csv", rowCount: 12, uploadedAt: "2026-11-30T09:00:00Z" },
          { kind: "student", fileName: "brightgate-students.csv", rowCount: 336, uploadedAt: "2026-12-01T09:00:00Z" },
        ],
      }),
    );
    const { container } = render(<RosterImportView />);
    await waitFor(() => expect(container.querySelector("[data-attached]")).not.toBeNull());
    const line = container.querySelector("[data-attached]") as HTMLElement;
    expect(visibleText(line)).toMatch(/brightgate-students\.csv · 336 rows/);
    expect(container.querySelectorAll("[data-attached]")).toHaveLength(1);
  });
});
