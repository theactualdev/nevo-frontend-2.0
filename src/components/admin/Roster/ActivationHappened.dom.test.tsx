import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { DerivedClass, OnboardingState } from "@/lib/api/onboarding";
import { ActivationView } from "./ActivationView";

/**
 * OB-05's "What just happened" was not rendered at all. It says what the
 * activate call that just returned established - accounts created, counted by
 * that response - and nothing the contract does not: no invitations "sent",
 * no consent requests. The sign-in details row is back since
 * `GET /students/sign-in-details` landed (9 Oct), with its download. On a
 * later visit nothing just happened, so there is no list.
 */

const get = vi.fn();
const activate = vi.fn();

vi.mock("@/lib/api/onboarding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/onboarding")>();
  return {
    ...actual,
    onboardingApi: { ...actual.onboardingApi, get: () => get(), activate: () => activate() },
  };
});
vi.mock("@/lib/api/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/billing")>();
  return {
    ...actual,
    billingApi: {
      ...actual.billingApi,
      subscription: () => Promise.reject(new Error("not needed")),
      receivingAccount: () => Promise.reject(new Error("not needed")),
      invoices: async () => [],
    },
  };
});
vi.mock("@/lib/api/school", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/school")>();
  return { ...actual, schoolApi: { ...actual.schoolApi, get: async () => ({ name: "Brightgate" }) } };
});

const klass = (name: string): DerivedClass => ({
  name,
  normalisedName: name.toLowerCase(),
  yearGroup: null,
  section: null,
  studentCount: 20,
  teacherCount: 1,
});

const state = (over: Partial<OnboardingState>): OnboardingState => ({
  stage: "awaiting_payment",
  classes: [klass("JSS 1A"), klass("JSS 1B"), klass("JSS 2A")],
  teacherCount: 18,
  studentCount: 340,
  rejected: [],
  invoiceId: null,
  amountDue: null,
  currency: "NGN",
  periodLabel: null,
  canConfirm: false,
  canPay: false,
  canActivate: true,
  inOnboarding: true,
  ...over,
});

async function switchOn(activated: OnboardingState) {
  get.mockResolvedValue(state({}));
  activate.mockResolvedValue(activated);
  const r = render(<ActivationView />);
  fireEvent.click(await screen.findByRole("button", { name: "Switch your school on" }));
  await waitFor(() => expect(visibleText(r.container)).toMatch(/Brightgate is active/));
  return r;
}

beforeEach(() => vi.clearAllMocks());

describe("OB-05's What just happened", () => {
  it("lists the accounts the activate call created, with its own counts", async () => {
    const { container } = await switchOn(state({ stage: "activated", canActivate: false }));
    const text = visibleText(container);
    expect(text).toMatch(/Here.s what just happened/);
    expect(text).toMatch(/What just happened/);
    expect(text).toMatch(/340 student accounts created/);
    expect(text).toMatch(/Across your 3 classes/);
    expect(text).toMatch(/18 teacher accounts created/);
  });

  /*
   * S53 (live b9142de): the frame's two send rows, from the server's stored
   * counts, and L114's names for what didn't go.
   */
  it("says invitations and consent requests were sent when the server counts them, in OB-05's words", async () => {
    const { container } = await switchOn(
      state({ stage: "activated", canActivate: false, teacherInvitationsSent: 18, parentRequestsSent: 340 }),
    );
    const text = visibleText(container);
    expect(text).toMatch(/18 teacher invitations sent/);
    expect(text).toMatch(/Each teacher gets a link to set their password/);
    expect(text).toMatch(/Parent consent requests sent/);
    expect(text).toMatch(/To the parent email on each student row/);
    expect(text).not.toMatch(/teacher accounts created/);
  });

  it("names who didn't get theirs, under the list", async () => {
    const { container } = await switchOn(
      state({
        stage: "activated",
        canActivate: false,
        teacherInvitationsSent: 16,
        parentRequestsSent: 338,
        deliveryFailures: [
          { kind: "teacher_invitation", userId: "t1", name: "Ada Obi" },
          { kind: "teacher_invitation", userId: "t2", name: "Tunde Bello" },
          { kind: "parent_request", userId: "s-7", name: "Amara Okafor" },
        ],
      }),
    );
    const text = visibleText(container);
    expect(text).toMatch(/16 teacher invitations sent/);
    expect(text).toMatch(/Some invitations didn.t send: Ada Obi and Tunde Bello\. You can send them again from Invitations/);
    expect(text).toMatch(/Some consent requests didn.t send:\s*Amara Okafor\s*\./);
    expect(screen.getByRole("link", { name: "Amara Okafor" })).toHaveAttribute("href", "/admin/students/s-7");
    expect(screen.getByRole("link", { name: "Invitations" })).toHaveAttribute("href", "/admin/invitations");
  });

  it("draws no send row for a count of none, and no warnings when nothing failed", async () => {
    const { container } = await switchOn(
      state({ stage: "activated", canActivate: false, teacherInvitationsSent: 0, parentRequestsSent: 0, deliveryFailures: [] }),
    );
    const text = visibleText(container);
    expect(text).not.toMatch(/invitations? sent|consent requests sent|didn.t send/i);
  });

  it("claims nothing the contract does not establish", async () => {
    const { container } = await switchOn(state({ stage: "activated", canActivate: false }));
    const text = visibleText(container);
    expect(text).not.toMatch(/invitations? sent/i);
    // No consent requests claimed in the list. (OB-05's paper-form line sits
    // below it, which is why this reads the list rather than the page.)
    const list = screen.getByText(/What just happened/).nextElementSibling as HTMLElement;
    expect(visibleText(list)).not.toMatch(/consent/i);
  });

  it("offers the paper consent form, in OB-05's words", async () => {
    const { container } = await switchOn(state({ stage: "activated", canActivate: false }));
    expect(visibleText(container)).toMatch(
      /Some parents won.t reply to the emailed request\. You can download the paper consent form and collect it in person/,
    );
    expect(screen.getByRole("button", { name: "Download the paper consent form" })).toBeInTheDocument();
  });

  it("offers the sign-in details for the children it just created", async () => {
    const { container } = await switchOn(state({ stage: "activated", canActivate: false }));
    const text = visibleText(container);
    expect(text).toMatch(/Student sign-in details ready/);
    expect(text).toMatch(/Download or print them to hand out/);
    expect(screen.getByRole("button", { name: "Download sign-in details" })).toBeInTheDocument();
  });

  it("has no sign-in row when no student accounts were created", async () => {
    const { container } = await switchOn(
      state({ stage: "activated", canActivate: false, studentCount: 0, classes: [] }),
    );
    expect(visibleText(container)).not.toMatch(/sign-in details/i);
  });

  it("leaves out a row with nothing in it, and says one in the singular", async () => {
    const { container } = await switchOn(
      state({ stage: "activated", canActivate: false, teacherCount: 0, studentCount: 1, classes: [klass("JSS 1A")] }),
    );
    const text = visibleText(container);
    expect(text).toMatch(/1 student account created/);
    expect(text).toMatch(/Across your 1 class\b/);
    expect(text).not.toMatch(/teacher account/);
  });

  /*
   * S53 (7dc7964, live 3 Dec): a Resend that sends clears its entry on the
   * server, so the stored list is true on any visit - and gone once cleared.
   */
  it("names who didn't get theirs on a later visit too, from the stored list", async () => {
    get.mockResolvedValue(
      state({
        stage: "activated",
        canActivate: false,
        deliveryFailures: [
          { kind: "teacher_invitation", userId: "t1", name: "Ada Obi" },
          { kind: "parent_request", userId: "s-7", name: "Amara Okafor" },
        ],
      }),
    );
    const { container } = render(<ActivationView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Brightgate is active/));
    expect(visibleText(container)).toMatch(/Some invitations didn.t send: Ada Obi\./);
    expect(visibleText(container)).toMatch(/Some consent requests didn.t send:\s*Amara Okafor/);
  });

  it("drops a name once a Resend has cleared it, read again when the page comes back", async () => {
    get.mockResolvedValueOnce(
      state({
        stage: "activated",
        canActivate: false,
        deliveryFailures: [{ kind: "teacher_invitation", userId: "t1", name: "Ada Obi" }],
      }),
    );
    get.mockResolvedValue(state({ stage: "activated", canActivate: false, deliveryFailures: [] }));
    const { container } = render(<ActivationView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Ada Obi/));
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(visibleText(container)).not.toMatch(/Ada Obi|didn.t send/));
  });

  it("shows no list on a later visit, when nothing just happened", async () => {
    get.mockResolvedValue(state({ stage: "activated", canActivate: false }));
    const { container } = render(<ActivationView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Brightgate is active/));
    expect(visibleText(container)).not.toMatch(/just happened/);
    expect(visibleText(container)).not.toMatch(/accounts created/);
  });
});

describe("a refusal on the activation screen", () => {
  it("says it is about access, with no retry", async () => {
    get.mockRejectedValue(new ApiError(403, "forbidden"));
    const { container } = render(<ActivationView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/don't have access to your school's activation/),
    );
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });
});
