import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { ParentInvitation } from "@/lib/api/parent";

const { getInvitation, completeConsent, exerciseRight, requestCode } = vi.hoisted(() => ({
  getInvitation: vi.fn(),
  completeConsent: vi.fn(),
  exerciseRight: vi.fn(),
  requestCode: vi.fn(),
}));

// Replaced wholesale - see ParentDataManagement.test.tsx for why importOriginal
// deadlocks the jsdom worker here.
vi.mock("@/lib/api/parent", () => ({
  parentApi: { getInvitation, completeConsent, exerciseRight, requestCode },
}));

import { ParentPortal } from "./ParentPortal";

/**
 * The one tokenised link, and which screen it opens.
 *
 * A parent gets a single link and taps it whenever they think of it. The route
 * does not decide what to show - the record does. The failure this file exists
 * to prevent is asking a parent to consent to something they have already
 * consented to, or worse, already withdrawn.
 *
 * These render the REAL D01b and D01c beneath the portal rather than stubs, so
 * a wrong branch shows up as the wrong screen rather than as a passing test
 * against a mock that cannot be wrong.
 */

const TOKEN = "tok";

const INVITATION: ParentInvitation = {
  invitationId: "inv-1",
  studentFirstName: "Amara",
  schoolName: "Brightgate Academy",
  schoolPhone: null,
  schoolEmail: null,
  parentName: "Ngozi Okafor",
  parentContact: "ada.okoro@example.com",
  parentContactMethod: "email",
  status: "pending",
  consentTypes: ["data_processing"],
  expiresAt: "2026-12-01T00:00:00Z",
  decidedAt: null,
};

const inv = (over: Partial<ParentInvitation> = {}): ParentInvitation => ({
  ...INVITATION,
  ...over,
});

beforeEach(() => {
  getInvitation.mockReset();
  completeConsent.mockReset();
  exerciseRight.mockReset();
  requestCode.mockReset();
  requestCode.mockResolvedValue({ sent: true, expiresAt: "2026-12-01T00:10:00Z" });
});

describe("before the record arrives", () => {
  it("shows a loading state rather than either screen", () => {
    getInvitation.mockReturnValue(new Promise(() => {}));
    render(<ParentPortal token={TOKEN} />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Object to processing/ }),
    ).not.toBeInTheDocument();
  });

  it("reads the record exactly once", async () => {
    getInvitation.mockResolvedValue(inv());
    render(<ParentPortal token={TOKEN} />);
    await screen.findByRole("button", { name: /Yes, I give my consent/ });

    // Both screens used to fetch for themselves. One read means one loading
    // state and no window where the two disagree about the same record.
    expect(getInvitation).toHaveBeenCalledTimes(1);
    expect(getInvitation).toHaveBeenCalledWith(TOKEN);
  });
});

describe("which screen a parent lands on", () => {
  it("asks for consent when the school has not sent the request yet", async () => {
    getInvitation.mockResolvedValue(inv({ status: "not_sent" }));
    render(<ParentPortal token={TOKEN} />);

    expect(
      await screen.findByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
  });

  it("asks for consent while the decision is pending", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending" }));
    render(<ParentPortal token={TOKEN} />);

    expect(
      await screen.findByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
  });

  it("does NOT ask again once consent is confirmed", async () => {
    // The worst bug this surface could have: a parent who already said yes
    // being asked to say it again, with no sign their first answer landed.
    getInvitation.mockResolvedValue(inv({ status: "confirmed" }));
    render(<ParentPortal token={TOKEN} />);

    expect(await screen.findByText(/Amara[’']s Data on Nevo/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).not.toBeInTheDocument();
  });

  it("does NOT ask again after a withdrawal - it opens suspended", async () => {
    // Worse still: asking a parent who deliberately withdrew to consent again.
    getInvitation.mockResolvedValue(inv({ status: "withdrawn" }));
    render(<ParentPortal token={TOKEN} />);

    expect(
      await screen.findByText(/Amara[’']s account is suspended/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).not.toBeInTheDocument();
  });
});

describe("when the link does not resolve", () => {
  it("treats unknown, revoked and expired alike - all 404", async () => {
    getInvitation.mockRejectedValue(new ApiError(404, "not found"));
    render(<ParentPortal token={TOKEN} />);

    expect(await screen.findByText(/no longer active/i)).toBeInTheDocument();
    // Lydia, 4 Nov: true for an expired link AND a withdrawn one - the school
    // can't resend to a parent who withdrew, so nothing promises it.
    expect(document.body.textContent).toMatch(/Contact your child.s school\./);
    expect(document.body.textContent).not.toMatch(/send you a (fresh|new)|fresh (one|link)|send a new one/i);
    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).not.toBeInTheDocument();
  });

  it("distinguishes our own failure from a dead link", async () => {
    // A 500 is not the parent's link being wrong, and telling them it is would
    // send them to their school over a fault at our end.
    getInvitation.mockRejectedValue(new ApiError(500, "boom"));
    render(<ParentPortal token={TOKEN} />);

    // Lydia's words (SCRUM-321), and nothing about whether consent is
    // recorded - unread, the page doesn't know.
    expect(await screen.findByText(/couldn[’']t load this just now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no longer active/i)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/consent|recorded|safe/i);
  });
});

/**
 * Backlog 54: "Please try the link again in a moment" with nothing to press.
 * Our own failure gets a Try again that reads the link again in place; a dead
 * link does not, because asking again cannot revive it.
 */
describe("when the link can't be read just now", () => {
  it("offers Try again, and reads the link again when pressed", async () => {
    getInvitation
      .mockRejectedValueOnce(new ApiError(500, "boom"))
      .mockResolvedValueOnce(inv({ status: "pending" }));
    render(<ParentPortal token={TOKEN} />);

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
    expect(getInvitation).toHaveBeenCalledTimes(2);
  });

  it("offers no Try again on a dead link", async () => {
    getInvitation.mockRejectedValue(new ApiError(404, "not found"));
    render(<ParentPortal token={TOKEN} />);

    expect(await screen.findByText(/no longer active/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

/**
 * A CONFIRMED LINK OPENED AGAIN (L32, L101; S36 live 30 Nov). The server's
 * `parentAccountReady` says whether this guardian can sign in today:
 *  - not ready: D01e's "Welcome back" with setup, for ANY such parent, held
 *    child or not (L101);
 *  - ready: D01h, "You've already given consent for this";
 *  - absent (an answer from before S36): the data page, as it was.
 * "Not now" records nothing and the next open offers setup again (Lydia's
 * condition on L101).
 */
describe("a confirmed link, opened again", () => {
  it("not ready: Welcome back, the setup offer and Not now - for a child who isn't held", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed", parentAccountReady: false, ageCheck: "matched" }));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(
      /Amara’s consent is recorded and safe\. Whenever you’re ready, you can set up your parent account – it only takes a minute\./,
    );
    expect(screen.getByRole("button", { name: "Set up my account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not now" })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Any question is welcome – Amara’s school can help\./);
    // Not held: no held card.
    expect(screen.queryByText(/can.t start yet|confirm once more/)).toBeNull();
    // Not the data page, and nothing asked of the server beyond the read.
    expect(screen.queryByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeNull();
    expect(requestCode).not.toHaveBeenCalled();
  });

  it("not ready, child held: the same offer, with Lydia's held lines", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed", ageCheck: "mismatch", parentAccountReady: false }));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(screen.getByText("Amara can’t start yet.")).toBeInTheDocument();
    // The space after the name is its own node ({" "}), never left to JSX
    // text after an expression, which SWC drops in production.
    expect(document.body.textContent).toMatch(/Amara can’t start yet\./);
    expect(document.body.textContent).not.toMatch(/Amaracan/);
    expect(screen.getByText("You’ll need to confirm once more, signed in to your account.")).toBeInTheDocument();
    // The frame's "getting her class ready" is not a state the server has.
    expect(document.body.textContent).not.toMatch(/class ready|isn.t learning just yet/);
  });

  it("Not now goes on to the data page, sends nothing, and the next open offers setup again", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed", parentAccountReady: false }));
    const first = render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeInTheDocument();
    expect(requestCode).not.toHaveBeenCalled();
    expect(completeConsent).not.toHaveBeenCalled();
    expect(exerciseRight).not.toHaveBeenCalled();
    first.unmount();

    // Opened again: asked again, with no limit on how often.
    for (let i = 0; i < 2; i++) {
      const again = render(<ParentPortal token={TOKEN} />);
      expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Not now" }));
      await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ });
      again.unmount();
    }
    expect(requestCode).not.toHaveBeenCalled();
  });

  it("Set up my account opens the account setup, bound to the school's contact and this link", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed", parentAccountReady: false }));
    render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Set up my account" }));
    expect(screen.getByText("ada.okoro@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(requestCode).toHaveBeenCalledWith("ada.okoro@example.com", TOKEN));
  });

  it("ready: D01h, the date on the record, and one route to the data page", async () => {
    getInvitation.mockResolvedValue(
      inv({ status: "confirmed", parentAccountReady: true, decidedAt: "2026-11-14T10:00:00Z" }),
    );
    render(<ParentPortal token={TOKEN} />);
    expect(
      await screen.findByRole("heading", { name: "You’ve already given consent for this." }),
    ).toBeInTheDocument();
    expect(screen.getByText("It was recorded on 14 November 2026.")).toBeInTheDocument();
    expect(
      screen.getByText("You can see what Nevo holds, or change your mind, from your data page."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set up my account" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Go to your data page" }));
    expect(await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeInTheDocument();
  });

  it("ready with no readable date: no 'recorded on' sentence rather than a blank one", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed", parentAccountReady: true, decidedAt: null }));
    render(<ParentPortal token={TOKEN} />);
    await screen.findByRole("heading", { name: "You’ve already given consent for this." });
    expect(document.body.textContent).not.toMatch(/recorded on/);
  });

  it("an answer from before S36, with no parentAccountReady: the data page, as it was", async () => {
    getInvitation.mockResolvedValue(inv({ status: "confirmed" }));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back." })).toBeNull();
  });

  it("a withdrawal is not 'already given': it opens the suspended data page, ready or not", async () => {
    for (const ready of [true, false]) {
      getInvitation.mockResolvedValue(inv({ status: "withdrawn", parentAccountReady: ready }));
      const r = render(<ParentPortal token={TOKEN} />);
      expect(await screen.findByText(/Amara[’']s account is suspended/)).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Welcome back." })).toBeNull();
      expect(screen.queryByRole("heading", { name: /already given consent/ })).toBeNull();
      r.unmount();
    }
  });
});

/*
 * R9, A LAUNCH GAP (S5, live at backend b9142de, 1 Dec): a dead link - expired,
 * replaced or used - whose every type was agreed answers 410
 * consent_already_given on the read and on the complete. Sign-in or the code
 * that sets the account up; never "ask your school for a new link".
 */
describe("a dead link, everything agreed (R9)", () => {
  const given = (ready: boolean) =>
    new ApiError(410, "Gone", {
      detail: {
        code: "consent_already_given",
        message: "Consent was already given.",
        consentTypes: ["data_processing"],
        confirmedAt: "2026-11-14T10:00:00Z",
        parentContact: "ada.okoro@example.com",
        parentContactMethod: "email",
        parentAccountReady: ready,
      },
    });

  it("ready: D01h with the date it was recorded, and its route to the data page goes through sign-in", async () => {
    getInvitation.mockRejectedValue(given(true));
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    try {
      render(<ParentPortal token={TOKEN} />);
      expect(
        await screen.findByRole("heading", { name: "You’ve already given consent for this." }),
      ).toBeInTheDocument();
      expect(document.body.textContent).toMatch(/It was recorded on 14 November 2026\./);
      expect(document.body.textContent).not.toMatch(/no longer active|fresh link|new link/);
      fireEvent.click(screen.getByRole("button", { name: "Go to your data page" }));
      expect(assign).toHaveBeenCalledWith("/parent-sign-in");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("not ready: D01e's offer for 'your child', setup by code to the school's contact, and no Not now", async () => {
    getInvitation.mockRejectedValue(given(false));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Your child’s consent is recorded and safe\./);
    expect(document.body.textContent).toMatch(/your child’s school can help\./);
    expect(document.body.textContent).not.toMatch(/no longer active|fresh link|new link/);
    expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Set up my account" }));
    expect(screen.getByText("ada.okoro@example.com")).toBeInTheDocument();
    // "Maybe later" comes back to the offer: a dead link has nowhere on to go.
    fireEvent.click(screen.getByRole("button", { name: "Maybe later" }));
    expect(screen.getByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set up my account" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(requestCode).toHaveBeenCalledWith("ada.okoro@example.com", TOKEN));
  });

  it("the link dies while the form is open: the complete's 410 opens the same screen", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending" }));
    completeConsent.mockRejectedValue(given(true));
    render(<ParentPortal token={TOKEN} />);
    await screen.findByRole("heading", { name: /would like your okay/ });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "14" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "03" } });
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2014" } });
    fireEvent.click(screen.getByRole("button", { name: /Yes, I give my consent/ }));
    expect(
      await screen.findByRole("heading", { name: "You’ve already given consent for this." }),
    ).toBeInTheDocument();
  });

  it("a dead link never answered is still the old dead end", async () => {
    getInvitation.mockRejectedValue(new ApiError(404, "Not Found", { detail: "Not found" }));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
  });
});

/*
 * S90 (live at backend e820f78, 9 Dec): a dead link whose consent was withdrawn
 * answers 410 consent_withdrawn, with decidedAt and parentAccountReady, on the
 * read and the complete. It is the dead end - no fresh link is promised, as a
 * resend would be refused - and L144 brings back Lydia's L111 words, only for
 * a parent who has an account.
 */
describe("a dead link whose consent was withdrawn (S90, L144)", () => {
  const RESTORE = "If you change your mind, you can restore this yourself from your account.";
  const withdrawn = (ready: boolean) =>
    new ApiError(410, "Gone", {
      detail: {
        code: "consent_withdrawn",
        message: "You withdrew consent for your child.",
        consentTypes: ["data_processing"],
        decidedAt: "2026-12-01T10:00:00Z",
        parentContact: "ada.okoro@example.com",
        parentContactMethod: "email",
        parentAccountReady: ready,
      },
    });
  const deadEnd = () => {
    expect(document.body.textContent).not.toMatch(/fresh link|new link|couldn.t load|already given consent/);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  };
  const fillAndConsent = async () => {
    await screen.findByRole("heading", { name: /would like your okay/ });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "14" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "03" } });
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2014" } });
    fireEvent.click(screen.getByRole("button", { name: /Yes, I give my consent/ }));
  };

  it("opened, with an account: the dead end, and her line that it can be restored from the account", async () => {
    getInvitation.mockRejectedValue(withdrawn(true));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Contact your child’s school\./);
    expect(screen.getByText(RESTORE)).toBeInTheDocument();
    deadEnd();
  });

  it("opened, with no account: the dead end, and no line about an account they do not have", async () => {
    getInvitation.mockRejectedValue(withdrawn(false));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
    expect(screen.queryByText(RESTORE)).toBeNull();
    deadEnd();
  });

  it.each([true, false])(
    "the link dies while the form is open (account ready: %s): the complete's 410 is the same dead end",
    async (ready) => {
      getInvitation.mockResolvedValue(inv({ status: "pending" }));
      completeConsent.mockRejectedValue(withdrawn(ready));
      render(<ParentPortal token={TOKEN} />);
      await fillAndConsent();
      expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
      expect(document.body.textContent).toMatch(/Contact Brightgate Academy\./);
      if (ready) expect(screen.getByText(RESTORE)).toBeInTheDocument();
      else expect(screen.queryByText(RESTORE)).toBeNull();
      deadEnd();
    },
  );

  it("a cross-border answer whose link died the same way: the dead end, not 'try again'", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: ["cross_border_transfer"] }));
    completeConsent.mockRejectedValue(withdrawn(true));
    render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "I agree" }));
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
    expect(screen.getByText(RESTORE)).toBeInTheDocument();
    deadEnd();
  });

  it("consent_already_given is still R9's screen, not this one", async () => {
    getInvitation.mockRejectedValue(
      new ApiError(410, "Gone", {
        detail: { code: "consent_already_given", consentTypes: ["data_processing"], parentAccountReady: true },
      }),
    );
    render(<ParentPortal token={TOKEN} />);
    expect(
      await screen.findByRole("heading", { name: "You’ve already given consent for this." }),
    ).toBeInTheDocument();
    expect(screen.queryByText(RESTORE)).toBeNull();
  });
});

/*
 * L108, WIRED (S62 and S65, live at backend b9142de, 1 Dec): a link that asks
 * only cross-border transfer is Lydia's own request. "I agree" grants it; "Not
 * now" records the decline and goes on to the data page; a later open, with
 * declinedAt set, asks again in the same words.
 */
describe("a cross-border request (L108)", () => {
  const CROSS = ["cross_border_transfer"] as ParentInvitation["consentTypes"];
  const QUESTION = "Can Nevo keep your child’s work outside Nigeria?";

  it("opens Lydia's request, not D01b", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: CROSS }));
    render(<ParentPortal token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: QUESTION })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /would like your okay/ })).toBeNull();
    expect(completeConsent).not.toHaveBeenCalled();
  });

  it("I agree grants cross-border transfer alone, then the data page", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: CROSS }));
    completeConsent.mockResolvedValue({ confirmedTypes: ["cross_border_transfer"] });
    render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "I agree" }));
    expect(await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeInTheDocument();
    expect(completeConsent).toHaveBeenCalledTimes(1);
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, ["cross_border_transfer"]);
  });

  it("Not now sends nothing granted (S62 records the decline), then the data page", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: CROSS }));
    completeConsent.mockResolvedValue({ confirmedTypes: [], declinedTypes: ["cross_border_transfer"] });
    render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(await screen.findByRole("heading", { name: /Amara.s Data on Nevo/ })).toBeInTheDocument();
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, []);
  });

  it("a later open after Not now asks again, in the same words and nothing new", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: CROSS }));
    const first = render(<ParentPortal token={TOKEN} />);
    await screen.findByRole("heading", { name: QUESTION });
    const before = document.body.textContent;
    first.unmount();

    getInvitation.mockResolvedValue(
      inv({ status: "pending", consentTypes: CROSS, declinedAt: "2026-12-01T18:00:00Z" }),
    );
    render(<ParentPortal token={TOKEN} />);
    await screen.findByRole("heading", { name: QUESTION });
    expect(document.body.textContent).toBe(before);
  });

  it("a failed answer says so, changes nothing, and stays on the request", async () => {
    getInvitation.mockResolvedValue(inv({ status: "pending", consentTypes: CROSS }));
    completeConsent.mockRejectedValue(new ApiError(503, "Unavailable"));
    render(<ParentPortal token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "I agree" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Nothing has changed/);
    expect(screen.getByRole("heading", { name: QUESTION })).toBeInTheDocument();
  });

  it("an agreed cross-border link is never asked again", async () => {
    getInvitation.mockResolvedValue(
      inv({ status: "confirmed", consentTypes: CROSS, decidedAt: "2026-11-14T10:00:00Z", parentAccountReady: true }),
    );
    render(<ParentPortal token={TOKEN} />);
    expect(
      await screen.findByRole("heading", { name: "You’ve already given consent for this." }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: QUESTION })).toBeNull();
  });
});
