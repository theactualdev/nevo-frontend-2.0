import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/me/forms/FormSlot", () => ({
  FormSlot: ({ screen }: { screen: string }) => <div data-testid="form-slot" data-screen={screen} />,
}));

import MeEnquiryPage, { metadata } from "./page";

describe("/me/enquiry", () => {
  it("is drawn by the same Form Slot as the waitlist, as screen enquiry", () => {
    render(<MeEnquiryPage />);
    expect(screen.getByTestId("form-slot")).toHaveAttribute("data-screen", "enquiry");
    expect(metadata.title).toBe("Enquiry - Nevo");
  });
});
