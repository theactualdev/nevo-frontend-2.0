import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import { chooseOption } from "@/test/nevoSelect";
import { NewInviteModal } from "./NewInviteModal";

/**
 * Inviting a teacher who already has an invitation waiting (409
 * `invitation_already_pending`, ed123cb) is not a fault, and trying again is
 * refused the same way. It used to say "Something went wrong. We're on it."
 * Lydia's words, 31 Oct (Q11b).
 */

const create = vi.fn();
const reissue = vi.fn();
vi.mock("@/lib/api/invites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/invites")>();
  return {
    ...actual,
    invitesApi: {
      ...actual.invitesApi,
      create: (d: unknown) => create(d),
      reissue: (id: string) => reissue(id),
    },
  };
});

// D19 (T15): a class with a subject ticked is part of a complete invite.
vi.mock("@/lib/api/subjects", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/subjects")>();
  return {
    ...actual,
    subjectsApi: {
      ...actual.subjectsApi,
      list: async () => [
        { id: "s-maths", name: "Mathematics", displayName: "Mathematics", origin: "canonical", reviewState: "approved" },
      ],
    },
  };
});
const CLASSES = [{ id: "c1", name: "JSS 2A", subjects: ["Mathematics"], archivedAt: null } as never];

const send = async () => {
  render(<NewInviteModal classes={CLASSES} onClose={vi.fn()} onSent={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Folake" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Adeyemi" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "f@school.edu.ng" } });
  await chooseOption(screen.getByLabelText("Class"), "JSS 2A");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Mathematics" }));
  fireEvent.click(screen.getByRole("button", { name: "Send invite" }));
};

describe("a teacher who already has an invitation waiting", () => {
  it("says so, and to resend it, rather than that it didn't go through", async () => {
    create.mockRejectedValueOnce(
      new ApiError(409, "conflict", {
        detail: { code: "invitation_already_pending", invitationId: "inv-1" },
      }),
    );
    await send();
    expect(await screen.findByText("This person already has an invitation waiting.")).toBeInTheDocument();
    expect(screen.getByText("Resend it instead.")).toBeInTheDocument();
    expect(screen.queryByText(/That didn.t go through\./)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("still says it didn't go through when it didn't", async () => {
    create.mockRejectedValueOnce(new ApiError(500, "down"));
    await send();
    expect(await screen.findByText(/That didn.t go through\./)).toBeInTheDocument();
  });
});

describe("a teacher whose invitation was revoked (Lydia, 2 Nov)", () => {
  const revoked = () =>
    new ApiError(409, "conflict", {
      detail: { code: "invitation_reissue_available", invitationId: "inv-old" },
    });

  it("says it was revoked, and reissues that invitation from here", async () => {
    create.mockRejectedValueOnce(revoked());
    reissue.mockResolvedValueOnce({
      id: "inv-old",
      token: "tok",
      role: "teacher",
      email: "folake@school.edu.ng",
      name: "Folake Adeyemi",
      status: "pending",
      expiresAt: "2099-01-01T00:00:00Z",
      deliveryStatus: "sent",
      consentStatus: null,
    });
    await send();
    expect(await screen.findByText("This teacher’s invitation was revoked.")).toBeInTheDocument();
    expect(screen.getByText("Reissue it instead.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reissue invitation" }));
    expect(await screen.findByText("Invitation reissued to folake@school.edu.ng")).toBeInTheDocument();
    expect(reissue).toHaveBeenCalledWith("inv-old");
  });

  it("says why when the reissue is refused, and stays on the form's answer", async () => {
    create.mockRejectedValueOnce(revoked());
    reissue.mockRejectedValueOnce(
      new ApiError(409, "conflict", { detail: { code: "teacher_email_in_use" } }),
    );
    await send();
    fireEvent.click(await screen.findByRole("button", { name: "Reissue invitation" }));
    expect(
      await screen.findByText(
        "This email address is now used by another account, so the invitation cannot be reissued.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("This teacher’s invitation was revoked.")).toBeInTheDocument();
  });

  it("falls back to the plain failure when the server names no invitation to reissue", async () => {
    create.mockRejectedValueOnce(
      new ApiError(409, "conflict", { detail: { code: "invitation_reissue_available" } }),
    );
    await send();
    expect(await screen.findByText(/That didn.t go through\./)).toBeInTheDocument();
  });

});
