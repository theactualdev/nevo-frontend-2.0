import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { BillingContact } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";

const { contacts, removeContact } = vi.hoisted(() => ({
  contacts: vi.fn(),
  removeContact: vi.fn(),
}));

vi.mock("@/lib/api/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/billing")>();
  return { ...actual, billingApi: { ...actual.billingApi, contacts, removeContact } };
});

// The sheet saves at once here: what's under test is what the list says after.
vi.mock("./BillingContactSheet", () => ({
  BillingContactSheet: ({ onSaved }: { onSaved: (c: BillingContact) => void }) => (
    <button
      type="button"
      onClick={() =>
        onSaved({
          id: "bc-3",
          email: "accounts@brightgate.edu.ng",
          phone: null,
          addressLine1: "12 School Road",
          addressLine2: null,
          city: "Lagos",
          region: null,
          postalCode: null,
          country: "Nigeria",
        })
      }
    >
      Save contact
    </button>
  ),
}));

import { BillingContacts } from "./BillingContacts";

/** L119: Remove asks first, inline; this presses the row's Remove, then the line's. */
async function removeAndConfirm(email: string, index = 0) {
  fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[index]);
  const line = await screen.findByText(`Remove ${email} as a billing contact?`);
  fireEvent.click(within(line.parentElement as HTMLElement).getByRole("button", { name: "Remove" }));
}

/**
 * D11b "Who gets the invoices" (several contacts; Lydia, 4 Nov: yes), built to
 * what the server does: every contact is emailed each invoice and reminder
 * (Teslim e8b70bd), the primary is the subscription's contact, and Add,
 * Edit and Remove are the routes. Left out: names and roles (none stored),
 * a per-contact "receives" choice (there isn't one), and the founding-admin
 * fallback lines (admins get an in-app notice; with no contacts nothing is
 * emailed).
 */

const c = (id: string, email: string): BillingContact => ({
  id,
  email,
  phone: null,
  addressLine1: "12 School Road",
  addressLine2: null,
  city: "Lagos",
  region: null,
  postalCode: null,
  country: "Nigeria",
});

beforeEach(() => {
  vi.clearAllMocks();
  contacts.mockResolvedValue([c("bc-1", "bursar@brightgate.edu.ng"), c("bc-2", "proprietor@brightgate.edu.ng")]);
  removeContact.mockResolvedValue(undefined);
});

describe("who gets the invoices", () => {
  it("lists every contact, the primary marked as the server holds it", async () => {
    const { container } = render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    expect(await screen.findByText("proprietor@brightgate.edu.ng")).toBeInTheDocument();
    const text = visibleText(container);
    expect(text).toMatch(/Who gets the invoices/i);
    expect(text).toMatch(/bursar@brightgate\.edu\.ng\s*Primary/);
    expect(screen.getAllByText("Primary")).toHaveLength(1);
    expect(text).toMatch(/Someone needs to receive your invoices\./);
    expect(screen.getByRole("button", { name: "Add a contact" })).toBeInTheDocument();
  });

  it("claims nothing the server doesn't do - no names, roles, receive choices or founding-admin fallback", async () => {
    const { container } = render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByText("proprietor@brightgate.edu.ng");
    expect(visibleText(container)).not.toMatch(/founding admin|Every invoice|needs attention|Bursar|Proprietor\b/);
  });

  it("removes a contact, then reads the list and the primary again", async () => {
    const onChanged = vi.fn();
    render(<BillingContacts primaryId="bc-1" onChanged={onChanged} />);
    await screen.findByText("proprietor@brightgate.edu.ng");
    contacts.mockResolvedValue([c("bc-2", "proprietor@brightgate.edu.ng")]);
    await removeAndConfirm("bursar@brightgate.edu.ng");
    await waitFor(() => expect(removeContact).toHaveBeenCalledWith("bc-1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("bursar@brightgate.edu.ng")).toBeNull());
  });

  it("says a failed removal failed, and keeps the contact", async () => {
    removeContact.mockRejectedValue(new Error("500"));
    render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByText("proprietor@brightgate.edu.ng");
    await removeAndConfirm("bursar@brightgate.edu.ng");
    expect(await screen.findByText(/didn.t remove them, and nothing has changed/)).toBeInTheDocument();
    expect(screen.getByText("bursar@brightgate.edu.ng")).toBeInTheDocument();
  });

  /*
   * L119 (Lydia, 1 Dec): Remove asks first - one line on the row, no modal -
   * "Remove {name} as a billing contact?" with Remove and Keep. A contact
   * stores no name, so {name} is its email, as the row shows it.
   */
  it("asks inline before removing, and Keep removes nothing", async () => {
    render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByText("proprietor@brightgate.edu.ng");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    expect(
      await screen.findByText("Remove bursar@brightgate.edu.ng as a billing contact?"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(removeContact).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.queryByText(/as a billing contact\?/)).toBeNull();
    expect(removeContact).not.toHaveBeenCalled();
    expect(screen.getByText("bursar@brightgate.edu.ng")).toBeInTheDocument();
  });

  it("says who is now a billing contact once a new one saves (L119)", async () => {
    render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByText("proprietor@brightgate.edu.ng");
    fireEvent.click(screen.getByRole("button", { name: "Add a contact" }));
    fireEvent.click(screen.getByRole("button", { name: "Save contact" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "accounts@brightgate.edu.ng is now a billing contact.",
    );
  });

  it("with nobody on file, says invoices appear here only, in Lydia's words (SCRUM-321)", async () => {
    contacts.mockResolvedValue([]);
    const { container } = render(<BillingContacts primaryId={null} onChanged={vi.fn()} />);
    expect(
      await screen.findByText(
        /No one is set to receive your invoices\. Add a billing contact and we.ll send them there\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Until then, your invoices appear here only.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a billing contact" })).toBeInTheDocument();
    // The listed-contacts footer isn't repeated under it.
    expect(screen.queryByRole("button", { name: "Add a contact" })).toBeNull();
    expect(visibleText(container)).not.toMatch(/No billing contact on file|founding admin/);
  });

  it("says a failed read failed, not that the list is empty", async () => {
    contacts.mockRejectedValueOnce(new Error("500"));
    const { container } = render(<BillingContacts primaryId={null} onChanged={vi.fn()} />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/couldn't read who gets your invoices just now/),
    );
    expect(visibleText(container)).not.toMatch(/No one is set to receive your invoices/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("bursar@brightgate.edu.ng")).toBeInTheDocument();
  });
});

/**
 * SCRUM-311 (Teslim 236f99b, live 10 Nov): the school's LAST billing contact
 * can't be removed. The server refuses with 409 `last_billing_contact` and says
 * why; the row shows the server's words, never "try again", which couldn't
 * work.
 */
describe("removing the last billing contact", () => {
  const REFUSAL =
    "This is the school's only billing contact. Add another one before removing this one, or the school cannot be invoiced.";

  it("shows the server's reason, not a retry, and keeps the contact", async () => {
    contacts.mockResolvedValue([c("bc-1", "bursar@brightgate.edu.ng")]);
    removeContact.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "last_billing_contact", message: REFUSAL } }),
    );
    const { container } = render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByRole("button", { name: "Remove" });
    await removeAndConfirm("bursar@brightgate.edu.ng");
    expect(await screen.findByRole("alert")).toHaveTextContent(REFUSAL);
    expect(visibleText(container)).not.toMatch(/Try again|didn.t remove/);
    expect(visibleText(container)).toMatch(/bursar@brightgate\.edu\.ng/);
  });

  it("still words a lost request as one - that can be tried again", async () => {
    contacts.mockResolvedValue([c("bc-1", "bursar@brightgate.edu.ng")]);
    removeContact.mockRejectedValue(new ApiError(500, "Server error", { detail: "boom" }));
    const { container } = render(<BillingContacts primaryId="bc-1" onChanged={vi.fn()} />);
    await screen.findByRole("button", { name: "Remove" });
    await removeAndConfirm("bursar@brightgate.edu.ng");
    await waitFor(() => expect(visibleText(container)).toMatch(/didn.t remove them/));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
