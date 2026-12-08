import { chooseOption, optionNames } from "@/test/nevoSelect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SchoolTerm } from "@/lib/api/school";
import type { AdminStudentRow } from "@/lib/api/students";
import { monthSpan, toYmd } from "../Adaptations/logWindow";
import { IepExporterView } from "./IepExporterView";

const create = vi.fn();
const schoolGet = vi.fn();
vi.mock("@/lib/api/export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/export")>();
  return { ...actual, exportApi: { ...actual.exportApi, create: (b: unknown) => create(b) } };
});
vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  const amara: AdminStudentRow = {
    id: "s1",
    name: "Amara Okafor",
    loginIdentifier: "amara1",
    status: "active",
    ageBand: "11-14",
    consent: { status: "not_sent", actorId: null, actorName: null, timestamp: null, channel: null },
  };
  return {
    ...actual,
    studentsApi: { ...actual.studentsApi, list: async () => [amara], parentLinks: async () => [] },
  };
});
vi.mock("@/lib/api/school", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/school")>();
  return { ...actual, schoolApi: { ...actual.schoolApi, get: () => schoolGet() } };
});

const daysAgo = (n: number) => toYmd(new Date(Date.now() - n * 864e5));
const school = (terms: SchoolTerm[]) => ({ name: "Brightgate", academicConfig: { terms } });
/** A term around today, five days into its second half. */
const TERM: SchoolTerm = {
  id: "t1",
  name: "First term",
  start: daysAgo(40),
  end: daysAgo(-40),
  halfTermStart: daysAgo(10),
  halfTermEnd: daysAgo(5),
};
const HALF = `This half-term · ${monthSpan(TERM.halfTermEnd!, TERM.end)}`;

const period = () => screen.findByRole("combobox", { name: "Reporting period" });
const generate = () => fireEvent.click(screen.getByRole("button", { name: "Generate draft" }));
const sent = () => create.mock.calls[create.mock.calls.length - 1][0];

beforeEach(() => {
  vi.clearAllMocks();
  // Never answers: these tests are about what is asked for, not the draft.
  create.mockReturnValue(new Promise(() => {}));
  schoolGet.mockResolvedValue(school([TERM]));
});

/**
 * D08's "Reporting period" (L123, Lydia 8 Dec, as suggested): the school's
 * half-term and term from Settings, as the adaptation log's When works, and a
 * custom range in the two date fields. Nothing of ours is named the school's.
 */
describe("the IEP exporter's reporting period", () => {
  it("offers the school's half-term with its dates, its term by name, and a custom range - the half-term chosen, as D08 draws it", async () => {
    render(<IepExporterView initialStudentId="s1" />);
    const select = await period();
    await waitFor(() => expect(select).toHaveTextContent(HALF));
    expect(optionNames(select)).toEqual([HALF, "This term · First term", "Custom range…"]);
    expect(screen.queryByLabelText("Reporting period from")).toBeNull();
    generate();
    expect(sent()).toEqual({
      studentId: "s1",
      periodStart: TERM.halfTermEnd,
      periodEnd: TERM.end,
    });
  });

  it("the term sends the term's own two dates", async () => {
    render(<IepExporterView initialStudentId="s1" />);
    await chooseOption(await period(), "This term · First term");
    generate();
    expect(sent()).toMatchObject({ periodStart: TERM.start, periodEnd: TERM.end });
  });

  it("a custom range opens the two date fields on the span already chosen, and sends what is typed", async () => {
    render(<IepExporterView initialStudentId="s1" />);
    const select = await period();
    await waitFor(() => expect(select).toHaveTextContent(HALF));
    await chooseOption(select, "Custom range…");
    const from = screen.getByLabelText("Reporting period from");
    expect(from).toHaveValue(TERM.halfTermEnd);
    fireEvent.change(from, { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("to"), { target: { value: "2026-10-15" } });
    generate();
    expect(sent()).toMatchObject({ periodStart: "2026-09-01", periodEnd: "2026-10-15" });
  });

  it("a term with no half-term dates in Settings has no half-term to offer: the term is chosen", async () => {
    schoolGet.mockResolvedValue(school([{ ...TERM, halfTermStart: undefined, halfTermEnd: undefined }]));
    render(<IepExporterView initialStudentId="s1" />);
    const select = await period();
    await waitFor(() => expect(select).toHaveTextContent("This term · First term"));
    expect(optionNames(select)).toEqual(["This term · First term", "Custom range…"]);
  });

  it.each([
    ["between terms", () => schoolGet.mockResolvedValue(school([{ ...TERM, start: daysAgo(90), end: daysAgo(60) }]))],
    ["with no terms set", () => schoolGet.mockResolvedValue(school([]))],
    ["when Settings can't be read", () => schoolGet.mockRejectedValue(new Error("500"))],
  ])("%s, only the two date fields, as before - no select of ours", async (_, arrange) => {
    arrange();
    render(<IepExporterView initialStudentId="s1" />);
    await waitFor(() => expect(schoolGet).toHaveBeenCalled());
    expect(await screen.findByLabelText("Reporting period from")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Reporting period" })).toBeNull();
  });
});

describe("the half-term's dates, as D08 writes them", () => {
  it.each([
    ["2026-04-13", "2026-07-24", "Apr – Jul 2026"],
    ["2026-11-02", "2027-01-08", "Nov 2026 – Jan 2027"],
    ["2026-05-04", "2026-05-29", "May 2026"],
  ])("%s to %s reads %s", (from, to, words) => {
    expect(monthSpan(from, to)).toBe(words);
  });
});
