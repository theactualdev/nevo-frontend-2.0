import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { AgeCheck } from "@/lib/api/ageChecks";

const { held, schoolRecheck, resendParentNotice, history, getStudent, listClasses } = vi.hoisted(() => ({
  held: vi.fn(),
  history: vi.fn(),
  schoolRecheck: vi.fn(),
  resendParentNotice: vi.fn(),
  getStudent: vi.fn(),
  listClasses: vi.fn(),
}));

vi.mock("@/lib/api/ageChecks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/ageChecks")>();
  return { ...actual, ageChecksApi: { held, schoolRecheck, resendParentNotice, history } };
});
vi.mock("@/lib/api/students", () => ({ studentsApi: { get: getStudent } }));
vi.mock("@/lib/api/classes", () => ({ classesApi: { list: listClasses } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/admin/students/date-of-birth",
}));

import { DobHoldView } from "./DobHoldView";

/**
 * D30 Date of birth checks (SCRUM-243 as rewritten 20 Oct). The school sees
 * its own date - never the parent's - the one thing to do, and when the
 * record is removed. Whether a hold can clear is the server's `clearable`
 * (live 21 Oct), read as sent.
 */

const check = (over: Partial<AgeCheck> = {}): AgeCheck => ({
  id: "ac-tunde",
  studentId: "s-tunde",
  studentFirstName: "Tunde",
  schoolDateOfBirth: "2013-03-14",
  state: "mismatch",
  differs: true,
  blocksAccess: true,
  enrolledAgeBand: "11_13",
  holdReasons: ["reconfirmation_required"],
  schoolNotifiedAt: "2026-10-20T10:00:00Z",
  deletionDueAt: "2026-11-19T10:00:00Z",
  schoolRecheckedAt: null,
  parentReconfirmedAt: null,
  clearable: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  held.mockResolvedValue([check()]);
  history.mockResolvedValue([]);
  getStudent.mockResolvedValue({ id: "s-tunde", firstName: "Tunde", lastName: "Adeyemi", classIds: ["c-2a"] });
  listClasses.mockResolvedValue([{ id: "c-2a", name: "JSS 2A" }]);
});

const card = async () => (await screen.findByText("Tunde Adeyemi")).closest("li") as HTMLElement;

describe("nothing waiting", () => {
  it("says so plainly, with what will happen when something does", async () => {
    held.mockResolvedValue([]);
    render(<DobHoldView />);
    expect(
      await screen.findByRole("heading", { name: "No accounts are waiting on a date of birth" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All students/ })).toHaveAttribute("href", "/admin/students");
  });
});

describe("a hold waiting on the school", () => {
  it("shows the school's own date, never the parent's, and when the record is removed", async () => {
    render(<DobHoldView />);
    const c = await card();
    expect(within(c).getByText("JSS 2A")).toBeInTheDocument();
    expect(within(c).getByText("On hold · date of birth difference")).toBeInTheDocument();
    expect(within(c).getByText("14 March 2013")).toBeInTheDocument();
    expect(within(c).getByText("The parent’s date is not shown.")).toBeInTheDocument();
    expect(c).toHaveTextContent("If this isn’t resolved, Tunde’s record is removed on 19 November 2026.");
    // No count of days: the server sends the date, not a number.
    expect(c.textContent).not.toMatch(/days? (from today|left)/);
  });

  it("confirms the date as it stands, then says it's waiting on the parent", async () => {
    schoolRecheck.mockResolvedValue(check({ schoolRecheckedAt: "2026-10-21T09:00:00Z" }));
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "This date is correct" }));
    await waitFor(() => expect(schoolRecheck).toHaveBeenCalledWith("ac-tunde", "2013-03-14"));
    expect(await screen.findByRole("heading", { name: "You’ve confirmed Tunde’s date of birth" })).toBeInTheDocument();
    // SCRUM-321: the date only - "removed from their class", nothing about a resend.
    expect(
      screen.getByText(/Not active yet - waiting on the parent\. Tunde will be removed from their class on 19 November 2026\./),
    ).toBeInTheDocument();
  });

  it("says the notice went to everyone linked to the child, in Lydia's words, when the server says so (SCRUM-321)", async () => {
    // The re-check asks every linked parent and stamps parentNotifiedAt (66be3b8).
    schoolRecheck.mockResolvedValue(
      check({ schoolRecheckedAt: "2026-10-21T09:00:00Z", parentNotifiedAt: "2026-10-21T09:00:01Z" }),
    );
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "This date is correct" }));
    expect(
      await screen.findByText(/This notice went to everyone linked to Tunde\. Sent 21 October 2026\./),
    ).toBeInTheDocument();
    // D30b's pill beside the name while it's the parent's turn (AO-089).
    expect(within(await card()).getByText("Waiting on the parent")).toBeInTheDocument();
    // "as soon as the two dates agree" is not the whole rule (SCRUM-321);
    // her line for the ADMIN card stands in its place (13b, 7 Nov).
    expect(document.body.textContent).not.toMatch(/activates on its own|We’ve asked/);
    expect(document.body.textContent).toMatch(
      /The hold can clear once your record and the parent’s line up closely enough\./,
    );
    expect(document.body.textContent).not.toMatch(/her school.s record and yours/);
  });

  it("doesn't say anyone was asked when no parent account was there to ask", async () => {
    schoolRecheck.mockResolvedValue(check({ schoolRecheckedAt: "2026-10-21T09:00:00Z", parentNotifiedAt: null }));
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "This date is correct" }));
    expect(await screen.findByText(/Tunde’s parent now needs to enter the date again\./)).toBeInTheDocument();
    expect(screen.queryByText(/We’ve asked/)).toBeNull();
  });

  it("corrects it in place with the re-check, and says what the record now reads", async () => {
    schoolRecheck.mockResolvedValue(
      check({ schoolDateOfBirth: "2014-09-03", schoolRecheckedAt: "2026-10-21T09:00:00Z" }),
    );
    render(<DobHoldView />);
    const c = await card();
    fireEvent.click(within(c).getByRole("button", { name: "Correct it" }));
    fireEvent.change(within(c).getByLabelText("Tunde’s date of birth"), { target: { value: "2014-09-03" } });
    fireEvent.click(within(c).getByRole("button", { name: "Save the corrected date" }));
    await waitFor(() => expect(schoolRecheck).toHaveBeenCalledWith("ac-tunde", "2014-09-03"));
    expect(await screen.findByRole("heading", { name: "You’ve updated Tunde’s date of birth" })).toBeInTheDocument();
    expect(screen.getByText(/Your record now reads 3 September 2014\./)).toBeInTheDocument();
  });
});

describe("whether it can clear is the server's to say", () => {
  it("when the server says it can't clear, drops the confirm and says so plainly", async () => {
    held.mockResolvedValue([check({ clearable: false })]);
    render(<DobHoldView />);
    const c = await card();
    expect(within(c).getByText("On hold · needs a correction")).toBeInTheDocument();
    expect(within(c).queryByRole("button", { name: "This date is correct" })).toBeNull();
    expect(c).toHaveTextContent(
      "As things stand, Tunde’s account won’t activate on either date. Confirming the date above won’t change that. Correcting your admissions record is what can.",
    );
    expect(within(c).getByRole("button", { name: "Correct it" })).toBeInTheDocument();
  });

  it("when the server says it can clear, is the ordinary re-check, and claims nothing more", async () => {
    held.mockResolvedValue([check({ clearable: true })]);
    render(<DobHoldView />);
    const c = await card();
    expect(within(c).getByRole("button", { name: "This date is correct" })).toBeInTheDocument();
    expect(within(c).getByRole("button", { name: "Correct it" })).toBeInTheDocument();
    expect(c.textContent).not.toMatch(/won.t activate/);
  });
});

describe("refusals", () => {
  it("says a closed check is closed", async () => {
    schoolRecheck.mockRejectedValue(new ApiError(410, "Gone", { detail: { code: "age_check_expired" } }));
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "This date is correct" }));
    expect(await screen.findByText("This check has closed, so the date can’t be changed here.")).toBeInTheDocument();
  });

  it("reads the list again when the hold has already gone", async () => {
    schoolRecheck.mockRejectedValue(new ApiError(409, "Conflict", { detail: { code: "age_check_not_pending" } }));
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "This date is correct" }));
    await waitFor(() => expect(held).toHaveBeenCalledTimes(2));
  });
});

describe("waiting on the parent", () => {
  it("tells the school it has done its part", async () => {
    held.mockResolvedValue([check({ schoolRecheckedAt: "2026-10-21T09:00:00Z" })]);
    render(<DobHoldView />);
    expect(await screen.findByText(/You’ve done your part on these\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "This date is correct" })).toBeNull();
  });

  /*
   * D30b (design 1397ec4), reduced to what the server makes true: when it was
   * sent, and a resend. No parent named - the notice goes to every linked
   * parent with an active account - and no count of days to removal.
   */
  const asked = (over: Partial<AgeCheck> = {}) =>
    check({
      schoolRecheckedAt: "2026-10-21T09:00:00Z",
      parentNotifiedAt: "2026-10-21T09:00:01Z",
      ...over,
    });

  it("says when the request went, and resends it, with the new date (D30b)", async () => {
    held.mockResolvedValue([asked()]);
    resendParentNotice.mockResolvedValue(asked({ parentNotifiedAt: "2026-11-04T12:00:00Z" }));
    render(<DobHoldView />);
    const c = await card();
    expect(c).toHaveTextContent("Sent 21 October 2026");
    fireEvent.click(within(c).getByRole("button", { name: "Resend the request" }));
    expect(await within(c).findByText("Request resent")).toBeInTheDocument();
    expect(resendParentNotice).toHaveBeenCalledWith("ac-tunde");
    expect(c).toHaveTextContent("Sent 4 November 2026");
    // The removal date stays the date the server sends - a resend doesn't move it.
    expect(c).toHaveTextContent("Tunde will be removed from their class on 19 November 2026.");
    expect(c.textContent).not.toMatch(/days from today|Mr\./);
  });

  it("says plainly when it went in the last few minutes, and keeps the button", async () => {
    held.mockResolvedValue([asked()]);
    resendParentNotice.mockRejectedValue(
      new ApiError(429, "Too Many Requests", { detail: { code: "parent_notice_recently_sent" } }),
    );
    render(<DobHoldView />);
    const c = await card();
    fireEvent.click(within(c).getByRole("button", { name: "Resend the request" }));
    expect(
      await within(c).findByText("It went in the last few minutes, so it hasn't been sent again."),
    ).toBeInTheDocument();
    expect(within(c).getByRole("button", { name: "Resend the request" })).toBeInTheDocument();
  });

  it("says when no linked parent has an account to send it to", async () => {
    held.mockResolvedValue([asked()]);
    resendParentNotice.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "parent_account_unavailable" } }),
    );
    render(<DobHoldView />);
    const c = await card();
    fireEvent.click(within(c).getByRole("button", { name: "Resend the request" }));
    expect(
      await within(c).findByText(
        "No parent linked to Tunde has an active Nevo account, so there's no one to send it to.",
      ),
    ).toBeInTheDocument();
  });

  it("reads the list again when the hold has already gone", async () => {
    held.mockResolvedValue([asked()]);
    resendParentNotice.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "age_check_not_pending" } }),
    );
    render(<DobHoldView />);
    fireEvent.click(within(await card()).getByRole("button", { name: "Resend the request" }));
    await waitFor(() => expect(held).toHaveBeenCalledTimes(2));
  });

  it("offers no resend when nobody was asked in the first place", async () => {
    held.mockResolvedValue([asked({ parentNotifiedAt: null })]);
    render(<DobHoldView />);
    const c = await card();
    expect(within(c).queryByRole("button", { name: "Resend the request" })).toBeNull();
    expect(c.textContent).not.toMatch(/sent \d/);
  });

});

describe("both checks done and it still holds (S5, design cb527bf)", () => {
  const both = (over: Partial<AgeCheck> = {}) =>
    check({
      schoolRecheckedAt: "2026-10-21T09:00:00Z",
      parentReconfirmedAt: "2026-10-21T12:00:00Z",
      parentName: "Mrs. Adeyemi",
      ...over,
    });

  it("never offers the check again - the loop people were stuck in", async () => {
    held.mockResolvedValue([both()]);
    render(<DobHoldView />);
    const c = await card();
    expect(within(c).getByText("On hold · both checks done")).toBeInTheDocument();
    expect(within(c).queryByRole("button", { name: "This date is correct" })).toBeNull();
    expect(within(c).queryByRole("button", { name: "Correct it" })).toBeNull();
    // The intro tells a school to check each one; this card asks no check.
    expect(screen.queryByText(/Check each one against your record/)).toBeNull();
  });

  it("says what it waits on and who can move it, the parent named as the server sends", async () => {
    held.mockResolvedValue([both()]);
    render(<DobHoldView />);
    const said = (await card()).textContent ?? "";
    expect(said).toMatch(/we’ve heard back from Mrs\. Adeyemi\. The two still differ/);
    expect(said).toMatch(/Your record reads 14 March 2013; Mrs\. Adeyemi’s doesn’t match it\./);
    // Not a dead end (Lydia, 28 Oct): one agreed date, then support.
    expect(said).toMatch(
      /You and Mrs\. Adeyemi together\. Agree Tunde’s real date between you, then send it to us at support@nevolearning\.com\./,
    );
    // Since ed123cb the server tells the parent when their second check leaves it held.
    expect(said).toMatch(
      /We’ve let Mrs\. Adeyemi know the dates still don’t match\. If it isn’t settled, Tunde’s record is removed on 19 November 2026\./,
    );
    // Held from the frame: no roster route sets the date, and no day count is ours to give.
    expect(screen.queryByRole("link", { name: /Set the agreed date/ })).toBeNull();
    expect(said).not.toMatch(/days from today/);
  });

  it("says no year group is recorded, when that's the server's reason (Lydia, 2 Nov)", async () => {
    held.mockResolvedValue([
      both({ differs: false, holdReasons: ["enrolled_age_band_unavailable"], enrolledAgeBand: null }),
    ]);
    render(<DobHoldView />);
    const said = (await card()).textContent ?? "";
    expect(said).toMatch(
      /Tunde’s date of birth is confirmed, but no year group is recorded for them\. Check the enrolment on their record\./,
    );
    expect(said).not.toMatch(/does not match the year group|still differ|Who can move it/);
  });

  it("says what's true when the dates agree but fall outside the year group (Lydia, 31 Oct, Q12)", async () => {
    // Agreeing dates can still hold - outside the enrolled age band.
    held.mockResolvedValue([both({ differs: false })]);
    render(<DobHoldView />);
    const said = (await card()).textContent ?? "";
    expect(said).toMatch(
      /The dates now agree, but the date of birth does not match the year group Tunde is enrolled in, and the school needs to check the enrolment rather than the date\./,
    );
    // Nothing that says the dates differ, and nothing about agreeing one.
    expect(said).not.toMatch(/still differ|doesn’t match it|We’ve let/);
    expect(said).not.toMatch(/What it’s waiting on|Who can move it/);
    // Still a way to support, and still the removal date.
    expect(within(await card()).getByRole("link", { name: "This doesn’t look right to me" })).toBeInTheDocument();
    expect(said).toMatch(/Tunde’s record is removed on 19 November 2026\./);
  });

  it("says where the agreed date goes - support, by email, with the child named", async () => {
    held.mockResolvedValue([both()]);
    render(<DobHoldView />);
    const link = within(await card()).getByRole("link", { name: "support@nevolearning.com" });
    const href = link.getAttribute("href") ?? "";
    expect(href.startsWith("mailto:support@nevolearning.com?")).toBe(true);
    expect(decodeURIComponent(href)).toMatch(/Agreed date of birth for Tunde/);
  });

  it("emails support with the child's first name, not a form", async () => {
    held.mockResolvedValue([both()]);
    render(<DobHoldView />);
    const link = within(await card()).getByRole("link", { name: "This doesn’t look right to me" });
    const href = link.getAttribute("href") ?? "";
    expect(href.startsWith("mailto:support@nevolearning.com?")).toBe(true);
    expect(decodeURIComponent(href)).toMatch(/Tunde/);
  });

  it("says 'the parent' when the server names no one", async () => {
    held.mockResolvedValue([both({ parentName: null })]);
    render(<DobHoldView />);
    const said = (await card()).textContent ?? "";
    expect(said).toMatch(/You and Tunde’s parent together\./);
    expect(said).toMatch(/the parent’s doesn’t match it\./);
  });
});

/**
 * ITEM 17 (Teslim, 7 Nov): a child can be held for a ROSTER GAP - the dates
 * agree, but no single year group is recorded (`enrolled_age_band_unavailable`,
 * `differs` false). Nothing may say the dates differ for that child (Lydia's
 * 4 Nov principle: an untrue state is worse than a missing one).
 */
describe("a roster gap on Date of birth checks (item 17)", () => {
  const gap = (over: Partial<AgeCheck> = {}) =>
    check({
      id: "ac-gap",
      studentId: "s-gap",
      studentFirstName: "Kemi",
      differs: false,
      holdReasons: ["enrolled_age_band_unavailable"],
      clearable: true,
      ...over,
    });

  it("sits under Lydia's heading with her label - never 'date of birth difference' or the 'differs' heading (SCRUM-321)", async () => {
    held.mockResolvedValue([gap()]);
    getStudent.mockResolvedValue({ id: "s-gap", firstName: "Kemi", lastName: "Ade", classIds: [] });
    const { container } = render(<DobHoldView />);
    expect(await screen.findByText("Kemi Ade")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Held for a missing year group" })).toBeInTheDocument();
    const group = screen.getByRole("list", { name: "Held for a missing year group" });
    expect(group).toHaveTextContent("Kemi Ade");
    expect(group).toHaveTextContent("No year group on the roster");
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/date of birth difference/);
    expect(text).not.toMatch(/date of birth a parent gave differs/);
  });

  it("keeps the 'differs' heading for the children whose dates do differ, with the gap below it", async () => {
    held.mockResolvedValue([gap(), check()]);
    getStudent.mockImplementation(async (id: string) =>
      id === "s-gap"
        ? { id: "s-gap", firstName: "Kemi", lastName: "Ade", classIds: [] }
        : { id: "s-tunde", firstName: "Tunde", lastName: "Adeyemi", classIds: ["c-2a"] },
    );
    const { container } = render(<DobHoldView />);
    await screen.findByText("Kemi Ade");
    await screen.findByText("Tunde Adeyemi");
    const differing = screen.getByRole("list", { name: "Dates that differ" });
    expect(differing).toHaveTextContent("Tunde Adeyemi");
    expect(differing).toHaveTextContent("On hold · date of birth difference");
    expect(differing).not.toHaveTextContent("Kemi Ade");
    const text = container.textContent ?? "";
    expect(text.indexOf("date of birth a parent gave differs")).toBeLessThan(text.indexOf("Tunde Adeyemi"));
    expect(text.indexOf("Tunde Adeyemi")).toBeLessThan(text.indexOf("Held for a missing year group"));
    expect(text.indexOf("Held for a missing year group")).toBeLessThan(text.indexOf("Kemi Ade"));
  });

  it("a year-group child waiting on the parent can still be resent, from inside the group", async () => {
    const waiting = gap({ schoolRecheckedAt: "2026-10-21T09:00:00Z", parentNotifiedAt: "2026-10-21T09:00:01Z" });
    held.mockResolvedValue([waiting]);
    resendParentNotice.mockResolvedValue({ ...waiting, parentNotifiedAt: "2026-11-04T12:00:00Z" });
    getStudent.mockResolvedValue({ id: "s-gap", firstName: "Kemi", lastName: "Ade", classIds: [] });
    render(<DobHoldView />);
    await screen.findByText("Kemi Ade");
    const group = screen.getByRole("list", { name: "Held for a missing year group" });
    expect(group).toHaveTextContent("This notice went to everyone linked to Kemi.");
    fireEvent.click(within(group).getByRole("button", { name: "Resend the request" }));
    expect(await within(group).findByText("Request resent")).toBeInTheDocument();
    expect(resendParentNotice).toHaveBeenCalledWith("ac-gap");
  });
});

/*
 * BACKLOG 13: after a reload, what the school did comes from the check's own
 * history, not page state. A correction kept reading "You've confirmed…" and
 * lost "Your record now reads {date}". Until the history answers - and if it
 * can't - no heading claims either.
 */
describe("waiting on the parent, after a reload", () => {
  const waiting = () =>
    check({ schoolRecheckedAt: "2026-10-21T09:00:00Z", parentNotifiedAt: "2026-10-21T09:00:01Z" });
  const edit = (prev: string | null, next: string | null, over: Record<string, unknown> = {}) => ({
    previousSchoolDateOfBirth: prev,
    newSchoolDateOfBirth: next,
    actorUserId: "u1",
    actorName: "Mrs Adebayo",
    changedAt: "2026-10-21T09:00:00Z",
    source: "school_recheck",
    ...over,
  });

  it("a correction still reads as one, with the school's new date", async () => {
    held.mockResolvedValue([waiting()]);
    history.mockResolvedValue([edit("2013-03-14", "2013-05-02")]);
    render(<DobHoldView />);
    const c = await card();
    expect(await within(c).findByRole("heading", { name: "You’ve updated Tunde’s date of birth" })).toBeInTheDocument();
    expect(c).toHaveTextContent("Your record now reads 2 May 2013.");
  });

  it("a confirmation reads as one", async () => {
    held.mockResolvedValue([waiting()]);
    history.mockResolvedValue([edit("2013-03-14", "2013-03-14")]);
    render(<DobHoldView />);
    const c = await card();
    expect(await within(c).findByRole("heading", { name: "You’ve confirmed Tunde’s date of birth" })).toBeInTheDocument();
    expect(c).not.toHaveTextContent("Your record now reads");
  });

  it("reads the school's latest re-check, and never a parent's confirmation", async () => {
    held.mockResolvedValue([waiting()]);
    history.mockResolvedValue([
      edit("2013-03-14", "2013-03-14", { changedAt: "2026-10-20T09:00:00Z" }),
      edit("2013-03-14", "2013-05-02", { changedAt: "2026-10-21T09:00:00Z" }),
      edit("2013-05-02", null, { changedAt: "2026-10-22T09:00:00Z", source: "parent_confirmation", dateInForce: "2013-06-30" }),
    ]);
    render(<DobHoldView />);
    const c = await card();
    expect(await within(c).findByRole("heading", { name: "You’ve updated Tunde’s date of birth" })).toBeInTheDocument();
    expect(c).toHaveTextContent("Your record now reads 2 May 2013.");
    expect(c).not.toHaveTextContent("30 June 2013");
  });

  it("claims neither when the history can't be read", async () => {
    held.mockResolvedValue([waiting()]);
    history.mockRejectedValue(new Error("500"));
    render(<DobHoldView />);
    const c = await card();
    await waitFor(() => expect(history).toHaveBeenCalled());
    expect(within(c).queryByRole("heading", { name: /You’ve (updated|confirmed)/ })).toBeNull();
    expect(c).toHaveTextContent("Not active yet - waiting on the parent.");
  });
});
