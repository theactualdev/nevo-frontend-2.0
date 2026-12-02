import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { Pricing } from "@/lib/api/billing";
import { CostSheet } from "./CostSheet";

/**
 * D11 Frame 2, "roster loaded, awaiting first payment" (audit
 * admin-insight-082). Before a school's first payment its students are on
 * the roster, not active - they activate once it is confirmed - so the card
 * says so, and calls nobody active.
 */

const pricing = (over: Partial<Pricing> = {}): Pricing => ({
  pricingModel: "per_student",
  pricingPlan: "annual",
  accessWindow: "year_round",
  studentCount: 340,
  perStudentRate: "150000.00",
  rateType: "founding_partner",
  rateLockedUntil: null,
  totalBeforeVat: "51000000.00",
  vatRate: "7.5",
  vatAmount: "3825000.00",
  totalWithVat: "54825000.00",
  currency: "NGN",
  ...over,
});

describe("a school awaiting its first payment", () => {
  it("says its students are on the roster, awaiting first payment, as D11 Frame 2 does", () => {
    const t = visibleText(render(<CostSheet pricing={pricing()} awaitingFirstPayment />).container);

    expect(t).toMatch(/Founding Partner 340 students on your roster · awaiting first payment/);
    expect(t).not.toMatch(/active student/);
    expect(t).toMatch(/340 students × ₦150,000(\.00)? per student/);
  });

  it("says it beside a total it could not read, too", () => {
    const t = visibleText(
      render(<CostSheet pricing={pricing({ totalWithVat: null as never })} awaitingFirstPayment />).container,
    );

    expect(t).toMatch(/340 students on your roster · awaiting first payment/);
    expect(t).not.toMatch(/active student/);
  });

  it("is not said once the school is paying", () => {
    const t = visibleText(render(<CostSheet pricing={pricing()} />).container);

    expect(t).toMatch(/340 active students ×/);
    expect(t).not.toMatch(/awaiting first payment|on your roster/);
  });

  it("gives way to Active when the upcoming invoice is paid", () => {
    const t = visibleText(render(<CostSheet pricing={pricing()} payStatus="active" awaitingFirstPayment />).container);

    expect(t).toMatch(/Active/);
    expect(t).not.toMatch(/awaiting first payment/);
  });
});
