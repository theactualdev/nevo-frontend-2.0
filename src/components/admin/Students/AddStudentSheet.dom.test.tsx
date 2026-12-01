import { chooseOption, optionNames } from "@/test/nevoSelect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { AdditionQuote } from "@/lib/api/onboarding";
import { AddStudentSheet } from "./AddStudentSheet";

/*
 * An admin with ROSTER access - the founding admin's, and enough to send the
 * consent request (backend, 1 Oct: roster OR senco). What an admin with
 * neither sees is pinned in `ConsentRole.dom.test.tsx`.
 */
let scopes: string[] = ["roster"];
beforeEach(() => {
  scopes = ["roster"];
});
vi.mock("@/context/PermissionContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/context/PermissionContext")>();
  const { createContext } = await import("react");
  // The context's DEFAULT, read when no provider is mounted - with a getter,
  // so each test's `scopes` is the one seen.
  return {
    ...actual,
    PermissionContext: createContext({
      get scopes() {
        return scopes;
      },
      resolved: true,
      status: "ready",
      refresh: () => {},
    } as never),
  };
});

/**
 * D24b "Add a student", and the sentence the frame draws that is not true.
 *
 * The frame says "Charged now ₦59,125" and "Add Zainab & charge ₦59,125".
 * Backend, 25 Sep: enrolling has no billing side effect and nothing charges an
 * addition - it reaches the school as a bigger next invoice. A school reading
 * "& charge" would reasonably believe money had left the account.
 */

const list = vi.fn();
const quote = vi.fn();
const enroll = vi.fn();
const getStudent = vi.fn();

vi.mock("@/lib/api/classes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/classes")>();
  return { ...actual, classesApi: { ...actual.classesApi, list: () => list() } };
});
vi.mock("@/lib/api/onboarding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/onboarding")>();
  return {
    ...actual,
    onboardingApi: { ...actual.onboardingApi, quoteAddition: (c: unknown) => quote(c) },
  };
});
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: {
      ...actual.studentsApi,
      enroll: (b: unknown) => enroll(b),
      get: (id: string) => getStudent(id),
    },
  };
});
const addGuardian = vi.fn();
vi.mock("@/lib/api/consents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/consents")>();
  return {
    ...actual,
    consentsApi: {
      ...actual.consentsApi,
      addGuardian: (id: string, g: unknown) => addGuardian(id, g),
    },
  };
});

const QUOTE: AdditionQuote = {
  students: 1,
  teachers: 0,
  perStudentRate: "55000.00",
  amount: "59125.00",
  totalBeforeVat: "55000.00",
  vatRate: "7.50",
  vatAmount: "4125.00",
  totalWithVat: "59125.00",
  currency: "NGN",
  appliesTo: "Term 2 · 2026/2027",
  billed: "next_invoice",
  message: "x",
};

const CLASS = {
  id: "c1",
  name: "JSS 2A",
  code: null,
  yearGroup: "jss2",
  source: null,
  subjects: [],
  studentCount: 0,
  section: null,
  academicSession: null,
  capacity: null,
  teacherCount: 0,
  teachers: [],
  archivedAt: null,
};

const onAdded = vi.fn();

const mount = () =>
  render(<AddStudentSheet onClose={vi.fn()} onAdded={onAdded} />);

const fill = async (first = "Zainab") => {
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: first } });
  fireEvent.change(screen.getByLabelText("Surname"), { target: { value: "Bello" } });
  fireEvent.change(screen.getByLabelText("Student ID / Admission Number"), {
    target: { value: "BGA/2142" },
  });
  await chooseOption(screen.getByLabelText("Class"), "JSS 2A");
};

beforeEach(() => {
  vi.clearAllMocks();
  list.mockResolvedValue([CLASS]);
  quote.mockResolvedValue(QUOTE);
  enroll.mockResolvedValue({ id: "s-new", loginIdentifier: "zainab.bello" });
  // Unread by default: the sheet closes as it always did (OB-06 below reads it).
  getStudent.mockRejectedValue(new Error("unread"));
});

describe("AddStudentSheet", () => {
  it("never says the school is being charged", async () => {
    /*
     * THE ONE THAT MATTERS. Nothing charges an addition; it appears on the
     * next invoice. "Charge" and "charged now" must appear nowhere.
     */
    const { container } = mount();
    await fill();
    await waitFor(() => expect(visibleText(container)).toMatch(/₦59,125/));

    expect(visibleText(container)).not.toMatch(/\bcharge\b|charged now/i);
  });

  it("says what the button does - adds to the roster - with the amount in the panel (D24b)", async () => {
    const { container } = mount();
    await fill();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Add Zainab to the roster$/ })).toBeEnabled(),
    );
    expect(visibleText(container)).toMatch(/Total\s*₦59,125/);
  });

  it("says no card is charged, and promises no activation on payment (D24b, 1397ec4)", async () => {
    const { container } = mount();
    await fill();
    await waitFor(() => expect(visibleText(container)).toMatch(/₦59,125/));
    const text = visibleText(container);
    expect(text).toMatch(/Adding them never charges a card - Nevo bills by invoice\./);
    expect(text).toMatch(/Zainab joins the roster now\./);
    // Nothing bills the rest of this term, and no invoice line is created.
    expect(text).not.toMatch(/active once|once that invoice is paid/i);
    expect(text).not.toMatch(/Added to your invoice|goes on your next invoice|weeks already passed/i);
  });

  it("shows the server's VAT split without computing any of it", async () => {
    const { container } = mount();
    await waitFor(() => expect(visibleText(container)).toMatch(/₦4,125/));
    const text = visibleText(container);

    expect(text).toMatch(/1 student × ₦55,000 term price/);
    expect(text).toMatch(/VAT at 7\.5%/);
    expect(text).toMatch(/Total/);
  });

  it("names the term in full, and names none when there is none", async () => {
    const withTerm = mount();
    await waitFor(() =>
      expect(visibleText(withTerm.container)).toMatch(/Joins in Term 2 · 2026\/2027/),
    );
    withTerm.unmount();

    // Null when the school has not configured term dates. An invented term on
    // a price is worse than none.
    quote.mockResolvedValue({ ...QUOTE, appliesTo: null });
    const without = mount();
    await waitFor(() => expect(visibleText(without.container)).toMatch(/₦59,125/));
    expect(visibleText(without.container)).not.toMatch(/Joins in|Term \d/);
  });

  it("still lets a school add a student when the quote fails", async () => {
    // Adding charges nothing, and the next invoice will state the cost; the
    // panel just cannot say so in advance.
    quote.mockRejectedValue(new Error("500"));
    const { container } = mount();
    await fill();

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/couldn.t load the cost/i),
    );
    const btn = screen.getByRole("button", { name: /^Add Zainab to the roster$/ });
    expect(btn).toBeEnabled();
    expect(visibleText(container)).toMatch(/nothing is taken today/i);
  });

  it("carries no guardian address when none is given, and the date of birth only when given", async () => {
    // Was "never puts a guardian on the enrol body". SCRUM-189 restored
    // `parentEmail` to enrolment - see the guardian tests below.
    mount();
    await fill();
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() => expect(enroll).toHaveBeenCalled());
    const body = enroll.mock.calls[0][0] as Record<string, unknown>;
    expect(body).toMatchObject({ firstName: "Zainab", lastName: "Bello", classId: "c1" });
    expect(body.dateOfBirth).toBeNull();
    expect(body.parentEmail ?? null).toBeNull();
    // No guardian given, so nobody is asked.
    expect(addGuardian).not.toHaveBeenCalled();
  });
});

describe("AddStudentSheet guardian", () => {
  /*
   * Consent is a gate: a child added here with nobody on record could never
   * start. The guardian fields came back as name and email together, which is
   * how design said they would.
   */
  const guardian = (name: string, email: string) => {
    fireEvent.change(screen.getByLabelText(/^Their name/), { target: { value: name } });
    fireEvent.change(screen.getByLabelText("Their email"), { target: { value: email } });
  };

  it("adds the student, then the guardian with the consent request", async () => {
    addGuardian.mockResolvedValue({ deliveryStatus: "queued" });
    mount();
    await fill();
    guardian("Mrs. Bello", "bello@example.com");
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() =>
      expect(addGuardian).toHaveBeenCalledWith("s-new", {
        name: "Mrs. Bello",
        email: "bello@example.com",
      }),
    );
    expect(onAdded).toHaveBeenCalledWith("s-new");
  });

  it("needs an email, and not a name", async () => {
    // The name became optional on the request (backend, 1 Oct): the parent
    // gives their own at consent.
    const { container } = mount();
    await fill();
    guardian("Mrs. Bello", "");
    expect(screen.getByRole("button", { name: /Add Zainab/ })).toBeDisabled();
    expect(visibleText(container)).toMatch(/Add a working email for them, or leave this empty/);

    guardian("", "bello@example.com");
    expect(screen.getByRole("button", { name: /Add Zainab/ })).toBeEnabled();
  });

  it("says the parent already said no, in backend's words, and does not offer to resend", async () => {
    addGuardian.mockRejectedValue(
      new ApiError(409, "conflict", {
        detail: {
          code: "parent_already_refused",
          message:
            "This parent was already asked about this learner and did not consent. Nevo does not contact them again. Speak to them directly if something has changed.",
        },
      }),
    );
    const { container } = mount();
    await fill();
    guardian("", "bello@example.com");
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/did not consent. Nevo does not contact them again/),
    );
    expect(visibleText(container)).not.toMatch(/You can send it from/);
  });

  it("records the guardian's email on the child itself, so a failed request still leaves them on record", async () => {
    // Two calls, and the second can drop. The address rides on the FIRST,
    // which records the guardian and sends nothing; the request follows.
    addGuardian.mockResolvedValue({ deliveryStatus: "queued" });
    mount();
    await fill();
    guardian("Mrs. Bello", "bello@example.com");
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() => expect(addGuardian).toHaveBeenCalled());
    const body = enroll.mock.calls[0][0] as Record<string, unknown>;
    expect(body.parentEmail).toBe("bello@example.com");
    // Enrolment has nowhere to keep a name; the request carries it.
    expect(Object.keys(body).join()).not.toMatch(/parentName/);
  });

  it("says the student is added when only the guardian step fails - and never enrols twice", async () => {
    addGuardian.mockRejectedValue(new Error("500"));
    const { container } = mount();
    await fill();
    guardian("Mrs. Bello", "bello@example.com");
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        /Zainab is added and bello@example\.com is on their record, but the request to Mrs\. Bello didn.t go/,
      ),
    );
    expect(visibleText(container)).not.toMatch(/Nothing has been added/);
    expect(screen.getByRole("link", { name: /Go to Zainab.s page/ })).toHaveAttribute(
      "href",
      "/admin/students/s-new",
    );
    // The only way forward is to the student's page or closed - not "Add" again.
    expect(screen.queryByRole("button", { name: /^Add Zainab/ })).toBeNull();
    expect(enroll).toHaveBeenCalledTimes(1);
  });

  it("shows the server's reason when an enrolment is refused", async () => {
    // A future date of birth is a 422 the school can fix in two seconds.
    enroll.mockRejectedValue(
      new ApiError(422, "no", {
        detail: {
          code: "validation_error",
          message: "Date of birth can't be in the future.",
          errors: [],
        },
      }),
    );
    const { container } = mount();
    await fill();
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/can.t be in the future/i),
    );
  });

  it("will not add a student without a name and a class", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Zainab" } });
    expect(screen.getByRole("button", { name: /^Add Zainab/ })).toBeDisabled();
  });
});

describe("AddStudentSheet for an admin with neither roster nor SENCo access", () => {
  // Nested, so it runs after the file's roster default and replaces it.
  beforeEach(() => {
    scopes = ["billing"];
  });

  it("records the guardian's email with the child and sends nothing it would be refused", async () => {
    const { container } = mount();
    await fill();
    // Enrolment cannot keep a name, so none is asked for.
    expect(screen.queryByLabelText(/^Their name/)).toBeNull();
    expect(visibleText(container)).toMatch(/sent by an admin with roster or SENCo \/ Learning Support access/);

    fireEvent.change(screen.getByLabelText("Their email"), { target: { value: "bello@example.com" } });
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith("s-new"));
    expect((enroll.mock.calls[0][0] as Record<string, unknown>).parentEmail).toBe("bello@example.com");
    expect(addGuardian).not.toHaveBeenCalled();
  });
});

describe("the school's own Student ID", () => {
  /*
   * Backend, 1 Oct: enrolment REQUIRES the admission number, and a duplicate
   * within the school is a named 409. Without the field every add was a 422.
   */
  it("is required, and sent as typed", async () => {
    mount();
    await fill();
    const add = screen.getByRole("button", { name: /^Add Zainab/ });
    fireEvent.change(screen.getByLabelText("Student ID / Admission Number"), { target: { value: "  " } });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Student ID / Admission Number"), {
      target: { value: " BGA/2142 " },
    });
    expect(add).toBeEnabled();
    fireEvent.click(add);
    await waitFor(() =>
      expect(enroll).toHaveBeenCalledWith(expect.objectContaining({ admissionNumber: "BGA/2142" })),
    );
    expect(enroll.mock.calls[0][0]).not.toHaveProperty("email");
  });

  it("says a taken ID beside the field, in backend's words, until it is changed", async () => {
    enroll.mockRejectedValueOnce(
      new ApiError(409, "conflict", {
        detail: { code: "admission_number_in_use", message: "BGA/2142 is already in use at this school." },
      }),
    );
    const { container } = mount();
    await fill();
    fireEvent.click(screen.getByRole("button", { name: /^Add Zainab/ }));
    const field = screen.getByLabelText("Student ID / Admission Number");
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(field).toHaveAccessibleDescription("BGA/2142 is already in use at this school.");
    expect(visibleText(container)).not.toMatch(/That didn.t save/);
    expect(screen.getByRole("button", { name: /^Add Zainab/ })).toBeDisabled();

    fireEvent.change(field, { target: { value: "BGA/2143" } });
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("button", { name: /^Add Zainab/ })).toBeEnabled();
  });
});

/**
 * Backlog 39: a failed class read was swallowed into an empty list, so the
 * Class select sat empty and nothing said why. It says so now, with a retry.
 */
describe("when the classes can't be read", () => {
  it("says so under the Class select, and reads them again on Try again", async () => {
    list.mockRejectedValueOnce(new Error("down"));
    const { container } = mount();

    await waitFor(() =>
      expect(visibleText(container)).toMatch(
        /We couldn't read your school's classes just now, so there's nothing to show here yet/,
      ),
    );
    expect(optionNames(screen.getByLabelText("Class"))).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(optionNames(screen.getByLabelText("Class"))).toContain("JSS 2A"));
    expect(visibleText(container)).not.toMatch(/couldn't read your school's classes/);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("says nothing when they were read", async () => {
    const { container } = mount();
    await waitFor(() => expect(optionNames(screen.getByLabelText("Class"))).toContain("JSS 2A"));
    expect(visibleText(container)).not.toMatch(/couldn't read/);
  });
});

/*
 * D24b OB-06, "Added, waiting on consent" (30 Nov audit, AO-039), reduced:
 * no price panel and no "added by you" (S31). What it says is the server's
 * read of the new student, because enrolment makes a child active only while
 * the school has no overdue invoice (Lydia 7 Nov) - so "active from now" is
 * drawn only when the read says active.
 */
describe("after adding: the student on the roster (D24b OB-06)", () => {
  const detail = (over: Record<string, unknown> = {}) => ({
    id: "s-new",
    firstName: "Zainab",
    lastName: "Bello",
    loginIdentifier: "zainab.bello",
    admissionNumber: "BGA/2142",
    email: null,
    status: "active",
    ageBand: null,
    classIds: ["c1"],
    firstUse: true,
    consent: { status: "pending", actorId: null, actorName: null, timestamp: null, channel: null },
    ...over,
  });
  const addWithGuardian = async () => {
    addGuardian.mockResolvedValue({ deliveryStatus: "queued" });
    const r = mount();
    await fill();
    fireEvent.change(screen.getByLabelText(/^Their name/), { target: { value: "Mrs. Bello" } });
    fireEvent.change(screen.getByLabelText("Their email"), { target: { value: "bello@example.com" } });
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));
    return r;
  };

  it("says who is on the roster, active from now, and what the first lesson waits on", async () => {
    getStudent.mockResolvedValue(detail());
    const { container } = await addWithGuardian();
    expect(await screen.findByRole("dialog", { name: "Zainab is on the roster." })).toBeInTheDocument();
    // visibleText folds ’ to ' and spaces element boundaries.
    const text = visibleText(container.ownerDocument.body);
    expect(text).toMatch(
      /Zainab's account is active from now\. Zainab's first lesson waits on Zainab's parent's consent\./,
    );
    expect(screen.getByText("Zainab Bello")).toBeInTheDocument();
    expect(screen.getByText("JSS 2A · BGA/2142")).toBeInTheDocument();
    expect(screen.getByText("Before Zainab’s first lesson")).toBeInTheDocument();
    expect(screen.getByText("Waiting on Mrs. Bello, Zainab’s parent")).toBeInTheDocument();
    expect(screen.getByText("Zainab’s own set-up")).toBeInTheDocument();
    expect(screen.getByText("Begins the first time Zainab signs in")).toBeInTheDocument();
    // Reduced: no invoice panel, no "added by you" (S31), no Resend (L72).
    expect(text).not.toMatch(/₦|added by you|Resend/);
    expect(getStudent).toHaveBeenCalledWith("s-new");
    expect(onAdded).not.toHaveBeenCalled();

    expect(screen.getByRole("link", { name: "Go to Zainab’s page" })).toHaveAttribute(
      "href",
      "/admin/students/s-new",
    );
    // The sheet's X and the footer's Close both close it, and both reload
    // the list behind it - the student is on it now.
    const closes = screen.getAllByRole("button", { name: "Close" });
    fireEvent.click(closes[closes.length - 1]);
    expect(onAdded).toHaveBeenCalledWith("s-new");
  });

  it("never says 'active from now' when the server made the account invited (an overdue invoice)", async () => {
    getStudent.mockResolvedValue(detail({ status: "invited" }));
    const { container } = await addWithGuardian();
    await screen.findByRole("dialog", { name: "Zainab is on the roster." });
    const text = visibleText(container.ownerDocument.body);
    expect(text).not.toMatch(/active from now/);
    expect(text).toMatch(/Zainab's first lesson waits on Zainab's parent's consent\./);
  });

  it("with no request out, draws no consent row and no 'waits on' line", async () => {
    getStudent.mockResolvedValue(detail({ consent: { status: "not_sent", actorId: null, actorName: null, timestamp: null, channel: null } }));
    const { container } = mount();
    await fill();
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));
    await screen.findByRole("dialog", { name: "Zainab is on the roster." });
    const text = visibleText(container.ownerDocument.body);
    expect(text).not.toMatch(/waits on|Waiting on/);
    expect(text).toMatch(/Zainab's account is active from now\./);
  });

  it("if the new student can't be read back, closes as it always did", async () => {
    mount();
    await fill();
    fireEvent.click(await screen.findByRole("button", { name: /Add Zainab/ }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith("s-new"));
    expect(screen.queryByRole("dialog", { name: /is on the roster/ })).toBeNull();
  });
});

