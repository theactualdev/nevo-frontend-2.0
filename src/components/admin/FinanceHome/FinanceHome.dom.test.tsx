import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { visibleText } from "@/test/visibleText";
import type { Invoice, Pricing } from "@/lib/api/billing";
import { FinanceHomeView } from "./FinanceHomeView";

/**
 * Finance home led with `totalWithVat` and said nothing about VAT, beside
 * "Billed on 340 students at ₦150,000 each" - a sum that does not come out,
 * because the per-student rate is before VAT. The figure now says it includes
 * VAT, at the server's rate, and the rate line says it is before VAT.
 */

let pricing: Partial<Pricing> = {};
let invoiceList: Invoice[] = [];

vi.mock("@/lib/api/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/billing")>();
  return {
    ...actual,
    billingApi: {
      ...actual.billingApi,
      subscription: async () => ({
        schoolId: "sch1",
        schoolName: "Brightgate Academy",
        contractStart: null,
        contractEnd: null,
        renewalBannerVisible: false,
        renewalMessage: null,
        billingContact: null,
        paymentMethod: null,
        pricing: {
          pricingModel: "per_student",
          pricingPlan: "annual",
          accessWindow: "school_session",
          studentCount: 340,
          perStudentRate: "150000.00",
          rateType: "standard",
          rateLockedUntil: null,
          totalBeforeVat: "51000000.00",
          vatRate: "7.50",
          vatAmount: "3825000.00",
          totalWithVat: "54825000.00",
          currency: "NGN",
          ...pricing,
        },
      }),
      upcoming: async () => null,
      invoices: async () => invoiceList,
    },
  };
});

beforeEach(() => {
  pricing = {};
  invoiceList = [];
});

const invoice = (status: Invoice["status"], n: string): Invoice =>
  ({
    id: `i${n}`,
    invoiceNumber: n,
    issuedAt: "2026-09-01T00:00:00Z",
    amount: "54825000.00",
    status,
    dueAt: "2026-10-01T00:00:00Z",
    paidAt: status === "paid" ? "2026-09-20T00:00:00Z" : null,
    pdfUrl: "",
  }) as Invoice;

/*
 * admin-insight-111 (30 Nov audit): "settled and up to date" counted only
 * OVERDUE invoices, so a renewal issued and not yet due read as settled while
 * "Worth a glance" said it was due. Settled now means nothing is unpaid; a
 * pending invoice gets no status line, because D18 draws none for it.
 */
describe("Finance home's status line", () => {
  const SETTLED = /settled and up to date/;

  it("says settled when every invoice is paid", async () => {
    invoiceList = [invoice("paid", "001")];
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(SETTLED));
  });

  it("never says settled while an invoice is pending, and invents no line for it", async () => {
    invoiceList = [invoice("paid", "001"), invoice("pending", "002")];
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Billed on 340 students/));
    const text = visibleText(container);
    expect(text).not.toMatch(SETTLED);
    expect(text).not.toMatch(/hasn't been settled|haven't been settled/);
  });

  it("names an overdue invoice as before", async () => {
    invoiceList = [invoice("overdue", "001"), invoice("pending", "002")];
    const { container } = render(<FinanceHomeView />);
    await waitFor(() =>
      expect(visibleText(container)).toMatch(/One invoice hasn't been settled yet/),
    );
    expect(visibleText(container)).not.toMatch(SETTLED);
  });

  it("leads the card, above the amount, as D18 draws it (QA 1 Dec)", async () => {
    invoiceList = [invoice("paid", "001")];
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(SETTLED));
    const text = visibleText(container);
    expect(text.search(SETTLED)).toBeLessThan(text.search(/₦54,825,000/));
  });
});

describe("Finance home's headline figure", () => {
  it("says it includes VAT, at the rate the server sent", async () => {
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/₦54,825,000/));
    const text = visibleText(container);
    expect(text).toMatch(/incl\. VAT at 7\.5%/);
    expect(text).toMatch(/at ₦150,000 each, before VAT\./);
  });

  it("names no rate it cannot read - plain 'incl. VAT', never a guess", async () => {
    pricing = { vatRate: "" };
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/₦54,825,000/));
    const text = visibleText(container);
    expect(text).toMatch(/incl\. VAT(?! at)/);
    expect(text).not.toMatch(/VAT at/);
  });

  it("carries no VAT label when there is no total to label", async () => {
    pricing = { totalWithVat: "" };
    const { container } = render(<FinanceHomeView />);
    await waitFor(() => expect(visibleText(container)).toMatch(/Billed on 340 students/));
    expect(visibleText(container)).not.toMatch(/incl\. VAT/);
  });
});
