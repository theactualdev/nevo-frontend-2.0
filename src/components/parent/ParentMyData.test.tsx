import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ChildConsents, ParentChild } from "@/lib/api/parent";
import { ApiError } from "@/lib/api/client";

const { myChildren, myConsents, myWithdraw, myRestore, myObjection, myDataRequest, exerciseRight, search } =
  vi.hoisted(() => ({
    myChildren: vi.fn(),
    myConsents: vi.fn(),
    myWithdraw: vi.fn(),
    myRestore: vi.fn(),
    myObjection: vi.fn(),
    myDataRequest: vi.fn(),
    exerciseRight: vi.fn(),
    search: { value: "" },
  }));

// Replaced wholesale - see ParentDataManagement.test.tsx for why importOriginal
// deadlocks the jsdom worker here.
vi.mock("@/lib/api/parent", () => ({
  parentApi: { myChildren, myConsents, myWithdraw, myRestore, myObjection, myDataRequest, exerciseRight },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

import { ParentMyData, subjectFor } from "./ParentMyData";

/**
 * D01c for a SIGNED-IN parent (Lydia, L6, 14 Oct).
 *
 * The page is the tokenised link's, word for word. What these tests hold is
 * that its three rights go to the signed-in parent's OWN routes, for the child
 * the home linked to - never to a token, which a signed-in parent has none of.
 */

const AMARA: ParentChild = {
  studentId: "s-1",
  firstName: "Amara",
  lastName: "Okafor",
  status: "active",
  schoolId: "sc-1",
  schoolName: "Brightgate Academy",
};
const TUNDE: ParentChild = { ...AMARA, studentId: "s-2", firstName: "Tunde" };

const consents = (studentId: string, over: Partial<ChildConsents["consents"][number]> = {}): ChildConsents => ({
  studentId,
  studentFirstName: null,
  consents: [
    { consentType: "data_processing", status: "confirmed", decidedAt: "2026-09-01T09:00:00Z", stopsAccess: true, canWithdraw: true, ...over },
  ],
});

const outcome = (studentId: string) => ({
  requestId: "req-9",
  requestType: "object" as const,
  studentId,
  effect: "recorded",
  recordedAt: "2026-10-14T10:00:00Z",
});

beforeEach(() => {
  for (const f of [myChildren, myConsents, myWithdraw, myRestore, myObjection, myDataRequest, exerciseRight]) f.mockReset();
  search.value = "";
  myChildren.mockResolvedValue([AMARA, TUNDE]);
  myConsents.mockResolvedValue([consents("s-1"), consents("s-2")]);
  myWithdraw.mockImplementation(async (id: string) => outcome(id));
  myObjection.mockImplementation(async (id: string) => outcome(id));
  myDataRequest.mockImplementation(async (id: string) => outcome(id));
});

describe("which child", () => {
  it("is the one the home linked to", async () => {
    search.value = "child=s-2";
    render(<ParentMyData />);
    expect(await screen.findByText(/Tunde[’']s data on Nevo/i)).toBeInTheDocument();
  });

  it("is the first linked child when the link names none", async () => {
    render(<ParentMyData />);
    expect(await screen.findByText(/Amara[’']s data on Nevo/i)).toBeInTheDocument();
  });

  it("says so plainly when the account is linked to no child", async () => {
    myChildren.mockResolvedValue([]);
    render(<ParentMyData />);
    expect(await screen.findByText(/isn’t linked to a child yet/i)).toBeInTheDocument();
  });

  it("never dresses a failed read as a page of rights", async () => {
    myConsents.mockRejectedValue(new Error("down"));
    render(<ParentMyData />);
    expect(await screen.findByText(/couldn’t load this just now/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Object to processing/i })).not.toBeInTheDocument();
  });
});

describe("the rights go to the signed-in routes", () => {
  it("objects for this child, with the parent's words", async () => {
    search.value = "child=s-2";
    render(<ParentMyData />);
    await screen.findByText(/Tunde[’']s data on Nevo/i);

    fireEvent.click(screen.getByRole("button", { name: "Object to Processing" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Too much screen time  " } });
    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    expect(await screen.findByText(/Your request has been recorded and sent to the school\. They will reply to you directly\./)).toBeInTheDocument();
    expect(myObjection).toHaveBeenCalledWith("s-2", "Too much screen time");
    expect(exerciseRight).not.toHaveBeenCalled();
  });

  it("asks for this child's data", async () => {
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: /Request Amara[’']s data/i }));

    expect(await screen.findByText(/Your request has been recorded and sent to the school\. They will reply to you directly\./)).toBeInTheDocument();
    expect(screen.queryByText(/within 5 working days/i)).toBeNull();
    expect(myDataRequest).toHaveBeenCalledWith("s-1");
  });

  it("withdraws only after confirming, then shows the suspended state", async () => {
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: /^Withdraw consent$/i }));
    expect(myWithdraw).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: /Withdraw consent/i }).at(-1)!);
    expect(await screen.findByText(/account is suspended/i)).toBeInTheDocument();
    expect(myWithdraw).toHaveBeenCalledWith("s-1", undefined);
  });
});

describe("subjectFor", () => {
  it("arrives suspended when a withdrawn consent stopped access", () => {
    const s = subjectFor(
      AMARA,
      consents("s-1", { status: "withdrawn", decidedAt: "2026-10-01T09:00:00Z" }),
    );
    expect(s.status).toBe("withdrawn");
    expect(s.decidedAt).toBe("2026-10-01T09:00:00Z");
  });

  it("stays active when the withdrawn consent does not stop access", () => {
    const s = subjectFor(AMARA, consents("s-1", { status: "withdrawn", stopsAccess: false }));
    expect(s.status).toBe("confirmed");
  });

  it("names no parent, because there is no link to forward", () => {
    expect(subjectFor(AMARA, null).parentName).toBeNull();
  });
});

/**
 * Backlog 59: the signed-in data page's failure had no Try again and no way
 * back to the home - a dead end on a page about a parent's rights.
 */
describe("when the page can't be read", () => {
  it("offers Try again, and reads it again when pressed", async () => {
    myConsents.mockRejectedValueOnce(new Error("down"));
    render(<ParentMyData />);

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Amara[’']s data on Nevo/i)).toBeInTheDocument();
    expect(myConsents).toHaveBeenCalledTimes(2);
  });

  it("leads back to the home", async () => {
    myConsents.mockRejectedValue(new Error("down"));
    render(<ParentMyData />);

    expect(await screen.findByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/parent-portal",
    );
  });

  it("offers no Try again when nothing failed - an unlinked account isn't a fault", async () => {
    myChildren.mockResolvedValue([]);
    render(<ParentMyData />);

    expect(await screen.findByText(/isn’t linked to a child yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/parent-portal");
  });
});

/**
 * SCRUM-306 (Lydia, 7 Nov): a consent is withdrawn by the guardian who gave
 * it. A guardian added afterwards sees what a parent sees, and the route to
 * withdraw is ABSENT for them - not present and refused. The server says
 * which with `canWithdraw` on each consent; withdrawing takes them all, so the
 * control is theirs only when every one is.
 */
describe("withdrawal belongs to the guardian who gave it (SCRUM-306)", () => {
  it("is theirs when every consent held is", () => {
    expect(subjectFor(AMARA, consents("s-1")).canWithdraw).toBe(true);
  });

  it("isn't when any one isn't, or when none is held", () => {
    const mixed: ChildConsents = {
      ...consents("s-1"),
      consents: [
        ...consents("s-1").consents,
        { consentType: "cross_border_transfer", status: "confirmed", decidedAt: null, stopsAccess: false, canWithdraw: false },
      ],
    };
    expect(subjectFor(AMARA, mixed).canWithdraw).toBe(false);
    expect(subjectFor(AMARA, null).canWithdraw).toBe(false);
  });

  it("a guardian who didn't give it sees no Withdraw Consent at all, and keeps their other rights", async () => {
    myConsents.mockResolvedValue([consents("s-1", { canWithdraw: false })]);
    render(<ParentMyData />);
    expect(await screen.findByRole("button", { name: /Object to processing/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Withdraw Consent" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Withdraw consent/i })).toBeNull();
  });

  it("a refusal says whose it is, in the server's words, and offers nothing to try again", async () => {
    myWithdraw.mockRejectedValue(
      new ApiError(403, "Forbidden", {
        detail: {
          code: "consent_decision_belongs_to_another_guardian",
          message: "Only the guardian who gave this consent can withdraw it.",
        },
      }),
    );
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: /^Withdraw consent$/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /Withdraw consent/i }).at(-1)!);
    expect(await screen.findByText("Only the guardian who gave this consent can withdraw it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Withdraw consent/i })).toBeNull();
    expect(screen.queryByText(/couldn.t send that just now/i)).toBeNull();
  });
});

/**
 * THE WAY BACK (SCRUM-321, Lydia's D01c comment): the parent who withdrew
 * restores it from their own account (`POST .../consents/restore`), and the
 * page is read again so it shows what is now true. A guardian who didn't give
 * it is told neither that they withdrew nor that they can restore.
 */
describe("restoring from the account (SCRUM-321)", () => {
  const LINE =
    "If you change your mind, you can restore this yourself from your account. Your school cannot do it for you.";
  const withdrawn = (canWithdraw = true) =>
    consents("s-1", {
      status: "withdrawn",
      decidedAt: "2026-10-01T09:00:00Z",
      canWithdraw,
      restorable: true,
    });

  it("subjectFor: S44's restorable passes through both ways, and nothing when unsent", () => {
    expect(subjectFor(AMARA, withdrawn()).restorable).toBe(true);
    expect(
      subjectFor(AMARA, consents("s-1", { status: "withdrawn", restorable: false })).restorable,
    ).toBe(false);
    expect(subjectFor(AMARA, consents("s-1", { status: "withdrawn" }))).not.toHaveProperty("restorable");
    expect(subjectFor(AMARA, consents("s-1"))).not.toHaveProperty("restorable");
  });

  it("subjectFor: theirs to restore only when every withdrawn consent is", () => {
    expect(subjectFor(AMARA, withdrawn()).canRestore).toBe(true);
    expect(subjectFor(AMARA, withdrawn(false)).canRestore).toBe(false);
    expect(subjectFor(AMARA, consents("s-1")).canRestore).toBe(false);
  });

  it("the guardian who withdrew restores it, and the page reads as it now is", async () => {
    myConsents.mockResolvedValueOnce([withdrawn()]).mockResolvedValue([consents("s-1")]);
    myRestore.mockResolvedValue({
      ...outcome("s-1"),
      requestType: "restore_consent",
      effect: "Your child can use Nevo again. Their school has been told.",
    });
    render(<ParentMyData />);
    expect(await screen.findByText(LINE)).toBeInTheDocument();
    // D01c (928cf30): restoring is consenting again, so the terms come first.
    expect(screen.getByText("What you are agreeing to again")).toBeInTheDocument();
    expect(screen.getAllByText("What Nevo collects").length).toBeGreaterThan(0);
    // The retention term in Lydia's words (9 Nov, item 8), here too.
    expect(
      screen.getByText(
        "If you withdraw consent, Amara’s access stops straight away. Their records are not deleted at once. They are kept for a limited period and then permanently deleted.",
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/school decides what happens next/);
    expect(screen.getByText("Restoring puts Amara’s access back.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore consent" }));
    expect(
      await screen.findByText("Your child can use Nevo again. Their school has been told."),
    ).toBeInTheDocument();
    expect(myRestore).toHaveBeenCalledWith("s-1");
    expect(myConsents).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/account is suspended/i)).toBeNull();
    expect(screen.getByRole("button", { name: /^Withdraw consent$/i })).toBeInTheDocument();
  });

  it("a guardian who didn't give it is told neither that they withdrew nor that they can restore", async () => {
    myConsents.mockResolvedValue([withdrawn(false)]);
    const { container } = render(<ParentMyData />);
    expect(await screen.findByText(/account is suspended/i)).toBeInTheDocument();
    // Lydia's 10 (copy pass, 7 Nov).
    expect(container.textContent).toMatch(
      /Amara’s consent has been withdrawn, so they can’t use Nevo at the moment\. The adult who gave that consent is the only one who can restore it\./,
    );
    expect(screen.queryByText("What you are agreeing to again")).toBeNull();
    expect(container.textContent).not.toMatch(/You withdrew/);
    // D01c's line under Request is the withdrawing parent's; it told this one
    // they had withdrawn. The right itself stays.
    expect(container.textContent).not.toMatch(/after withdrawing consent/);
    expect(screen.getByRole("button", { name: /Request Amara.s data/i })).toBeInTheDocument();
    expect(screen.queryByText(LINE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore consent" })).toBeNull();
  });

  it("the guardian who withdrew is told they keep the right of access", async () => {
    myConsents.mockResolvedValue([withdrawn()]);
    render(<ParentMyData />);
    expect(
      await screen.findByText("You keep this right even after withdrawing consent."),
    ).toBeInTheDocument();
  });

  it("a refusal says whose it is, in the server's words, and takes the button away", async () => {
    myConsents.mockResolvedValue([withdrawn()]);
    myRestore.mockRejectedValue(
      new ApiError(403, "Forbidden", {
        detail: {
          code: "consent_decision_belongs_to_another_guardian",
          message: "Another of this child's grown-ups took this permission back, so only they can give it again.",
        },
      }),
    );
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore consent" }));
    expect(await screen.findByText(/only they can give it again/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore consent" })).toBeNull();
  });

  it("nothing left to restore reads the page again rather than failing", async () => {
    myConsents.mockResolvedValueOnce([withdrawn()]).mockResolvedValue([consents("s-1")]);
    myRestore.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "nothing_to_restore", message: "x" } }),
    );
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore consent" }));
    expect(await screen.findByRole("button", { name: /^Withdraw consent$/i })).toBeInTheDocument();
    expect(myConsents).toHaveBeenCalledTimes(2);
  });

  it("any other failure says nothing has changed, and keeps the button", async () => {
    myConsents.mockResolvedValue([withdrawn()]);
    myRestore.mockRejectedValue(new Error("offline"));
    render(<ParentMyData />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore consent" }));
    expect(await screen.findByText(/Nothing has changed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore consent" })).toBeEnabled();
  });
});

/*
 * D01g's "Her account" card, for every guardian (Lydia, L130; S12 live 3 Dec):
 * Account "Active", the Class, Lessons "Open" in the frame's words, and
 * otherwise Account "Not active" and Lessons "Not open" (L154, Lydia 8 Dec).
 * The child by name, never a pronoun.
 */
describe("the child's account (S12)", () => {
  it("shows Account, Class and Lessons as D01g draws them", async () => {
    myChildren.mockResolvedValue([{ ...AMARA, status: "active", classNames: ["JSS 2A"], lessonsOpen: true }]);
    render(<ParentMyData />);
    const card = await screen.findByRole("region", { name: "Amara’s account" });
    expect(card).toHaveTextContent("AccountActive");
    expect(card).toHaveTextContent("ClassJSS 2A");
    expect(card).toHaveTextContent("LessonsOpen");
  });

  it("L154: an account not active says Not active, and lessons not open say Not open - never why", async () => {
    myChildren.mockResolvedValue([{ ...AMARA, status: "invited", classNames: ["JSS 2A"], lessonsOpen: false }]);
    render(<ParentMyData />);
    const card = await screen.findByRole("region", { name: "Amara’s account" });
    expect(card).toHaveTextContent("AccountNot active");
    expect(card).toHaveTextContent("ClassJSS 2A");
    expect(card).toHaveTextContent("LessonsNot open");
    expect(card).not.toHaveTextContent(/invited|deactivated|consent/i);
  });

  it("an active account whose lessons aren't open says both, as they are", async () => {
    myChildren.mockResolvedValue([{ ...AMARA, status: "active", classNames: [], lessonsOpen: false }]);
    render(<ParentMyData />);
    const card = await screen.findByRole("region", { name: "Amara’s account" });
    expect(card).toHaveTextContent("AccountActive");
    expect(card).toHaveTextContent("LessonsNot open");
    expect(card).not.toHaveTextContent(/Class/);
  });

  it("draws no Lessons row when the read doesn't say", async () => {
    myChildren.mockResolvedValue([{ ...AMARA, status: "deactivated", classNames: [] }]);
    render(<ParentMyData />);
    const card = await screen.findByRole("region", { name: "Amara’s account" });
    expect(card).toHaveTextContent("AccountNot active");
    expect(card).not.toHaveTextContent(/Lessons/);
  });
});
