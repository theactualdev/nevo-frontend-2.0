import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import { ApiError } from "@/lib/api/client";
import type { Pricing, PlanOption } from "@/lib/api/billing";
import type { OnboardingState } from "@/lib/api/onboarding";
import { ActivationView } from "./ActivationView";

/**
 * S9 (live at backend b9142de, 1 Dec; Lydia's L69 keeps the step): Confirm
 * raises nothing now. OB-03 offers the year or the term at the server's
 * rates, shows the school's cost on the one chosen, and "Pay by bank
 * transfer" raises the invoice at that plan - which moves the school to OB-04.
 * Nothing is charged, and no rate is written in the console.
 */

const get = vi.fn();
const pay = vi.fn();
const planOptions = vi.fn();

vi.mock("@/lib/api/onboarding", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/onboarding")>();
  return {
    ...actual,
    onboardingApi: { ...actual.onboardingApi, get: () => get(), pay: (p: unknown) => pay(p) },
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
      planOptions: () => planOptions(),
    },
  };
});
vi.mock("@/lib/api/school", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/school")>();
  return { ...actual, schoolApi: { ...actual.schoolApi, get: async () => ({ name: "Brightgate" }) } };
});

const state = (over: Partial<OnboardingState>): OnboardingState => ({
  stage: "confirmed",
  classes: [],
  teacherCount: 18,
  studentCount: 340,
  rejected: [],
  invoiceId: null,
  amountDue: null,
  currency: "NGN",
  periodLabel: null,
  canConfirm: false,
  canPay: false,
  canActivate: false,
  inOnboarding: true,
  canChoosePlan: true,
  plan: null,
  ...over,
});

const cost = (rate: string, total: string, plan: "annual" | "per_term"): Pricing =>
  ({
    pricingModel: "per_student",
    pricingPlan: plan,
    accessWindow: "school_session",
    studentCount: 340,
    perStudentRate: rate,
    rateType: "standard",
    rateLockedUntil: null,
    totalBeforeVat: total,
    vatRate: "7.50",
    vatAmount: "0.00",
    totalWithVat: total,
    currency: "NGN",
  }) as unknown as Pricing;

const OPTIONS: PlanOption[] = [
  {
    plan: "annual",
    name: "Annual",
    perStudentRate: "150000.00",
    billingPeriod: "year",
    accessWindow: "school_session",
    currency: "NGN",
    switchMethod: "relationship_manager",
    current: true,
    schoolCost: cost("150000.00", "51000000.00", "annual"),
  },
  {
    plan: "per_term",
    name: "Per term",
    perStudentRate: "55000.00",
    billingPeriod: "term",
    accessWindow: "school_session",
    currency: "NGN",
    switchMethod: "relationship_manager",
    current: false,
    schoolCost: cost("55000.00", "18700000.00", "per_term"),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  planOptions.mockResolvedValue(OPTIONS);
});

describe("OB-03's term-or-annual choice and the pay step (S9)", () => {
  it("offers the year and the term at the server's rates, in OB-03's words, starting on the current plan", async () => {
    get.mockResolvedValue(state({}));
    const { container } = render(<ActivationView />);
    const year = await screen.findByRole("radio", { name: /For the year/ });
    const term = screen.getByRole("radio", { name: /By term/ });
    expect(year).toHaveAttribute("aria-checked", "true");
    expect(term).toHaveAttribute("aria-checked", "false");
    const text = visibleText(container);
    expect(text).toMatch(/₦150,000 per student, one invoice/);
    expect(text).toMatch(/₦55,000 per student, each term/);
    expect(pay).not.toHaveBeenCalled();
  });

  it("Pay by bank transfer raises the invoice at the chosen plan and moves on to OB-04", async () => {
    get.mockResolvedValue(state({}));
    pay.mockResolvedValue(state({ stage: "awaiting_payment", canChoosePlan: false, plan: "per_term" }));
    render(<ActivationView />);
    fireEvent.click(await screen.findByRole("radio", { name: /By term/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pay by bank transfer" }));
    await waitFor(() => expect(pay).toHaveBeenCalledWith("per_term"));
    await waitFor(() => expect(screen.queryByRole("radio", { name: /By term/ })).toBeNull());
  });

  it("says a failed raise changed nothing and charged nothing", async () => {
    get.mockResolvedValue(state({}));
    pay.mockRejectedValue(new ApiError(503, "Unavailable"));
    render(<ActivationView />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay by bank transfer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /We couldn.t raise your invoice just now\. Nothing has changed and nothing has been charged/,
    );
  });

  it("a 409 plan_already_chosen reads where the school is instead of failing", async () => {
    get.mockResolvedValueOnce(state({}));
    get.mockResolvedValue(state({ stage: "awaiting_payment", canChoosePlan: false, plan: "annual" }));
    pay.mockRejectedValue(
      new ApiError(409, "Conflict", { detail: { code: "plan_already_chosen", message: "x", plan: "annual" } }),
    );
    render(<ActivationView />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay by bank transfer" }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers no choice when the server says no plan can be chosen, or the plans didn't load", async () => {
    get.mockResolvedValue(state({ canChoosePlan: false }));
    const first = render(<ActivationView />);
    await screen.findByText("Your headcount and cost");
    expect(screen.queryByRole("radio")).toBeNull();
    first.unmount();

    planOptions.mockRejectedValue(new Error("down"));
    get.mockResolvedValue(state({}));
    render(<ActivationView />);
    await screen.findByText("Your headcount and cost");
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
