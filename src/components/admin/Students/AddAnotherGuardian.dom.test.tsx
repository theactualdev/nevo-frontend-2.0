import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import { StudentDetailView } from "./StudentDetailView";

/**
 * D07d, Add a guardian (T18, backend b29c070), from D07b's "Add another
 * guardian": a further adult on a child who already has one gets their own
 * parent account, and nobody is asked to consent. D07d's note with the child
 * and the guardian named where it says "her" and "his" (Lydia, 14 Oct).
 */

vi.mock("@/context/PermissionContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/context/PermissionContext")>();
  const { createContext } = await import("react");
  return {
    ...actual,
    PermissionContext: createContext({
      scopes: ["roster"],
      resolved: true,
      status: "ready",
      refresh: () => {},
    } as never),
  };
});

const h = vi.hoisted(() => ({
  links: [] as unknown[],
  parentLinks: vi.fn(),
  linkGuardian: vi.fn(),
}));

const NGOZI = {
  id: "pl1",
  schoolId: "sch1",
  studentId: "s1",
  parentId: "p1",
  parentName: "Ngozi Okafor",
  parentContact: "ngozi.okafor@gmail.com",
  contactMethod: "email" as const,
  accountCreated: true,
};

vi.mock("@/lib/api/students", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/students")>();
  return {
    ...actual,
    studentsApi: {
      ...actual.studentsApi,
      get: async () => ({
        id: "s1",
        firstName: "Amara",
        lastName: "Okafor",
        loginIdentifier: "amara.okafor",
        email: null,
        status: "active",
        ageBand: "11-14",
        classIds: [],
        firstUse: false,
        consent: {
          status: "confirmed",
          actorId: null,
          actorName: "Ngozi Okafor",
          timestamp: "2026-07-03T09:00:00Z",
          channel: "email",
        },
      }),
      parentLinks: () => h.parentLinks(),
      linkGuardian: (id: string, body: unknown) => h.linkGuardian(id, body),
    },
  };
});
vi.mock("@/lib/api/classes", () => ({
  classesApi: { list: async () => [], classStudents: async () => [] },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const NOTE =
  "This gives Ada a parent account linked to Amara. It doesn’t ask anyone to consent again, and Ada can’t withdraw Amara - only the consenting parent can.";

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  h.parentLinks.mockResolvedValue([NGOZI]);
  h.linkGuardian.mockResolvedValue({ ...NGOZI, id: "pl2", parentName: "Ada Okoro" });
});

describe("adding another guardian (D07d)", () => {
  it("gives them their own account in D07d's words, naming the child and the guardian, and reads the guardians again", async () => {
    render(<StudentDetailView studentId="s1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Add another guardian" }));
    expect(screen.getByRole("heading", { name: "Add a guardian for Amara" })).toBeInTheDocument();
    fill("First name", "Ada");
    fill("Last name", "Okoro");
    fill("Email", "ada.okoro@gmail.com");

    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByText(/\b(her|his|him|she|he)\b/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add guardian" }));
    await waitFor(() =>
      expect(h.linkGuardian).toHaveBeenCalledWith("s1", {
        firstName: "Ada",
        lastName: "Okoro",
        email: "ada.okoro@gmail.com",
      }),
    );
    await waitFor(() => expect(h.parentLinks).toHaveBeenCalledTimes(2));
  });

  it("says the server's sentence when that email is already a guardian", async () => {
    h.linkGuardian.mockRejectedValue(
      new ApiError(409, "linked", {
        detail: {
          code: "guardian_already_linked",
          message: "That email already belongs to one of this learner's guardians.",
        },
      }),
    );
    render(<StudentDetailView studentId="s1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Add another guardian" }));
    fill("First name", "Ngozi");
    fill("Last name", "Okafor");
    fill("Email", "ngozi.okafor@gmail.com");
    fireEvent.click(screen.getByRole("button", { name: "Add guardian" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email already belongs to one of this learner's guardians.",
    );
  });

  it("is not offered for a child with nobody on record - their first guardian is asked for consent", async () => {
    h.parentLinks.mockResolvedValue([]);
    render(<StudentDetailView studentId="s1" />);

    expect(await screen.findByText("No guardian on the record")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add another guardian" })).toBeNull();
  });
});
