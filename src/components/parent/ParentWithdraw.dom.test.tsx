import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { WithdrawLink } from "@/lib/api/withdrawLinks";

const api = vi.hoisted(() => ({ read: vi.fn(), withdraw: vi.fn() }));
vi.mock("@/lib/api/withdrawLinks", () => ({ withdrawLinksApi: api }));

import { ParentWithdraw } from "./ParentWithdraw";

/**
 * L40 / T20, the withdraw link's page (backend e074d67, live 3 Dec): GET and
 * POST /consents/withdraw-links/{token} only - never the consent link's rights
 * route, which withdraws with no check on who gave the consent (S89). Every
 * word is one D01c already says.
 */

const TOKEN = "wl-token";

const link = (over: Partial<WithdrawLink> = {}): WithdrawLink => ({
  consentType: "data_processing",
  studentId: "s-1",
  studentFirstName: "Amara",
  stopsAccess: true,
  state: "usable",
  expiresAt: "2026-12-10T10:00:00Z",
  usedAt: null,
  requestId: null,
  ...over,
});

beforeEach(() => {
  api.read.mockReset();
  api.withdraw.mockReset();
});

describe("a usable withdraw link", () => {
  it("is D01c's Withdraw card, in Lydia's words, and asks before it acts", async () => {
    api.read.mockResolvedValue(link());
    render(<ParentWithdraw token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "Withdraw Consent" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "This will suspend Amara’s access straight away. You can restore it yourself later from your account.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Keep Active" })).toHaveAttribute("href", "/parent-portal");
    expect(api.read).toHaveBeenCalledWith(TOKEN);
    expect(api.withdraw).not.toHaveBeenCalled();
  });

  it("withdraws on the press, through the withdraw-link route alone, then shows the suspended card", async () => {
    api.read.mockResolvedValue(link());
    api.withdraw.mockResolvedValue(link({ state: "used", usedAt: "2026-12-03T21:30:00Z", requestId: "r-1" }));
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByRole("heading", { name: "Amara’s account is suspended" })).toBeInTheDocument();
    expect(api.withdraw).toHaveBeenCalledWith(TOKEN);
    expect(document.body.textContent).toMatch(/You withdrew consent on 3 December 2026\. Amara can no longer access Nevo\./);
    expect(document.body.textContent).toMatch(/you can restore this yourself from your account/);
    // Restore stays signed-in only (Lydia, 9 Nov): a route to sign in, no Restore.
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/parent-sign-in");
    expect(screen.queryByRole("button", { name: /restore/i })).toBeNull();
  });

  it("a failed send changes nothing and keeps the button", async () => {
    api.read.mockResolvedValue(link());
    api.withdraw.mockRejectedValue(new ApiError(503, "down"));
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Nothing has changed/);
    expect(screen.getByRole("button", { name: "Withdraw Consent" })).toBeInTheDocument();
  });

  it("used or withdrawn meanwhile: reads the link again and says what is true", async () => {
    api.read.mockResolvedValueOnce(link());
    api.read.mockResolvedValue(link({ state: "already_withdrawn" }));
    api.withdraw.mockRejectedValue(new ApiError(409, "Conflict", { detail: { code: "consent_already_withdrawn" } }));
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
    expect(api.read).toHaveBeenCalledTimes(2);
  });
});

describe("a link that can't be used", () => {
  for (const state of ["used", "expired", "already_withdrawn"] as const) {
    it(`${state}: says the link is no longer active, and offers nothing to press`, async () => {
      api.read.mockResolvedValue(link({ state }));
      render(<ParentWithdraw token={TOKEN} />);
      expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
      expect(screen.getByText("Contact your child’s school.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Withdraw Consent" })).toBeNull();
      // No promise the school can't keep (Lydia, 4 Nov).
      expect(document.body.textContent).not.toMatch(/fresh|send you a new/i);
    });
  }

  it("an unknown token (404) says the same", async () => {
    api.read.mockRejectedValue(new ApiError(404, "Not found"));
    render(<ParentWithdraw token={TOKEN} />);
    expect(await screen.findByRole("heading", { name: "This link is no longer active" })).toBeInTheDocument();
  });

  it("a read that fails offers Try again, and reads again", async () => {
    api.read.mockRejectedValueOnce(new ApiError(503, "down"));
    api.read.mockResolvedValue(link());
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Withdraw Consent" })).toBeInTheDocument());
  });
});

describe("a consent that doesn't stop access", () => {
  it("never says the child's access is suspended", async () => {
    api.read.mockResolvedValue(link({ consentType: "cross_border_transfer", stopsAccess: false }));
    render(<ParentWithdraw token={TOKEN} />);
    await screen.findByRole("heading", { name: "Withdraw Consent" });
    expect(document.body.textContent).not.toMatch(/suspend/i);
  });

  // L156 (Lydia, 8 Dec, §25): cross-border gets one line before and one after.
  it("cross-border says what it covers, and that withdrawing doesn't stop the child", async () => {
    api.read.mockResolvedValue(link({ consentType: "cross_border_transfer", stopsAccess: false }));
    render(<ParentWithdraw token={TOKEN} />);
    expect(
      await screen.findByText(
        "This covers lesson material being processed outside Nigeria. Withdrawing it does not stop Amara using Nevo.",
      ),
    ).toBeInTheDocument();
  });

  it("cross-border, once withdrawn, says the child can carry on", async () => {
    api.read.mockResolvedValue(link({ consentType: "cross_border_transfer", stopsAccess: false }));
    api.withdraw.mockResolvedValue(
      link({ consentType: "cross_border_transfer", stopsAccess: false, state: "used", usedAt: "2026-12-03T21:30:00Z" }),
    );
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByText("Withdrawn. Amara can carry on using Nevo.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/restore|suspend/i);
  });

  it("cross-border with no name reads 'your child' mid-sentence and 'Your child' to start one", async () => {
    const xb = { consentType: "cross_border_transfer" as const, stopsAccess: false, studentFirstName: null };
    api.read.mockResolvedValue(link(xb));
    api.withdraw.mockResolvedValue(link({ ...xb, state: "used", usedAt: "2026-12-03T21:30:00Z" }));
    render(<ParentWithdraw token={TOKEN} />);
    expect(await screen.findByText(/does not stop your child using Nevo\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByText("Withdrawn. Your child can carry on using Nevo.")).toBeInTheDocument();
  });

  it("camera and offline storage get neither cross-border line", async () => {
    api.read.mockResolvedValue(link({ consentType: "camera", stopsAccess: false }));
    render(<ParentWithdraw token={TOKEN} />);
    await screen.findByRole("heading", { name: "Withdraw Consent" });
    expect(document.body.textContent).not.toMatch(/outside Nigeria|carry on using/);
  });

  /*
   * Lydia, 4 Nov: untrue is worse than missing. The account offers no Restore
   * for a consent that doesn't stop access (D01c draws it only for a suspended
   * child), so once withdrawn the page promises no restoring and no route to it.
   */
  it("once withdrawn, promises no restoring and offers no route to it", async () => {
    api.read.mockResolvedValue(link({ consentType: "camera", stopsAccess: false }));
    api.withdraw.mockResolvedValue(
      link({ consentType: "camera", stopsAccess: false, state: "used", usedAt: "2026-12-03T21:30:00Z" }),
    );
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    await waitFor(() => expect(api.withdraw).toHaveBeenCalledWith(TOKEN));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Withdraw Consent" })).toBeNull());
    expect(document.body.textContent).not.toMatch(/restore|suspend/i);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

/*
 * D01c's casing: the name as sent mid-sentence, a sentence's first letter
 * lifted - so a child with no first name is "your child" mid-sentence and
 * "Your child" only where a sentence starts.
 */
describe("a child the server sends no name for", () => {
  it("reads 'your child' mid-sentence, never 'Your child'", async () => {
    api.read.mockResolvedValue(link({ studentFirstName: null }));
    render(<ParentWithdraw token={TOKEN} />);
    expect(
      await screen.findByText(
        "This will suspend your child’s access straight away. You can restore it yourself later from your account.",
      ),
    ).toBeInTheDocument();
  });

  it("starts the suspended card's sentences with 'Your child'", async () => {
    api.read.mockResolvedValue(link({ studentFirstName: null }));
    api.withdraw.mockResolvedValue(link({ studentFirstName: null, state: "used", usedAt: "2026-12-03T21:30:00Z" }));
    render(<ParentWithdraw token={TOKEN} />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw Consent" }));
    expect(await screen.findByRole("heading", { name: "Your child’s account is suspended" })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/You withdrew consent on 3 December 2026\. Your child can no longer access Nevo\./);
  });
});

/*
 * L158 (Lydia, 8 Dec, §25): the frame's buttons. "Withdraw Consent" is the
 * navy one and "Keep Active" plain text, Keep Active first in the row.
 */
describe("the confirmation's buttons (L158)", () => {
  it("Withdraw Consent is navy, Keep Active is plain text and comes first", async () => {
    api.read.mockResolvedValue(link());
    render(<ParentWithdraw token={TOKEN} />);
    const withdraw = await screen.findByRole("button", { name: "Withdraw Consent" });
    const keep = screen.getByRole("link", { name: "Keep Active" });
    expect(withdraw.className).toMatch(/\bbg-nevo-navy\b/);
    expect(keep.className).not.toMatch(/\bbg-nevo-navy\b|\bborder\b/);
    expect(keep.compareDocumentPosition(withdraw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
