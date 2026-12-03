import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { ParentInvitation } from "@/lib/api/parent";

const { completeConsent, requestCode, verifyCode, setSession } = vi.hoisted(() => ({
  completeConsent: vi.fn(),
  requestCode: vi.fn(),
  verifyCode: vi.fn(),
  setSession: vi.fn(),
}));

// Replaced wholesale - pulling the real module in alongside `client.ts` hangs
// the jsdom worker for 60s. See ParentDataManagement.test.tsx. `apiErrorCode`
// is re-implemented rather than imported for the same reason; it is six lines
// and pinned by its own tests in the node project.
vi.mock("@/lib/api/parent", () => ({
  parentApi: { completeConsent, requestCode, verifyCode },
  apiErrorCode: (detail: unknown) => {
    if (!detail || typeof detail !== "object") return null;
    const inner = (detail as { detail?: unknown }).detail;
    if (!inner || typeof inner !== "object") return null;
    const code = (inner as { code?: unknown }).code;
    return typeof code === "string" && code ? code : null;
  },
}));
vi.mock("@/lib/auth/session", () => ({ setSession }));

import { ParentConsent } from "./ParentConsent";

/**
 * D01b asks the child's date of birth BEFORE consent (design 1397ec4), so
 * "Yes" waits on it. Every test that consents types one first.
 */
function giveConsent(day = "12", month = "03", year = "2013") {
  fireEvent.change(screen.getByLabelText("Day"), { target: { value: day } });
  fireEvent.change(screen.getByLabelText("Month"), { target: { value: month } });
  fireEvent.change(screen.getByLabelText("Year"), { target: { value: year } });
  fireEvent.click(screen.getByRole("button", { name: /Yes, I give my consent/ }));
}

/**
 * D01b Parent Consent (SCRUM-80).
 *
 * The screen that actually collects consent, so the assertions are about two
 * things: that a tap really reaches the API, and that the page never claims
 * something Nevo has not done. The second matters more than it sounds - this
 * is the page a school points a parent at to satisfy a legal obligation, and
 * a single unfounded sentence on it undermines the rest.
 */

const TOKEN = "consent-token-xyz";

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
  completeConsent.mockReset();
  requestCode.mockReset();
  verifyCode.mockReset();
  setSession.mockReset();
  // 202 with no body a screen can branch on - see `ParentCodeSent`.
  requestCode.mockResolvedValue({ sent: true, expiresAt: "2026-12-01T00:10:00Z" });
  completeConsent.mockResolvedValue({
    invitationId: "inv-1",
    parentLinkId: "pl-1",
    parentId: "p-1",
    studentId: "s-1",
    confirmedTypes: ["data_processing"],
    completedAt: "2026-09-08T10:00:00Z",
    receiptSentTo: null,
  });
});

describe("the request", () => {
  it("names the school and the child, in the school's words", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    expect(
      screen.getByRole("heading", {
        name: /Amara[’']s school would like your okay to get Amara started on Nevo\./,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Brightgate Academy/).length).toBeGreaterThan(0);
  });

  it("states all three promises, including the right to withdraw", () => {
    // "You can withdraw any time" is the one that makes the consent informed.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    expect(screen.getByText(/What Amara does/)).toBeInTheDocument();
    expect(screen.getByText(/What we keep/)).toBeInTheDocument();
    expect(screen.getByText(/You stay in control/)).toBeInTheDocument();
    expect(screen.getByText(/You can withdraw any time/)).toBeInTheDocument();
  });

  it("offers one blanket consent and no per-type toggles", () => {
    // Design ruled one consent, one tap: the DSA defines the scope, so there is
    // nothing here to tick. A checkbox would invent a choice the school already
    // made.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
  });

  it("gives the question route equal footing, not a buried link", () => {
    // "No dark patterns" is a literal requirement of this frame.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    expect(
      screen.getByRole("button", { name: /I have a question first/ }),
    ).toBeInTheDocument();
  });

  it("uses no gendered pronoun anywhere, for any child", () => {
    // This screen was written from the Amara frame and carried "she"/"her"
    // seven times - on the first page a parent ever sees, about their own
    // child. The payload carries a NAME and no pronoun, so the copy uses the
    // name where it reads naturally and "they" everywhere else.
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    // Word boundaries are load-bearing here. Without them this matches the
    // "he" inside "the" and "they" and could never pass; written through a
    // shell they were mangled into literal backspace characters, which made
    // it match nothing and never FAIL. Verified by putting a "she" back.
    expect(container.textContent ?? "").not.toMatch(/\b(she|her|hers|him|his)\b/i);
  });

  it("stays pronoun-free on the three promises when opened out", () => {
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    // The three promises are the densest copy on the page and where the
    // pronouns were thickest.
    expect(container.textContent).toMatch(/at their own pace/);
    expect(container.textContent).toMatch(/how they[’']re getting on/);
    expect(container.textContent).toMatch(
      /Amara[’']s progress carries between lessons, terms and devices\./,
    );
  });

  it("doesn't promise progress is ALWAYS saved - an overclaim (Lydia, 5 Nov)", () => {
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    expect(container.textContent).not.toMatch(/always saved/i);
  });

  it("capitalises a nameless student's stand-in at the head of the heading", () => {
    // The API sends the literal string "your child" when no first name exists.
    render(
      <ParentConsent token={TOKEN} invitation={inv({ studentFirstName: "your child" })} />,
    );

    expect(
      screen.getByRole("heading", { name: /^Your child[’']s school would like/ }),
    ).toBeInTheDocument();
  });
});

describe("giving consent", () => {
  /*
   * THIS USED TO ASSERT "the token, which is the whole request" — and on
   * 21 Sep it stopped being the whole request. `CompleteParentConsentRequest`
   * made `grantedTypes` REQUIRED, so the call 422'd and no consent was
   * recorded for anyone. `npm run contract` caught it; this test did not,
   * because it pinned the shape we were sending rather than the shape the
   * endpoint wanted.
   */
  it("sends the token AND the invitation's own consent types", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();

    // The parent's name, as the school gave it, filled in and left as is (L115).
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, ["data_processing"], "2013-03-12", "Ngozi Okafor");
    expect(await screen.findByText(/that[’']s all we needed/i)).toBeInTheDocument();
  });

  it("never grants a type the invitation did not ask about", async () => {
    // The grant comes from the invitation, never composed here. Widening it
    // would record a consent the parent was never shown — and the contract
    // now says each type is "asked and answered on its own", with
    // cross-border transfer named as the reason why.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();

    const sent = completeConsent.mock.calls[0][1] as string[];
    expect(sent).toEqual(["data_processing"]);
    expect(sent).not.toContain("cross_border_transfer");
  });

  it("never reports success on a failure", async () => {
    // The assertion this file exists for. A parent must not be told consent was
    // recorded when nothing left the browser - the school would then believe it
    // has a consent it does not have.
    completeConsent.mockRejectedValueOnce(new Error("network"));
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    giveConsent();

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t record/i);
    expect(screen.queryByText(/that’s all we needed/i)).not.toBeInTheDocument();
  });

  it("says why when the address already belongs to a staff or student account", async () => {
    /*
     * 29 Sep: a test request sent to an address that was already an admin's.
     * The backend answers `parent_account_conflict`, and the page said "try
     * again in a moment" - which can never work. The fix is the school's.
     */
    completeConsent.mockRejectedValueOnce(
      new ApiError(409, "conflict", {
        detail: {
          code: "parent_account_conflict",
          message: "That contact belongs to an incompatible account.",
        },
      }),
    );
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    giveConsent();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/already used for a different kind of Nevo account/);
    expect(alert).toHaveTextContent(/send the request to a different email address/);
    expect(alert).not.toHaveTextContent(/try again/i);
    expect(screen.queryByText(/that’s all we needed/i)).not.toBeInTheDocument();
  });

  it("treats a dead link as the end of the road, not a retry", async () => {
    completeConsent.mockRejectedValueOnce(new ApiError(404, "gone"));
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    giveConsent();

    expect(await screen.findByText(/no longer active/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).not.toBeInTheDocument();
    // Lydia, 4 Nov: no promise the school can't keep - its resend is refused
    // for a parent who consented or withdrew, and a 404 can't tell those apart.
    expect(document.body.textContent).toMatch(/been replaced by a newer one\. Contact Brightgate Academy\./);
    expect(document.body.textContent).not.toMatch(/send you a (fresh|new)|fresh (one|link)|send a new one/i);
  });
});

describe("the receipt line", () => {
  // This line was WITHHELD until 10 Sep, because nothing sent a copy and the
  // frame's "a copy has been sent to your phone" would have been a lie. It is
  // rendered now, but only from `receiptSentTo` - never assumed.

  async function consentWith(receipt: "email" | "sms" | null) {
    completeConsent.mockResolvedValue({
      invitationId: "inv-1",
      parentLinkId: "pl-1",
      parentId: "p-1",
      studentId: "s-1",
      confirmedTypes: ["data_processing"],
      completedAt: "2026-09-10T10:00:00Z",
      receiptSentTo: receipt,
    });
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
  }

  /*
   * THESE TWO USED TO ASSERT THE CHANNEL - "sent to your phone" for `sms`,
   * "sent to your email" for `email`. SCRUM-162 (20 Sep) makes parent contact
   * email only, so the screen no longer names a channel at all.
   *
   * It does NOT simply hard-code "email", which was the obvious move and the
   * wrong one: the deployed `ParentContactMethod` is still `email | sms` and
   * the backend half has not landed, so an invitation created before the
   * ruling can still arrive declaring SMS. Telling that parent their copy went
   * to their email would be a lie, on the one page whose entire job is to be
   * trustworthy. Method-neutral is true under both.
   */
  /*
   * Scoped to the receipt line itself, not the whole screen. `AccountSetup`
   * legitimately labels its contact field "Your email address" on the email
   * path — that is the field the parent is looking at, not a claim about where
   * a receipt went. An earlier draft asserted across the document and failed
   * on that label, which would have been the wrong thing to "fix" in the code.
   */
  const receiptLine = () =>
    screen.getByText(/copy of your consent has been sent/i);

  it("confirms a copy was sent without naming a channel - sms record", async () => {
    await consentWith("sms");
    expect(receiptLine()).toHaveTextContent(
      /copy of your consent has been sent to you\./i,
    );
    expect(receiptLine()).not.toHaveTextContent(/your phone|your email/i);
  });

  it("confirms a copy was sent without naming a channel - email record", async () => {
    await consentWith("email");
    expect(receiptLine()).toHaveTextContent(
      /copy of your consent has been sent to you\./i,
    );
    expect(receiptLine()).not.toHaveTextContent(/your phone|your email/i);
  });

  it("says NOTHING when no copy was sent", async () => {
    // The whole reason the field exists. Claiming a receipt a parent does not
    // have is the small untruth this page cannot afford.
    await consentWith(null);
    expect(screen.queryByText(/copy of your consent/i)).not.toBeInTheDocument();
  });
});

describe("setting up a parent account", () => {
  it("offers the account straight after consent, and a way past it", async () => {
    // The primary is "Continue" now, not "Set up my parent account": D01b's
    // success copy already says what this is for, and D02 - which this is -
    // opens on confirming the contact rather than on a second invitation.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);

    expect(screen.getByRole("button", { name: /^Continue$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Maybe later/i })).toBeInTheDocument();
    // Setting up must never look compulsory - consent is already recorded.
    expect(screen.queryByText(/must|required/i)).not.toBeInTheDocument();
  });

  /*
   * D02, the code flow. These replaced a set of password tests wholesale on
   * 11 Sep: `POST /consents/parent/{token}/account` and
   * `POST /auth/login/parent` were removed - "gone, not deprecated" - and
   * nothing on the parent path takes a password now. The `sms-only` state
   * those tests pinned is gone too, because a code reaches an SMS-first parent
   * exactly as well as an email one, which is the whole reason for the change.
   */

  const reachCodeStep = async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/ }));
    return screen.findByLabelText("Digit 1 of 4");
  };

  const typeCode = (code: string) => {
    [...code].forEach((d, i) => {
      fireEvent.change(screen.getByLabelText(`Digit ${i + 1} of 4`), {
        target: { value: d },
      });
    });
  };

  it("sends the code to the school's contact, bound to the consent token", async () => {
    // The token is what stops a link holder redirecting the code somewhere of
    // their choosing. Dropping it would still "work", which is exactly why it
    // is asserted rather than assumed.
    await reachCodeStep();

    expect(requestCode).toHaveBeenCalledWith("ada.okoro@example.com", TOKEN);
  });

  it("never offers the contact as an editable field", async () => {
    // D02 draws it editable. It cannot be, on this path: backend binds the code
    // to the contact the school entered. Shown, not offered.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);

    expect(screen.getByText("ada.okoro@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("offers email and never a phone, whatever the record says", async () => {
    /*
     * THE REVERSE OF WHAT THIS TEST USED TO PIN. It asserted that an
     * `sms` invitation produced "Check your phone", which was the deviation
     * SCRUM-162 withdrew: Nevo collects an email address and nothing else, so
     * no screen may offer a second channel.
     *
     * The contact here is deliberately a phone number - the legacy row the
     * old code branched on. The screen must still not invent an SMS route
     * out of it.
     */
    render(
      <ParentConsent
        token={TOKEN}
        invitation={inv({ parentContact: "+2348012345678" })}
      />,
    );
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);

    expect(screen.queryByText("Your phone number")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/ }));
    expect(await screen.findByText("Check your email.")).toBeInTheDocument();
    expect(screen.queryByText("Check your phone.")).not.toBeInTheDocument();
  });

  it("will not verify until all four digits are in", async () => {
    await reachCodeStep();
    typeCode("12");

    expect(screen.getByRole("button", { name: /Verify and sign in/i })).toBeDisabled();
    expect(verifyCode).not.toHaveBeenCalled();
  });

  it("exchanges the code for a session", async () => {
    verifyCode.mockResolvedValueOnce({
      accessToken: "parent-tok",
      tokenType: "bearer",
      expiresAt: "2026-12-01T00:00:00Z",
      userId: "p-1",
      role: "parent_guardian",
      replacedSession: false,
    });
    await reachCodeStep();
    typeCode("1234");
    fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));

    expect(verifyCode).toHaveBeenCalledWith("ada.okoro@example.com", "1234");
    await vi.waitFor(() =>
      expect(setSession).toHaveBeenCalledWith({
        token: "parent-tok",
        expiresAt: "2026-12-01T00:00:00Z",
        userId: "p-1",
        role: "parent_guardian",
      }),
    );
  });

  /*
   * A SCREEN THAT HAS GONE NEVER NAVIGATES (the hub, 8 Nov). The portal is a
   * hard navigation once the code is good; a parent who has left the page
   * while it was checked - Back, or the route unmounting it - is not taken
   * there anyway. (The code step has no "Maybe later", and the confirm
   * step's is disabled while busy.)
   */
  describe("the hard navigation to the portal", () => {
    const PARENT = {
      accessToken: "parent-tok",
      tokenType: "bearer",
      expiresAt: "2026-12-01T00:00:00Z",
      userId: "p-1",
      role: "parent_guardian",
      replacedSession: false,
    };
    let assign: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      assign = vi.fn();
      vi.stubGlobal("location", { ...window.location, assign });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("goes to the portal for a parent still on the screen", async () => {
      verifyCode.mockResolvedValueOnce(PARENT);
      await reachCodeStep();
      typeCode("1234");
      fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));

      await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/parent-portal"));
    });

    it("is not made for a parent who has left while the code was checked", async () => {
      let land: (s: typeof PARENT) => void = () => {};
      verifyCode.mockReturnValueOnce(
        new Promise((resolve) => {
          land = resolve;
        }),
      );
      await reachCodeStep();
      typeCode("1234");
      fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));

      cleanup(); // The parent leaves.
      await act(async () => land(PARENT));

      expect(assign).not.toHaveBeenCalled();
    });
  });

  it("gives one message for a wrong code and an expired one", async () => {
    // The contract has ONE failure code for both, deliberately: "expired"
    // confirms a code was issued, which confirms the address is known. The UI
    // must not reintroduce the distinction the API refused to make.
    verifyCode.mockRejectedValueOnce(
      new ApiError(401, "unauthorized", { detail: { code: "code_invalid" } }),
    );
    await reachCodeStep();
    typeCode("1234");
    fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));

    // The property is that ONE message covers BOTH cases - so it must name
    // both. A message saying only "wrong", or only "expired", would be the
    // distinction the contract deliberately refuses to draw.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/wrong/i);
    expect(alert).toHaveTextContent(/expired/i);
    expect(setSession).not.toHaveBeenCalled();
  });

  it("clears the boxes after a wrong code so the next try starts clean", async () => {
    verifyCode.mockRejectedValueOnce(
      new ApiError(401, "unauthorized", { detail: { code: "code_invalid" } }),
    );
    await reachCodeStep();
    typeCode("1234");
    fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));
    await screen.findByRole("alert");

    expect(screen.getByLabelText("Digit 1 of 4")).toHaveValue("");
  });

  it("says a resent code retires the one before it", async () => {
    // A parent looking at two messages has to know which one still works.
    await reachCodeStep();
    // Lydia, 19 Nov (L34): "Send it again", as on ParentSignIn.
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no longer works/i,
    );
    expect(requestCode).toHaveBeenCalledTimes(2);
  });

  it("never reports a failed send as an unknown contact", async () => {
    // `request-code` answers 202 whether or not it knows the address, so there
    // is no signal that could justify "we don't recognise that" - and inventing
    // one would leak exactly what the 202 exists to hide.
    requestCode.mockRejectedValueOnce(new ApiError(500, "boom", {}));
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/couldn’t send that code/i);
    expect(alert).not.toHaveTextContent(/recognis|not found|no account/i);
  });

  it("never stores a session when verification fails", async () => {
    verifyCode.mockRejectedValueOnce(new ApiError(500, "boom", {}));
    await reachCodeStep();
    typeCode("1234");
    fireEvent.click(screen.getByRole("button", { name: /Verify and sign in/i }));

    await screen.findByRole("alert");
    expect(setSession).not.toHaveBeenCalled();
  });

  it("lets a parent decline without losing the consent they just gave", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);

    fireEvent.click(screen.getByRole("button", { name: /Maybe later/i }));

    expect(screen.getByText(/All done/i)).toBeInTheDocument();
    // Re-opening the link offers no setup, so this was a dead-end promise.
    expect(screen.queryByText(/later from the same link/i)).toBeNull();
    expect(requestCode).not.toHaveBeenCalled();
  });
});

/**
 * Consent creates the parent account (9 Oct handoff, item 14), so the thank-you
 * says what D01b's "Consent given · account created" says - and finishing it
 * is what is left, not setting one up from nothing.
 */
describe("an account the consent created", () => {
  beforeEach(() => {
    completeConsent.mockResolvedValue({
      invitationId: "inv-1",
      parentLinkId: "pl-1",
      parentId: "p-1",
      studentId: "s-1",
      confirmedTypes: ["data_processing"],
      completedAt: "2026-09-08T10:00:00Z",
      receiptSentTo: null,
      parentAccountCreated: true,
      parentAccountReady: false,
    });
  });

  it("says one has been set up", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    expect(await screen.findByText(/We.ve set up a parent account so you can follow/)).toBeInTheDocument();
    expect(screen.queryByText(/Set up an account and you can follow/)).toBeNull();
  });

  it("promises no 'later from the same link' it can't keep (2 Nov audit)", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    fireEvent.click(screen.getByRole("button", { name: /Maybe later/i }));
    expect(screen.queryByText(/later from the same link/i)).toBeNull();
  });
});

/*
 * S36 (live 30 Nov): the completion now carries the real parentAccountReady.
 * A guardian whose account a sibling's consent already activated can sign in
 * today, so "set up" would be untrue: they go straight to sign-in.
 */
describe("an account that can already sign in", () => {
  beforeEach(() => {
    completeConsent.mockResolvedValue({
      invitationId: "inv-1",
      parentLinkId: "pl-1",
      parentId: "p-1",
      studentId: "s-1",
      confirmedTypes: ["data_processing"],
      completedAt: "2026-09-08T10:00:00Z",
      receiptSentTo: null,
      parentAccountCreated: true,
      parentAccountReady: true,
    });
  });

  it("offers Sign in, and no setup", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/parent-sign-in");
    expect(screen.queryByRole("button", { name: /^Continue$/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Maybe later/i })).toBeNull();
    expect(requestCode).not.toHaveBeenCalled();
  });

  it("not ready keeps the setup, as before", async () => {
    completeConsent.mockResolvedValueOnce({
      invitationId: "inv-1",
      parentLinkId: "pl-1",
      parentId: "p-1",
      studentId: "s-1",
      confirmedTypes: ["data_processing"],
      completedAt: "2026-09-08T10:00:00Z",
      receiptSentTo: null,
      parentAccountCreated: true,
      parentAccountReady: false,
    });
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    expect(screen.getByRole("button", { name: /^Continue$/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

/**
 * "{child} can start learning with their class" was said after every consent,
 * including when the server's date-of-birth check holds the child (Lydia,
 * 4 Nov: asserting an untrue state is worse than a missing feature).
 */
describe("whether the child can start", () => {
  const done = (ageCheck: string) =>
    completeConsent.mockResolvedValue({
      invitationId: "inv-1",
      parentLinkId: "pl-1",
      parentId: "p-1",
      studentId: "s-1",
      confirmedTypes: ["data_processing"],
      completedAt: "2026-09-08T10:00:00Z",
      receiptSentTo: null,
      ageCheck,
    });

  it("says so when the server says nothing holds them", async () => {
    done("matched");
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    expect(await screen.findByText(/Amara can start learning with their class/)).toBeInTheDocument();
  });

  it("doesn't say so when the date-of-birth check holds them", async () => {
    done("mismatch");
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/Amara can.t start just yet/);
    expect(screen.queryByText(/can start learning/)).toBeNull();
  });

  /*
   * D01e IN LYDIA'S WORDS (SCRUM-321, 7 Nov): no cause the server doesn't
   * have, not "nothing more you need to do" (a held check clears only once
   * the parent confirms again, signed in). And NO stated link lifetime: "30
   * days from the day it was sent" went untrue with S36 (3 Dec), and a dated
   * line waits on L139 (Lydia, 4 Nov: untrue is worse than missing).
   */
  it("says the child can't start yet and what's left, and states no link lifetime", async () => {
    done("mismatch");
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    // Lydia's thank-you for a held child (copy pass, 7 Nov).
    expect(
      await screen.findByRole("heading", {
        name: "Thank you. Amara can’t start just yet, and we’ll tell you as soon as that changes.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("You’ll need to confirm once more, signed in to your account.")).toBeInTheDocument();
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/30 days|link works for|from the day it was sent/i);
    expect(text).not.toMatch(/all we needed|getting (her|their|the) class ready|nothing more you need|stays active/i);
  });

  it("says it again after Maybe later, still with no link lifetime", async () => {
    done("mismatch");
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    fireEvent.click(await screen.findByRole("button", { name: "Maybe later" }));
    expect(await screen.findByText("Amara can’t start yet.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/30 days|link works for|from the day it was sent/i);
  });

  it("says none of it when nothing holds them", async () => {
    done("matched");
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/that[’']s all we needed/i);
    expect(container.textContent).not.toMatch(/can.t start yet|confirm once more|30 days/);
  });
});

describe("having a question first", () => {
  it("shows the school's own phone and email when it has them", () => {
    render(
      <ParentConsent
        token={TOKEN}
        invitation={inv({
          schoolPhone: "+234 1 271 0044",
          schoolEmail: "office@brightgate.edu.ng",
        })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));

    expect(screen.getByRole("link", { name: /\+234 1 271 0044/ })).toHaveAttribute(
      "href",
      "tel:+23412710044",
    );
    expect(
      screen.getByRole("link", { name: /office@brightgate\.edu\.ng/ }),
    ).toHaveAttribute("href", "mailto:office@brightgate.edu.ng");
  });

  // D01b's heading, word for word (30 Nov audit, parent-08).
  it("asks in D01b's words: any question is welcome – the school can help", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));
    expect(
      screen.getByRole("heading", { name: "Any question is welcome – Amara’s school can help." }),
    ).toBeInTheDocument();
  });

  it("degrades to prose when the school gave no contact details", () => {
    // Null for MOST schools today - they come from the billing contact. A
    // "reach the school directly:" heading with nothing under it is worse than
    // not offering the route.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));

    expect(screen.queryByRole("link", { name: /tel:/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Contact the school the way you normally would/i)).toBeInTheDocument();
    expect(screen.queryByText(/Reach the school directly/i)).not.toBeInTheDocument();
  });

  it("always offers Nevo's own support address as a second route", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));

    expect(
      screen.getByRole("link", { name: /support@nevolearning\.com/ }),
    ).toBeInTheDocument();
  });

  it("says plainly that nothing has happened yet", () => {
    // A parent reading the question screen must not fear they have already
    // consented by tapping through.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));

    expect(screen.getByText(/consent is never assumed/i)).toBeInTheDocument();
  });

  it("goes back to the request without having sent anything", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));
    fireEvent.click(screen.getByRole("button", { name: /Back to the request/ }));

    expect(completeConsent).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
  });

  it("offers two ways back, with distinct accessible names", () => {
    // Both the header arrow and the foot button return to the request. They
    // must not share a name: two controls called "Back to the request" are
    // ambiguous to anyone navigating by voice or a screen reader control list.
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /I have a question first/ }));

    const arrow = screen.getByRole("button", { name: "Back" });
    const foot = screen.getByRole("button", { name: "Back to the request" });
    expect(arrow).not.toBe(foot);

    fireEvent.click(arrow);
    expect(completeConsent).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeInTheDocument();
  });
});

/**
 * The guard design asked for on 24 Sep, and the reason it is a REFUSAL.
 *
 * *"A digital invitation carrying more than one consent type refuses to render
 * rather than granting something the button never named. That holds whatever
 * counsel says, because it never grants anything."*
 *
 * One button cannot honestly grant two things, and the second thing is likely
 * to be cross-border transfer of a Nigerian child's data. It should never fire
 * today — the invitation path requests `data_processing` alone — which is
 * exactly why it could be built calmly.
 */
describe("an invitation that asks for more than one thing", () => {
  const twoTypes = () =>
    inv({ consentTypes: ["data_processing", "cross_border_transfer"] });

  it("refuses to render the consent screen at all", async () => {
    const { container } = render(
      <ParentConsent token={TOKEN} invitation={twoTypes()} />,
    );

    expect(
      screen.queryByRole("button", { name: /Yes, I give my consent/ }),
    ).toBeNull();
    expect(visibleText(container)).toMatch(
      /needs to come from your school again/i,
    );
  });

  it("grants nothing, and says so", async () => {
    const { container } = render(
      <ParentConsent token={TOKEN} invitation={twoTypes()} />,
    );

    expect(completeConsent).not.toHaveBeenCalled();
    expect(visibleText(container)).toMatch(/Nothing has been recorded/i);
  });

  it("blames nobody and names the school to go to", async () => {
    // Addressed to the parent, not to us. No error tone, nothing implying they
    // did something wrong.
    const { container } = render(
      <ParentConsent token={TOKEN} invitation={twoTypes()} />,
    );

    expect(visibleText(container)).toMatch(/Brightgate Academy/);
    expect(visibleText(container)).not.toMatch(
      /error|invalid|unsupported|something went wrong/i,
    );
  });

  it("leaves the ordinary one-type invitation exactly as it was", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    // Its button waits only on the child's date of birth (D01b R1).
    const yes = screen.getByRole("button", { name: /Yes, I give my consent/ });
    expect(yes).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "12" } });
    expect(yes).toBeEnabled();
  });
});

/**
 * THE CHILD'S DATE OF BIRTH, before consent (D01b R1-R4, design 1397ec4;
 * Lydia 4 Nov). Sent as `childDateOfBirth`; the server checks it against the
 * school's record and says what it found in `ageCheck`. The page judges only
 * whether it is a real calendar date - never the child's age.
 */
describe("the child's date of birth", () => {
  const field = (label: "Day" | "Month" | "Year", value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const yes = () => screen.getByRole("button", { name: /Yes, I give my consent/ });

  // L80 (Lydia, 25 Nov): the main frames' longer line, not R1's short one.
  it("is asked before consent, in the main frames' words, with the child's name for 'her'", () => {
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    expect(visibleText(container)).toMatch(/Amara ?'s date of birth/);
    expect(visibleText(container)).toMatch(
      /Day, month and year\. We ask this so Nevo stays right for Amara's age, and we need it before you give consent\./,
    );
    expect(yes()).toBeDisabled();
  });

  it("is sent as an ISO date with the consent (R2)", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent("5", "9", "2013");
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, ["data_processing"], "2013-09-05", "Ngozi Okafor");
  });

  it("says a date that can't exist doesn't look right, and sends nothing (R3)", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent("31", "02", "2013");
    expect(
      screen.getByText("That date doesn’t look right. Please check the day and month."),
    ).toBeInTheDocument();
    expect(completeConsent).not.toHaveBeenCalled();
  });

  it("asks for the year when only the year is missing - answering in place, not greyed out (R4)", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    field("Day", "12");
    field("Month", "03");
    expect(yes()).toBeEnabled();
    fireEvent.click(yes());
    expect(
      screen.getByText("Add Amara’s year of birth, then you can give your consent."),
    ).toBeInTheDocument();
    expect(completeConsent).not.toHaveBeenCalled();
  });

  it("clears the line once the date is changed", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent("31", "02", "2013");
    field("Day", "28");
    expect(screen.queryByText(/doesn.t look right/)).toBeNull();
  });

  it("never says the child can start when the server's check holds them", async () => {
    completeConsent.mockResolvedValue({
      invitationId: "i",
      parentLinkId: "l",
      parentId: "p",
      studentId: "s",
      confirmedTypes: ["data_processing"],
      declinedTypes: [],
      ageCheck: "mismatch",
      completedAt: "2026-11-05T10:00:00Z",
      receiptSentTo: null,
      parentAccountCreated: false,
    });
    const { container } = render(<ParentConsent token={TOKEN} invitation={inv()} />);
    giveConsent();
    await screen.findByText(/Amara can.t start just yet/);
    expect(visibleText(container)).not.toMatch(/can start learning/);
  });
});

// Privacy & Terms' Entry 2, "from parent consent" (backlog 56).
describe("Privacy & Terms from the consent", () => {
  it("links to it, saying where it was opened from", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);

    const link = screen.getByRole("link", { name: "Privacy & Terms" });
    expect(link).toHaveAttribute("href", "/legal/privacy?from=consent");
    // The consent token stays in the consent's own address, never this one.
    expect(link.getAttribute("href")).not.toContain(TOKEN);
  });
});

/*
 * L115 (Lydia, 1 Dec): the parent gives their own name at consent - D02's two
 * fields, first name and surname, above the date of birth, joined into the one
 * name the server keeps. Optional. Filled in only where the school gave a
 * name: "Parent or guardian" is not a name to show back to a parent as theirs.
 */
describe("the parent's own name (L115)", () => {
  it("asks above the date of birth, filled in from the school's name", () => {
    render(<ParentConsent token={TOKEN} invitation={inv()} />);
    expect(screen.getByRole("group", { name: "About you, Amara’s parent or carer" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your first name")).toHaveValue("Ngozi");
    expect(screen.getByLabelText("Your surname")).toHaveValue("Okafor");
    const name = screen.getByLabelText("Your first name");
    const day = screen.getByLabelText("Day");
    expect(name.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is blank where the school gave no name - never 'Parent or guardian'", () => {
    render(<ParentConsent token={TOKEN} invitation={inv({ parentName: "Parent or guardian" })} />);
    expect(screen.getByLabelText("Your first name")).toHaveValue("");
    expect(screen.getByLabelText("Your surname")).toHaveValue("");
  });

  it("sends what the parent typed, joined into one name", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv({ parentName: "Parent or guardian" })} />);
    fireEvent.change(screen.getByLabelText("Your first name"), { target: { value: " Adaeze " } });
    fireEvent.change(screen.getByLabelText("Your surname"), { target: { value: "Nwosu" } });
    giveConsent();
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, ["data_processing"], "2013-03-12", "Adaeze Nwosu");
  });

  it("is optional: left blank, no name is sent and consent still goes", async () => {
    render(<ParentConsent token={TOKEN} invitation={inv({ parentName: "Parent or guardian" })} />);
    giveConsent();
    expect(completeConsent).toHaveBeenCalledWith(TOKEN, ["data_processing"], "2013-03-12", undefined);
    expect(await screen.findByText(/that[’']s all we needed/i)).toBeInTheDocument();
  });
});

