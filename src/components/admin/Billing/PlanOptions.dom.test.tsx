import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { PlanOption } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import { PlanOptions } from "./PlanOptions";

/**
 * D11d's plan choice, ruled by Lydia on 7 Oct ("D11d wins. The plan choice
 * exists.") and served by backend on 8 Oct at published rates, with switching
 * "confirmed through the relationship manager" - no self-service route. So the
 * plans show what the server sends, the current one is marked, and the other
 * offers a request rather than a switch.
 */

const planOptions = vi.fn();
const submit = vi.fn();

vi.mock("@/lib/api/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/billing")>();
  return { ...actual, billingApi: { ...actual.billingApi, planOptions: () => planOptions() } };
});
vi.mock("@/lib/api/feedback", () => ({ feedbackApi: { submit: (p: unknown) => submit(p) } }));

const PLANS: PlanOption[] = [
  {
    plan: "annual",
    name: "Annual",
    perStudentRate: "150000.00",
    billingPeriod: "year",
    accessWindow: "year_round",
    currency: "NGN",
    switchMethod: "relationship_manager",
  },
  {
    plan: "per_term",
    name: "Per term",
    perStudentRate: "55000.00",
    billingPeriod: "term",
    accessWindow: "school_session",
    currency: "NGN",
    switchMethod: "relationship_manager",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  planOptions.mockResolvedValue(PLANS);
  submit.mockResolvedValue({});
});

/*
 * S33 (backend b9142de): D11d's tags, its takes-effect line and the school's
 * own cost on its plan, as the server sends them - every figure its own.
 */
describe("the plans, with what the server now sends (S33)", () => {
  const sent: PlanOption[] = [
    {
      ...PLANS[0],
      label: "Recommended",
      current: true,
      takesEffect: "Takes effect at the start of your next billing cycle.",
      schoolCost: {
        pricingModel: "per_student",
        pricingPlan: "annual",
        accessWindow: "year_round",
        studentCount: 340,
        perStudentRate: "150000.00",
        rateType: "standard",
        rateLockedUntil: null,
        totalBeforeVat: "51000000.00",
        vatRate: "7.50",
        vatAmount: "3825000.00",
        totalWithVat: "54825000.00",
        currency: "NGN",
      },
    },
    { ...PLANS[1], label: "Flexible", takesEffect: "Takes effect at the start of your next billing cycle." },
  ];

  it("tag each plan, say when a change applies, and say the school's cost on its plan", async () => {
    planOptions.mockResolvedValue(sent);
    const { container } = render(<PlanOptions current="annual" vatRate="7.50" />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Recommended/));
    const text = visibleText(container);
    expect(text).toMatch(/Flexible/);
    expect(text).toMatch(/Takes effect at the start of your next billing cycle\./);
    expect(text).toMatch(/Your cost on this plan · Annual/i);
    expect(text).toMatch(/340 students × ₦150,000(\.00)? = ₦51,000,000(\.00)? \+ VAT \(₦3,825,000(\.00)?\) = ₦54,825,000(\.00)? \/ year/);
    // The frame's saving is still our subtraction, and stays out.
    expect(text).not.toMatch(/Saves/);
  });
});

describe("the plans", () => {
  it("show each plan as the server sends it, with the school's VAT rate", async () => {
    const { container } = render(<PlanOptions current="annual" vatRate="7.50" />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Per term/));
    const text = visibleText(container);
    expect(text).toMatch(/₦150,000/);
    expect(text).toMatch(/per student \/ year · plus VAT at 7\.5%/);
    expect(text).toMatch(/₦55,000/);
    expect(text).toMatch(/per student \/ term/);
    expect(text).toMatch(/not the breaks between terms/);
    expect(text).toMatch(/published rates/i);
  });

  it("mark the school's current plan, and draw no saving or badge nothing sends", async () => {
    const { container } = render(<PlanOptions current="per_term" vatRate="7.50" />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Your current plan/));
    const text = visibleText(container);
    expect(text).not.toMatch(/Saves|Recommended|Flexible|next billing cycle/i);
    expect(screen.getByRole("button", { name: "Ask to switch to Annual" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Per term/ })).toBeNull();
  });

  it("asks rather than switching anything, in Lydia's L146 words - no billing team", async () => {
    render(<PlanOptions current="annual" vatRate="7.50" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ask to switch to Per term" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Asked. We have your request.",
      ),
    );
    expect(document.body.textContent).not.toMatch(/billing team/i);
    expect(submit).toHaveBeenCalledWith({
      type: "plan_change",
      note: "Requesting a switch to the Per term plan.",
      context: "/admin/billing",
    });
  });

  it("says plainly when the request did not send", async () => {
    submit.mockRejectedValue(new Error("500"));
    const { container } = render(<PlanOptions current="annual" vatRate="7.50" />);
    fireEvent.click(await screen.findByRole("button", { name: "Ask to switch to Per term" }));
    await waitFor(() => expect(visibleText(container)).toMatch(/didn.t send\. Nothing has changed/));
  });

  /*
   * THIS TEST ASSERTED THE DEFECT until backlog 107: it pinned an empty
   * section over a failed read, so a school could not tell "no plans" from
   * "couldn't ask". It costs only itself still - and says so, with Try again.
   */
  it("says when the plans cannot be read, and reads them again on Try again", async () => {
    planOptions.mockRejectedValueOnce(new Error("500"));
    const { container } = render(<PlanOptions current="annual" vatRate="7.50" />);

    expect(await screen.findByRole("heading", { name: "Your plan" })).toBeInTheDocument();
    expect(visibleText(container)).toMatch(
      /We couldn't read Nevo's plans just now, so there's nothing to show here yet/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(planOptions).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Your current plan")).toBeInTheDocument();
  });

  it("stays absent when the server has no plans, or refuses this admin", async () => {
    planOptions.mockResolvedValue([]);
    const first = render(<PlanOptions current="annual" vatRate="7.50" />);
    await waitFor(() => expect(planOptions).toHaveBeenCalled());
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();

    planOptions.mockRejectedValue(new ApiError(403, "no", {}));
    const second = render(<PlanOptions current="annual" vatRate="7.50" />);
    await waitFor(() => expect(planOptions).toHaveBeenCalledTimes(2));
    expect(second.container).toBeEmptyDOMElement();
  });
});
