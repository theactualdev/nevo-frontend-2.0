import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import { OverviewView } from "./OverviewView";

/**
 * A CARD THAT CANNOT LOAD MUST NOT COST THE PAGE.
 *
 * SCRUM-39: "Couldn't load: per-card, not whole-screen ... The rest of the
 * dashboard still renders." `complianceAudit()` was the one uncaught read in
 * this screen's `Promise.all`, so a 500 on it blanked the board summary, every
 * roster count and the roll-up as well, and offered one page-wide retry.
 *
 * The 403 is the deliberate exception and is tested here beside it: that is
 * not a card failing, it is an admin without `oversight`, and a dashboard of
 * empty cards would be a worse answer than telling them.
 */

const audit = vi.fn();
const adaptationLog = vi.fn();
const narrative = vi.fn();
let academicConfig: Record<string, unknown> = {};
const overview = vi.fn();

vi.mock("@/lib/api/schoolIntelligence", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api/schoolIntelligence")>();
  return {
    ...actual,
    schoolIntelligenceApi: {
      ...actual.schoolIntelligenceApi,
      complianceAudit: () => audit(),
      adaptationLog: (q: unknown) => adaptationLog(q),
    },
  };
});

vi.mock("@/lib/api/school", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/school")>();
  return {
    ...actual,
    schoolApi: {
      ...actual.schoolApi,
      narrative: () => narrative(),
      overview: () => overview(),
      get: () =>
        Promise.resolve({
          id: "sch1",
          name: "Brightgate Academy",
          code: null,
          slug: null,
          profile: { onboarding: { band: "mid_market" } },
          academicConfig,
          retentionPolicy: "contract",
          retentionDays: 365,
        }),
    },
  };
});

const invites = vi.fn();
vi.mock("@/lib/api/invites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/invites")>();
  return { ...actual, invitesApi: { ...actual.invitesApi, list: () => invites() } };
});
// Who on the headcount has set up: decides whether "with a Nevo account" is true.
const teacherList = vi.fn();
vi.mock("@/lib/api/teachers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/teachers")>();
  return { ...actual, teachersApi: { ...actual.teachersApi, list: () => teacherList() } };
});
const teacherRows = (active: number, invited: number) => [
  ...Array.from({ length: active }, (_, i) => ({ id: `a${i}`, name: `A${i}`, status: "active" })),
  ...Array.from({ length: invited }, (_, i) => ({ id: `i${i}`, name: `I${i}`, status: "invited" })),
];

// The holds read resolves. Unmocked it fails in jsdom, and a failed read now
// says so on its card (backlog 33) - which is not what these tests are about.
vi.mock("@/lib/api/ageChecks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/ageChecks")>();
  return { ...actual, ageChecksApi: { ...actual.ageChecksApi, held: () => Promise.resolve([]) } };
});
vi.mock("@/lib/api/students", () => ({
  studentsApi: { list: () => Promise.resolve([]) },
}));
vi.mock("@/lib/api/intelligence", () => ({
  intelligenceApi: { allFlags: () => Promise.resolve({ flags: [], complete: true }) },
}));
// Requests from parents: the compliance tile's "N findings to review" (L51).
const rightsLog = vi.fn();
vi.mock("@/lib/api/consents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/consents")>();
  return { ...actual, consentsApi: { ...actual.consentsApi, rightsLog: (q: unknown) => rightsLog(q) } };
});
// D26's figures, for the Overview's quiet line into them (backlog 48).
const transformation = vi.fn();
vi.mock("@/lib/api/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/analytics")>();
  return {
    ...actual,
    analyticsApi: { ...actual.analyticsApi, getSchoolTransformation: (id: string) => transformation(id) },
  };
});

const AUDIT = {
  schoolId: "sch1",
  schoolName: "Brightgate Academy",
  generatedAt: "2026-09-11T08:00:00Z",
  studentsProfiled: 240,
  adaptationEventsLogged: 1240,
  diagnosticLabelsStored: 0,
  compliant: true,
  findings: [],
};

const NARRATIVE = {
  headline: "What Nevo is doing for Brightgate Academy",
  summary: "Two hundred and forty students have been learning with Nevo.",
  highlights: [],
  generatedAt: "2026-09-15T09:00:00Z",
  source: "live_school_data",
};

beforeEach(() => {
  academicConfig = {};
  transformation.mockReset();
  transformation.mockResolvedValue({
    scope: "school",
    scopeId: "sch1",
    selfRegulation: { value: 78, previous: 75, trend: "up", learnerCount: 240 },
    calibration: { reason: "Not measurable", needed: "A self-assessment" },
    flexibility: null,
    efficiency: null,
    learnerCount: 240,
    reportingFloor: 5,
    suppressed: false,
  });
  audit.mockReset();
  rightsLog.mockReset();
  rightsLog.mockResolvedValue({ entries: [], total: 0, limit: 100, offset: 0 });
  adaptationLog.mockReset();
  narrative.mockReset();
  overview.mockReset();
  invites.mockReset();
  invites.mockResolvedValue([]);
  teacherList.mockReset();
  teacherList.mockResolvedValue(teacherRows(18, 0));
  audit.mockResolvedValue(AUDIT);
  adaptationLog.mockResolvedValue({
    events: [],
    total: 1240,
    limit: 1,
    offset: 0,
  });
  narrative.mockResolvedValue(NARRATIVE);
  overview.mockResolvedValue({
    schoolId: "sch1",
    counts: { teachers: 18, classes: 12, activeStudents: 287 },
  });
});

describe("a compliance audit that fails", () => {
  it("costs its own card and nothing else", async () => {
    audit.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/This didn't load just now/),
    );
    const text = visibleText(container);
    // Everything the failed read used to take down with it.
    expect(text).toMatch(/Two hundred and forty students have been learning/);
    expect(text).toMatch(/Students enrolled/);
    expect(text).toMatch(/287/);
    expect(text).toMatch(/Teachers/);
    // And no whole-page failure card.
    expect(text).not.toMatch(/couldn't load your school's overview/i);
  });

  it("offers a retry that fills the card in", async () => {
    audit.mockRejectedValueOnce(new Error("500")).mockResolvedValue(AUDIT);
    const { container } = render(<OverviewView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/This didn't load just now/),
    );
    const again = Array.from(container.querySelectorAll("button")).find((b) =>
      (b.textContent ?? "").includes("Try again"),
    )!;
    fireEvent.click(again);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Diagnostic labels stored/),
    );
    expect(visibleText(container)).not.toMatch(/This didn't load just now/);
  });

  it("does not put a figure it never read into the board pack", async () => {
    audit.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Copy for board pack/),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const copy = Array.from(container.querySelectorAll("button")).find((b) =>
      (b.textContent ?? "").includes("Copy for board pack"),
    )!;
    fireEvent.click(copy);

    const pasted = writeText.mock.calls[0][0] as string;
    // Markdown on the clipboard, the headline as its heading (23 Nov).
    expect(pasted).toMatch(/^# \S/);
    expect(pasted).toMatch(/Two hundred and forty students/);
    expect(pasted).not.toMatch(/Diagnostic labels stored/);
  });

  it("treats a 403 as this card's scope, not a failure, and not the page's", async () => {
    // Until 6 Oct a refused audit denied the whole page. An IT admin now
    // lands here without oversight, and the server serves them the rest.
    audit.mockRejectedValue(new ApiError(403, "forbidden"));
    const { container } = render(<OverviewView />);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/shown to admins with General Oversight/),
    );
    expect(visibleText(container)).toMatch(/Two hundred and forty students have been learning/);
    expect(visibleText(container)).not.toMatch(/don't have access to the school overview/i);
    // A scope does not become granted by asking again.
    expect(visibleText(container)).not.toMatch(/didn't load just now/i);
  });
});

describe("the early-life variant", () => {
  it("is never chosen from a total we failed to read", async () => {
    // `adaptationTotal ?? 0` would greet a school of 287 with "Welcome to
    // Nevo - there's nothing to report on learning just yet".
    audit.mockRejectedValue(new Error("500"));
    adaptationLog.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(visibleText(container)).toMatch(/Students enrolled/));
    expect(visibleText(container)).not.toMatch(/Welcome to Nevo/);
    expect(visibleText(container)).not.toMatch(/nothing to report on learning/);
  });

  it("greys its zeros but never the compliance zero", async () => {
    // SCRUM-39 makes the difference explicit: on the snapshot a zero reads as
    // early, and on the compliance card it is "the expected reading forever"
    // and "must not look like missing data".
    audit.mockResolvedValue({ ...AUDIT, studentsProfiled: 0 });
    adaptationLog.mockResolvedValue({ events: [], total: 0, limit: 1, offset: 0 });
    overview.mockResolvedValue({ schoolId: "sch1", counts: { classes: 0 } });
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(visibleText(container)).toMatch(/Where things stand/));

    const numerals = Array.from(container.querySelectorAll("span")).filter(
      (s) => s.textContent === "0",
    );
    const muted = numerals.filter((s) =>
      s.className.includes("text-nevo-near-black/68"),
    );
    const navy = numerals.filter((s) => s.className.includes("text-nevo-navy"));
    // The snapshot's zeros are greyed - at the ink floor, 0.68 (6 Dec) - and
    // the compliance one stays navy.
    expect(muted.length).toBeGreaterThan(0);
    expect(navy.length).toBe(1);
    // D04's sizes: 40 from 1280, 32 below (SCRUM-347).
    expect(navy[0].className).toMatch(/(^|\s)xl:text-\[40px\]/);
    expect(navy[0].className).toMatch(/(^|\s)text-\[32px\]/);
  });

  /*
   * D04 DRAWS THE COMPLIANCE CARD AS A ROW (Lydia, 16 Nov, SCRUM-347): the
   * numeral left, the words beside it, "What we store" on the right from 1280
   * and under the words below it. One link, moved by the grid, never two.
   */
  it("is D04's row: numeral, words, and one 'What we store' placed by the grid", async () => {
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(container.querySelector("[data-compliance-row]")).not.toBeNull());
    const row = container.querySelector("[data-compliance-row]") as HTMLElement;
    expect(row.className).toMatch(/(^|\s)grid-cols-\[auto_minmax\(0,1fr\)\](\s|$)/);
    expect(row.className).toMatch(/xl:grid-cols-\[auto_minmax\(0,1fr\)_auto\]/);
    const links = [...row.querySelectorAll("a")].filter((a) => /What we store/.test(a.textContent ?? ""));
    expect(links).toHaveLength(1);
    expect(links[0].className).toMatch(/(^|\s)col-start-2(\s|$)/);
    expect(links[0].className).toMatch(/xl:col-start-3/);
    expect(links[0].className).toMatch(/xl:row-start-1/);
    // The unit is the words' heading, beside the numeral, as drawn.
    expect(row.children[1].textContent).toMatch(/^Diagnostic labels stored/);
  });
});

describe("the snapshot header", () => {
  it("claims no period for the page - not 'since setup', not 'this week'", async () => {
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Activity so far/));
    const text = visibleText(container);
    expect(text).not.toMatch(/Since setup/);
    expect(text).not.toMatch(/Activity this (week|half-term)/);
  });

  it("puts no denominator on the enrolled tile, even for a school with a band", async () => {
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Students enrolled/));
    expect(visibleText(container)).not.toMatch(/of 500/);
  });
});

describe("adaptations made, this term (Lydia, 7 Oct)", () => {
  const now = Date.now();
  const ymd = (offsetDays: number) =>
    new Date(now + offsetDays * 864e5).toISOString().slice(0, 10);

  it("asks the log for this term's count and names the term", async () => {
    academicConfig = {
      terms: [{ id: "t1", name: "First term", start: ymd(-20), end: ymd(40) }],
    };
    adaptationLog.mockImplementation((q?: { dateFrom?: string }) =>
      Promise.resolve({ events: [], total: q?.dateFrom ? 312 : 1240, limit: 1, offset: 0 }),
    );
    const { container } = render(<OverviewView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/across all students in First term/),
    );
    expect(visibleText(container)).toMatch(/312/);
    expect(visibleText(container)).not.toMatch(/1,240/);
    const asked = adaptationLog.mock.calls.map(([q]) => q as { dateFrom?: string } | undefined);
    expect(asked.some((q) => q?.dateFrom)).toBe(true);
  });

  it("leaves the tile off between terms rather than showing a total since setup", async () => {
    academicConfig = {
      terms: [{ id: "t1", name: "First term", start: ymd(-90), end: ymd(-30) }],
    };
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Students enrolled/));
    expect(visibleText(container)).not.toMatch(/Adaptations made/);
    expect(visibleText(container)).not.toMatch(/across all students so far/);
  });
});

describe("copy for board pack", () => {
  it("swaps its label, and says so when the clipboard refuses", async () => {
    const { container } = render(<OverviewView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Copy for board pack/),
    );

    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    const copy = Array.from(container.querySelectorAll("button")).find((b) =>
      (b.textContent ?? "").includes("Copy for board pack"),
    )!;
    fireEvent.click(copy);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Copied for board pack/),
    );
  });

  it("never claims a copy the browser refused", async () => {
    const { container } = render(<OverviewView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Copy for board pack/),
    );

    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    const copy = Array.from(container.querySelectorAll("button")).find((b) =>
      (b.textContent ?? "").includes("Copy for board pack"),
    )!;
    fireEvent.click(copy);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/wouldn't let us reach the clipboard/),
    );
    expect(visibleText(container)).not.toMatch(/Copied for board pack/);
  });
});

describe("the roll-up", () => {
  it("shows no invented row, and no section when this school has nothing to show", async () => {
    /*
     * D04's third "Worth a glance" row - "2 classes haven't run a lesson yet:
     * JSS 1B and SSS 2 Arts" - has no source, and was rendering for every live
     * school under a note. A real school was being shown class names that
     * were not theirs. With no roster or flag rows, there is nothing to glance
     * at, so the section is not drawn at all.
     */
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Students enrolled/));
    const text = visibleText(container);

    expect(text).not.toMatch(/haven.t run a lesson|JSS 1B|SSS 2 Arts/);
    expect(text).not.toMatch(/Worth a glance/i);
    expect(text).not.toMatch(/is a sample/i);
    expect(container.querySelector("[data-nevo-sample]")).toBeNull();
  });
});

describe("the school's name", () => {
  it("comes from the school record, so a failed compliance read is not 'your school'", async () => {
    // The title - and the board pack copied for governors - fell back to
    // "your school" whenever the compliance audit failed.
    audit.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(visibleText(container)).toMatch(/Brightgate Academy/));
    expect(visibleText(container)).not.toMatch(/\byour school\b/i);
  });
});

describe("the board summary", () => {
  it("can be tried again on its own when it fails", async () => {
    narrative.mockRejectedValueOnce(new Error("500")).mockResolvedValueOnce(NARRATIVE);
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(visibleText(container)).toMatch(/couldn.t load your summary/));
    const retry = Array.from(container.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "Try again",
    )!;
    fireEvent.click(retry);

    await waitFor(() =>
      expect(visibleText(container)).toMatch(/Two hundred and forty students have been learning/),
    );
  });
});

describe("the teachers tile", () => {
  const invite = (id: string, role: string) => ({
    id,
    token: null,
    role,
    email: `${id}@school.edu.ng`,
    name: null,
    status: "pending",
    expiresAt: "2099-01-01T00:00:00Z",
    deliveryStatus: null,
  });

  it("says how many teacher invitations are open, as D04 does", async () => {
    invites.mockResolvedValue([invite("a", "teacher"), invite("b", "teacher"), invite("c", "student")]);
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/2 invitations pending/));
  });

  it("keeps its own words when the invitations cannot be read", async () => {
    invites.mockRejectedValue(new Error("403"));
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/with a Nevo account/));
    expect(visibleText(container)).not.toMatch(/invitations? pending/);
  });

  /*
   * 12 Nov dry run: "4 Teachers with a Nevo account" counted a teacher whose
   * only invitation had expired. The server's headcount includes invited
   * teachers; the frame's line for that is "N have set up so far".
   */
  it("never says 'with a Nevo account' over a teacher who hasn't set up", async () => {
    overview.mockResolvedValue({ schoolId: "sch1", counts: { teachers: 4, classes: 2, activeStudents: 30 } });
    teacherList.mockResolvedValue(teacherRows(3, 1));
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/3 have set up so far/));
    expect(visibleText(container)).not.toMatch(/with a Nevo account/);
  });

  it("claims neither when the teachers can't be read", async () => {
    teacherList.mockRejectedValue(new Error("403"));
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Teachers/));
    await waitFor(() => expect(teacherList).toHaveBeenCalled());
    expect(visibleText(container)).not.toMatch(/with a Nevo account|set up so far/);
  });
});

// D04's quiet line into School transformation (backlog 48).
describe("the School transformation line", () => {
  it("reads the school's own figures and says one, under the compliance row", async () => {
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(container.querySelector("[data-transformation-line]")).not.toBeNull());
    const line = container.querySelector("[data-transformation-line]")!;
    await waitFor(() =>
      expect(line.textContent).toContain(
        "Lessons seen through 78%, better than the four weeks before (75%).",
      ),
    );
    expect(transformation).toHaveBeenCalledWith("sch1");
    expect(line).toHaveAttribute("href", "/admin/reports/transformation");
    const compliance = container.querySelector("[data-compliance-row]")!;
    expect(compliance.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("costs nothing else on the page when its read fails", async () => {
    transformation.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);

    await waitFor(() => expect(container.querySelector("[data-transformation-line]")).not.toBeNull());
    expect(visibleText(container)).not.toMatch(/Lessons seen through/);
    expect(visibleText(container)).toMatch(/Students enrolled/);
    expect(visibleText(container)).not.toMatch(/couldn't load your school's overview/i);
  });
});

/*
 * L51 (Lydia, 25 Nov): the tile's "N findings to review" counts what
 * Compliance lists - requests from parents not yet resolved - never the
 * internal audit scan's findings, which are ruled off-screen.
 */
describe("the compliance tile's findings to review (L51)", () => {
  const request = (id: string, resolvedAt: string | null) => ({
    id,
    studentId: "s1",
    studentName: "Amara Obi",
    parentId: "p1",
    parentName: "Ada Obi",
    requestType: "request_data",
    reasonRecorded: false,
    status: resolvedAt ? "resolved" : "pending",
    createdAt: "2026-11-20T09:00:00Z",
    resolvedAt,
  });

  it("counts the parents' requests still open, not the scan's findings", async () => {
    audit.mockResolvedValue({ ...AUDIT, compliant: false, findings: [{}, {}, {}] });
    rightsLog.mockResolvedValue({
      entries: [request("r1", null), request("r2", null), request("r3", "2026-11-22T09:00:00Z")],
      total: 3,
      limit: 100,
      offset: 0,
    });
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/2 findings to review/));
    expect(visibleText(container)).not.toMatch(/3 findings to review/);
  });

  it("says nothing about findings when the requests can't be read - never the scan's count", async () => {
    audit.mockResolvedValue({ ...AUDIT, compliant: false, findings: [{}, {}, {}] });
    rightsLog.mockRejectedValue(new Error("500"));
    const { container } = render(<OverviewView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Checked/));
    expect(visibleText(container)).not.toMatch(/to review/);
  });
});
