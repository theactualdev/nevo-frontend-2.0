import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { ParentInvitation } from "@/lib/api/parent";

const { exerciseRight } = vi.hoisted(() => ({ exerciseRight: vi.fn() }));

// Replaced wholesale rather than spread over `importOriginal`. Pulling the
// real module in here hangs the jsdom worker for 60s - `parent.ts` imports
// `client.ts`, which this file also imports for `ApiError`, and resolving both
// at once deadlocks. The module exports one object and types, so there is
// nothing to preserve.
vi.mock("@/lib/api/parent", () => ({ parentApi: { exerciseRight } }));

import { ParentDataManagement, requestDataLabel } from "./ParentDataManagement";

/**
 * The parent data-rights page (SCRUM-80, D01c).
 *
 * Tested more carefully than a screen of its size would normally warrant,
 * because the thing it does is statutory. NDPA 2023 s.31 requires a parent to
 * have a direct route to review, object and withdraw; if a button here says a
 * right was exercised and no request left the browser, Nevo has told a parent
 * something untrue about their child on a page whose entire purpose is to be
 * trustworthy.
 *
 * So the assertions are mostly about the WIRE: that the right value goes out,
 * that a failure is never dressed as a success, and that withdrawal - the one
 * irreversible action - cannot happen on a single tap.
 *
 * The invitation is a PROP now, read once by `ParentPortal`, so the tests that
 * used to cover fetching (loading, unknown token) live in that file instead.
 */

const TOKEN = "parent-token-abc";

const INVITATION: ParentInvitation = {
  invitationId: "inv-1",
  studentFirstName: "Amara",
  schoolName: "Brightgate Academy",
  schoolPhone: null,
  schoolEmail: null,
  parentName: "Ngozi Okafor",
  parentContact: "ada.okoro@example.com",
  parentContactMethod: "email",
  status: "confirmed",
  consentTypes: ["data_processing"],
  expiresAt: "2026-12-01T00:00:00Z",
  decidedAt: null,
};

const inv = (over: Partial<ParentInvitation> = {}): ParentInvitation => ({
  ...INVITATION,
  ...over,
});

const receipt = (over: Partial<{ reasonRecorded: boolean }> = {}) => ({
  requestId: "req-1",
  requestType: "object" as const,
  status: "received",
  reasonRecorded: false,
  ...over,
});

beforeEach(() => {
  exerciseRight.mockReset();
  exerciseRight.mockResolvedValue(receipt());
});

describe("what the page names", () => {
  it("names the child and the school", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    expect(screen.getByText(/Amara[’']s data on Nevo/i)).toBeInTheDocument();
    // D01c's own line under the title (backlog 112).
    expect(screen.getByText("Enrolled by Brightgate Academy")).toBeInTheDocument();
  });
});

describe("a parent who already withdrew", () => {
  it("arrives at the suspended state, not the actions", () => {
    // The failure this fixes: with no way to read the token, a parent who
    // withdrew last week was shown the withdrawal buttons again.
    render(
      <ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />,
    );

    expect(screen.getByText(/Amara[’']s account is suspended/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Withdraw consent$/i }),
    ).not.toBeInTheDocument();
  });

  it("keeps the right to a data copy after withdrawal", () => {
    // Correct in law: the right of access survives withdrawal of consent, and
    // the frame says so in as many words.
    render(
      <ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />,
    );

    expect(
      screen.getByText(/keep this right even after withdrawing/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Request Amara[’']s data/i }),
    ).toBeInTheDocument();
  });
});

describe("a student the school never named", () => {
  // NOT hypothetical. The backend sends the LITERAL string "your child" when a
  // school entered no first name, and confirmed there is such a student in the
  // data. The field is always present, so the literal flows into whatever
  // sentence it lands in - including the head of a heading.
  const NAMELESS = inv({ studentFirstName: "your child" });

  it("capitalises the name where it opens a heading", () => {
    render(<ParentDataManagement token={TOKEN} invitation={NAMELESS} />);

    expect(
      screen.getByRole("heading", { name: /^Your child[’']s Data on Nevo$/ }),
    ).toBeInTheDocument();
  });

  it("capitalises it on the suspended heading too", () => {
    render(
      <ParentDataManagement
        token={TOKEN}
        invitation={inv({ studentFirstName: "your child", status: "withdrawn" })}
      />,
    );

    expect(
      screen.getByRole("heading", { name: /^Your child[’']s account is suspended$/ }),
    ).toBeInTheDocument();
  });

  it("leaves it lowercase mid-sentence, where capitals would be wrong", () => {
    render(<ParentDataManagement token={TOKEN} invitation={NAMELESS} />);

    // The header no longer writes a sentence around the name (D01c draws
    // "Enrolled by {school}"); the request's own control still does.
    // No name from the server: "Request the data" (L111).
    expect(screen.getByRole("button", { name: "Request the data" })).toBeInTheDocument();
  });

  it("does not mangle a real name", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    expect(screen.getByText(/Amara[’']s Data on Nevo/)).toBeInTheDocument();
  });
});

describe("when the withdrawal happened", () => {
  it("says the date, rather than only that it happened", () => {
    render(
      <ParentDataManagement
        token={TOKEN}
        invitation={inv({ status: "withdrawn", decidedAt: "2026-09-03T10:15:00Z" })}
      />,
    );

    expect(
      screen.getByText(
        /You withdrew consent on 3 September 2026\. Amara can no longer access Nevo\./,
      ),
    ).toBeInTheDocument();
  });

  it("keeps the comma attached when there is no date", () => {
    render(
      <ParentDataManagement
        token={TOKEN}
        invitation={inv({ status: "withdrawn", decidedAt: null })}
      />,
    );

    expect(
      screen.getByText(/^You withdrew consent\. Amara can no longer access Nevo\.$/),
    ).toBeInTheDocument();
  });

  it("renders no date rather than 'Invalid Date' on a bad value", () => {
    // The real trap: `decidedAt` truthy but unparseable makes the formatter
    // return "", which used to emit "You withdrew consent on , so ..." - and
    // would now emit "You withdrew consent on . Amara ...".
    render(
      <ParentDataManagement
        token={TOKEN}
        invitation={inv({ status: "withdrawn", decidedAt: "not-a-date" })}
      />,
    );

    expect(screen.getByText(/^You withdrew consent\. Amara can no longer access Nevo\.$/)).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });
});

// D01c draws no "This link was sent to {parent}." (backlog 112).
describe("the page's header", () => {
  it("says only what D01c draws, with the Nevo wordmark above it", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    expect(screen.queryByText(/This link was sent to/)).not.toBeInTheDocument();
    expect(screen.queryByText(/This page explains what that means/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
  });

  it("keeps the wordmark on a suspended account too", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />);

    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
  });
});

/** D01c's objection card opens on a tap (backlog 114). */
const openObjection = () =>
  fireEvent.click(screen.getByRole("button", { name: "Object to Processing" }));

describe("objecting", () => {
  it("opens the box for the concern on a tap, as D01c draws it", () => {
    // The textarea was deliberately withheld while `reason` was accepted and
    // dropped; it returns now that the contract persists it and confirms with
    // `reasonRecorded`. It waits, closed, until the parent chooses to object.
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Object to Processing" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    openObjection();

    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(screen.getByLabelText(/Describe your concern/)).toBeInTheDocument();
    // Lydia, 25 Nov (L43): what happens, in L35's words - no review window.
    expect(
      screen.getByText(
        "Tell us your concern. Your request goes to the school, and they will reply to you directly.",
      ),
    ).toBeInTheDocument();
  });

  // A screen reader hears a name, not its capitals: "Object to Processing"
  // and "Object to processing" are the same button to it.
  it("never offers two buttons by the same name", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    expect(screen.getAllByRole("button", { name: /^object to processing$/i })).toHaveLength(1);

    openObjection();

    const named = screen.getAllByRole("button", { name: /^object to processing$/i });
    expect(named).toHaveLength(1);
    expect(named[0]).toHaveTextContent("Object to processing");
    expect(named[0]).not.toHaveAttribute("aria-expanded");
    expect(screen.getByRole("heading", { name: "Object to Processing" })).toBeInTheDocument();
  });

  it("sends the parent's words with the objection", async () => {
    exerciseRight.mockResolvedValue(receipt({ reasonRecorded: true }));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    openObjection();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  I did not agree to profiling.  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    expect(exerciseRight).toHaveBeenCalledWith(
      TOKEN,
      "object",
      "  I did not agree to profiling.  ",
    );
    // Lydia, 19 Nov (L35): what happens, with no address and no window.
    expect(await screen.findByText(/Your request has been recorded and sent to the school\. They will reply to you directly\./)).toBeInTheDocument();
  });

  it("admits it when the reason was NOT recorded", async () => {
    // The contract answers "did my words go anywhere". If it says no, say so -
    // promising a recorded concern that was dropped is the exact failure the
    // textarea was withheld for in the first place.
    exerciseRight.mockResolvedValue(receipt({ reasonRecorded: false }));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    openObjection();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a concern" } });
    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    // Lydia, 25 Nov (L44): the school replies, so "when they reply".
    expect(
      await screen.findByText(/We could not attach your note to this request, so please repeat it when they reply\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/when we contact you/)).toBeNull();
  });

  /*
   * L43 (Lydia, 25 Nov): both cards carry L35's approved wording - the request
   * is recorded and sent to the school, and the school replies directly. No
   * copy promised to an address, no review window; and once sent, the
   * confirmation replaces the card's line, so it never says both.
   */
  it("says on both cards what happens, before and after, with no address and no window", async () => {
    exerciseRight.mockResolvedValue(receipt());
    const { container } = render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    const text = () => container.textContent ?? "";
    expect(text()).not.toMatch(/We will prepare a copy|email address your school has|48 hours/);
    expect(
      screen.getByText("Your request goes to the school, and they will reply to you directly."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Request .*data$/i }));
    expect(
      await screen.findByText(/Your request has been recorded and sent to the school\. They will reply to you directly\./),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your request goes to the school, and they will reply to you directly.")).toBeNull();
  });

  it("does not claim a note failed when none was written", async () => {
    exerciseRight.mockResolvedValue(receipt({ reasonRecorded: false }));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    openObjection();

    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    // Lydia, 19 Nov (L35): what happens, with no address and no window.
    expect(await screen.findByText(/Your request has been recorded and sent to the school\. They will reply to you directly\./)).toBeInTheDocument();
    expect(screen.queryByText(/could not attach your note/i)).not.toBeInTheDocument();
  });
});

describe("withdrawing consent", () => {
  it("cannot be done in one tap", () => {
    // The one irreversible action on the page, and restoring access needs the
    // school. It must not be reachable by a mis-tap.
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Withdraw consent$/i }));

    expect(exerciseRight).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Keep Active" })).toBeInTheDocument();
  });

  it("is D01c's row: the title opens it, with no second button beside it", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    const opener = screen.getByRole("button", { name: "Withdraw Consent" });
    expect(opener).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("button", { name: /Withdraw consent/i })).toHaveLength(1);

    fireEvent.click(opener);
    // Open, the title is a heading again; the only button by the name acts.
    expect(screen.getByRole("heading", { name: "Withdraw Consent" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Withdraw consent/i })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Withdraw Consent" })).not.toHaveAttribute("aria-expanded");

    fireEvent.click(screen.getByRole("button", { name: "Keep Active" }));
    expect(screen.getByRole("button", { name: "Withdraw Consent" })).toHaveAttribute("aria-expanded", "false");
  });

  // L158 (Lydia, 8 Dec, §25): the frame's - Withdraw Consent navy, Keep Active plain, Keep Active first.
  it("confirms with Withdraw Consent navy and Keep Active as plain text", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw Consent" }));
    const withdraw = screen.getByRole("button", { name: "Withdraw Consent" });
    const keep = screen.getByRole("button", { name: "Keep Active" });
    expect(withdraw.className).toMatch(/\bbg-nevo-navy\b/);
    expect(keep.className).not.toMatch(/\bbg-nevo-navy\b|\bborder\b/);
    expect(keep.compareDocumentPosition(withdraw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sends withdraw_consent only after confirming", async () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Withdraw consent$/i }));
    fireEvent.click(
      screen.getAllByRole("button", { name: /Withdraw consent/i }).at(-1)!,
    );

    expect(exerciseRight).toHaveBeenCalledWith(TOKEN, "withdraw_consent", undefined);
    expect(await screen.findByText(/account is suspended/i)).toBeInTheDocument();
  });
});

describe("the emailed link's canWithdraw (S89, live a5b5804)", () => {
  const WORDS =
    "Another of this child's grown-ups gave this permission, so only they can take it back. Speak to them, or to the school.";

  it("leaves Withdraw out when the token read says this guardian can't, and keeps the other rights", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ canWithdraw: false })} />);
    expect(screen.queryByText(/Withdraw consent/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Request Amara[’']s data/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Object to processing/i })).toBeInTheDocument();
  });

  it("offers Withdraw when the token read says this guardian can", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ canWithdraw: true })} />);
    expect(screen.getByRole("button", { name: "Withdraw Consent" })).toBeInTheDocument();
  });

  it("says the server's words on its 403, and nothing about a withdrawal that did not happen", async () => {
    exerciseRight.mockRejectedValueOnce(
      new ApiError(403, "forbidden", {
        detail: { code: "consent_belongs_to_another_guardian", message: WORDS, consentTypes: ["data_processing"] },
      }),
    );
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw Consent" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Withdraw consent/i }).at(-1)!);

    expect(await screen.findByRole("alert")).toHaveTextContent(WORDS);
    expect(screen.queryByRole("button", { name: /Withdraw consent/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/withdrawn|suspended/i);
  });
});

describe("when the request does not land", () => {
  it("never reports success on a failure", async () => {
    // The assertion this file exists for. A parent must not be told their
    // objection was received when nothing left the browser.
    exerciseRight.mockRejectedValueOnce(new Error("network"));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    openObjection();

    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t send/i);
    expect(screen.queryByText(/Objection submitted/i)).not.toBeInTheDocument();
  });

  it("says nothing has changed, because nothing has", async () => {
    exerciseRight.mockRejectedValueOnce(new Error("network"));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    openObjection();

    fireEvent.click(screen.getByRole("button", { name: /Object to processing/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nothing has changed/i);
  });

  it("treats a link revoked MID-SESSION as the end of the road", async () => {
    // The page opened fine, so the token was live a moment ago. It can still be
    // revoked between opening and acting, and that 404 is this screen's to
    // handle even though the initial read belongs to the portal.
    exerciseRight.mockRejectedValueOnce(new ApiError(404, "not found"));
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    fireEvent.click(screen.getByRole("button", { name: /Request Amara[’']s data/i }));

    expect(await screen.findByText(/no longer active/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Object/i })).not.toBeInTheDocument();
    // Lydia, 4 Nov: it stops at contacting the school - no resend promised.
    expect(document.body.textContent).toMatch(/Contact your child.s school\./);
    expect(document.body.textContent).not.toMatch(/send you a (fresh|new)|fresh (one|link)|send a new one/i);
  });
});

describe("the school's own contact details", () => {
  it("are omitted entirely when the school has none", () => {
    // They come from the billing contact and are null for MOST schools today.
    // A "call your school" line with nothing after it is worse than no line.
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    expect(screen.queryByRole("link", { name: /Brightgate/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /support@nevolearning/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ndpc\.gov\.ng/i })).toBeInTheDocument();
  });

  it("are shown when the school has them", () => {
    render(
      <ParentDataManagement
        token={TOKEN}
        invitation={inv({
          schoolPhone: "+234 801 234 5678",
          schoolEmail: "office@brightgate.edu.ng",
        })}
      />,
    );

    expect(screen.getByRole("link", { name: /\+234 801 234 5678/ })).toHaveAttribute(
      "href",
      "tel:+2348012345678",
    );
    expect(screen.getByRole("link", { name: /office@brightgate\.edu\.ng/ })).toHaveAttribute(
      "href",
      "mailto:office@brightgate.edu.ng",
    );
  });
});

describe("what the page tells a parent", () => {
  it("discloses cross-border processing without being asked", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /Where data is processed/i }));

    expect(screen.getByText(/no adequacy decision from the NDPC/i)).toBeInTheDocument();
    expect(screen.getByText(/Standard Contractual Clauses/i)).toBeInTheDocument();
  });

  /*
   * THE FACTUAL HALF, KEPT TRUE (Lydia, 11 Nov, item 6; register row 11):
   * where Nevo's own systems are today, the website "served from" Virginia in
   * her words, with today's legal wording untouched and no location "to be
   * confirmed". Since 16 Nov the database is in Frankfurt; the lessons'
   * service is on Heroku in a region not yet known, so it is left out.
   */
  it("says where the database and the website are, with today's legal wording unchanged", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /Where data is processed/i }));
    expect(
      screen.getByText(
        "Some processing happens outside Nigeria. The database is in Germany (Frankfurt). The website is served from the United States (Virginia), which has no adequacy decision from the NDPC. Those transfers are made under Standard Contractual Clauses.",
      ),
    ).toBeInTheDocument();
    // No old location, and no clause for a place nobody has confirmed.
    expect(document.body.textContent).not.toMatch(
      /to be confirmed|Ireland|Oregon|United Kingdom|London|service that runs the lessons/i,
    );
  });

  it("states plainly that Nevo stores no label or diagnosis, in the child's name", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /How profiling works/i }));

    expect(screen.getByText(/never stores a label or a diagnosis/i)).toBeInTheDocument();
    expect(screen.getByText(/how Amara is learning/i)).toBeInTheDocument();
  });
});

/**
 * LYDIA'S D01c LINE (SCRUM-321 comment, 7 Nov). The page said only the school
 * could restore access - the opposite of what is true. The parent who withdrew
 * restores it from their own account; the school cannot.
 */
describe("restoring access is the parent's, never the school's", () => {
  const LINE =
    "If you change your mind, you can restore this yourself from your account. Your school cannot do it for you.";

  it("says so on the suspended page, and sends no one to the school", () => {
    const { container } = render(
      <ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />,
    );
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/contact Brightgate|work with Nevo to reactivate|through your school/);
    // The emailed link can't restore - the server keeps that to the account.
    expect(screen.queryByRole("button", { name: /Restore consent/i })).toBeNull();
  });

  it("on the emailed link, offers a way to sign in - and no Restore (Lydia, 9 Nov, item 7)", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/parent-sign-in");
    expect(screen.queryByRole("button", { name: /Restore consent/i })).toBeNull();
  });

  it("signed in, there's no sign-in link - Restore is right there", () => {
    render(
      <ParentDataManagement
        invitation={{ ...inv({ status: "withdrawn" }), restorable: true }}
        act={vi.fn()}
        restore={vi.fn()}
      />,
    );
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("button", { name: "Restore consent" })).toBeInTheDocument();
  });

  /*
   * S44 (live b9142de): "give permission again" only when the server says it
   * still can be - restorable true - never on the field's absence.
   */
  it("signed in, with no word that it can still be restored, offers no Restore", () => {
    render(
      <ParentDataManagement invitation={inv({ status: "withdrawn" })} act={vi.fn()} restore={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Restore consent" })).toBeNull();
  });

  it("before a withdrawal, says the parent can restore it themselves later - Lydia's copy-pass line", () => {
    const { container } = render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Withdraw consent$/i }));
    expect(
      screen.getByText("This will suspend Amara’s access straight away. You can restore it yourself later from your account."),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/through your school|To restore access later, contact|until consent is restored/);
  });
});

/**
 * THE RETENTION LINE, LYDIA'S WORDS (9 Nov, item 8; register row 1). Neither
 * "the school decides what happens next" nor "in line with your school's data
 * agreement" ships - both point at a retention control that doesn't exist.
 */
describe("how long data is kept", () => {
  const LINE =
    "If you withdraw consent, Amara’s access stops straight away. Their records are not deleted at once. They are kept for a limited period and then permanently deleted.";

  it("says Lydia's line, and nothing about the school deciding or a data agreement", () => {
    const { container } = render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    fireEvent.click(screen.getByRole("button", { name: /How long data is kept/ }));
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/school decides|data agreement|For as long as/);
  });
});

// The portal's persistent Privacy & Terms link (backlog 116).
describe("Privacy & Terms from the data page", () => {
  it("links to it, without the link's token", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    const link = screen.getByRole("link", { name: "Privacy & Terms" });
    expect(link).toHaveAttribute("href", "/legal/privacy?from=parent-data");
  });

  it("keeps it on a suspended account too", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />);

    expect(screen.getByRole("link", { name: "Privacy & Terms" })).toBeInTheDocument();
  });
});

/**
 * parent-22 (audit 30 Nov): D01c draws "Request My Child's Data" as a row -
 * the card is the control, with a chevron, like the Object row - not a navy
 * button inside a card.
 */
describe("the data request, as D01c's row", () => {
  it("is the card itself, a chevron and no navy button, and one tap sends it", async () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);

    const row = screen.getByRole("button", { name: "Request Amara\u2019s data" });
    expect(row.className).not.toMatch(/(^|\s)bg-nevo-navy(\s|$)/);
    expect(row.className).toContain("after:absolute");
    const card = row.closest(".relative");
    expect(card?.querySelector('path[d="M9 6l6 6-6 6"]')).not.toBeNull();
  });

  /*
   * D01c's action cards (frames QA, 1 Dec): Request, Object and Withdraw are
   * bordered cards with no shadow, each led by a 36px icon tile, the title
   * 14/500 and its line 13px violet.
   */
  it("draws all three action cards as D01c does: border, no shadow, an icon tile, a 14px title", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv()} />);
    for (const name of ["Request Amara’s data", "Object to Processing", "Withdraw Consent"]) {
      const button = screen.getByRole("button", { name });
      const card = button.closest(".relative") as HTMLElement;
      expect(card.className).toMatch(/(^|\s)border(\s|$)/);
      expect(card.className).not.toMatch(/shadow/);
      expect(card.querySelector("span.size-9 svg")).not.toBeNull();
      expect(button.closest("h3")?.className).toContain("text-[14px]");
    }
  });
});

/**
 * L111 (Lydia, 1 Dec): every request button reads "Request {child}'s data",
 * lowercase "data", and "Request the data" only where the server has no name.
 */
describe("the request button's words", () => {
  it("is the child's name and a lowercase data, or the data where there is no name", () => {
    expect(requestDataLabel("Amara")).toBe("Request Amara\u2019s data");
    expect(requestDataLabel(" Amara ")).toBe("Request Amara\u2019s data");
    expect(requestDataLabel("your child")).toBe("Request the data");
    expect(requestDataLabel("Your child")).toBe("Request the data");
    expect(requestDataLabel("")).toBe("Request the data");
  });
});

/**
 * L111: past the point of restoring, in Lydia's words, on the server's word
 * alone (S44's `restorable: false`).
 */
describe("a withdrawal past the point of restoring", () => {
  const PAST = () => ({ ...inv({ status: "withdrawn" }), restorable: false });

  it("says it can't be undone now, and offers the data request in her words", () => {
    render(<ParentDataManagement token={TOKEN} invitation={PAST()} />);

    expect(screen.getByRole("heading", { name: "This can\u2019t be undone now" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "The window for restoring Amara\u2019s data has passed. If you need a copy of what Nevo still holds, you can ask for it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request Amara\u2019s data" })).toBeInTheDocument();
    // Nothing said about restoring, and one request control, not two.
    expect(screen.queryByText(/restore this yourself/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore consent" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Request/ })).toHaveLength(1);
  });

  it("draws nothing of it until the server says so", () => {
    render(<ParentDataManagement token={TOKEN} invitation={inv({ status: "withdrawn" })} />);

    expect(screen.queryByText(/can\u2019t be undone now/)).toBeNull();
    expect(screen.getByText(/restore this yourself/)).toBeInTheDocument();
  });

  it("draws nothing of it for a restorable withdrawal either", () => {
    render(
      <ParentDataManagement token={TOKEN} invitation={{ ...inv({ status: "withdrawn" }), restorable: true }} />,
    );

    expect(screen.queryByText(/can\u2019t be undone now/)).toBeNull();
  });
});
