import { describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";

const { link } = vi.hoisted(() => ({ link: vi.fn() }));
vi.mock("@/lib/api/me/guardian", () => ({ guardianApi: { link, consent: vi.fn() } }));

import { GuardianConsentPage } from "./GuardianConsentPage";

/**
 * Never white (design's reference, 12 Oct): the page paints its own cream,
 * but a phone pulled past its top or bottom showed the page under it, which
 * was white. Marked as a learner screen, the canvas under it is cream too
 * (globals.css), and its buttons take the learner's focus outline.
 */
describe("the guardian page's canvas", () => {
  it("is the learner's, so the page under it is cream to the edges", async () => {
    link.mockResolvedValue({
      learnerFirstName: "Oyinkansola",
      state: "awaiting",
      consentTypes: ["data_processing", "cross_border_transfer"],
      noticeVersion: "me-guardian-2026-11",
    });
    render(<GuardianConsentPage token="tok-1" />);
    const page = document.querySelector<HTMLElement>("[data-guardian-state]")!;
    await waitFor(() => expect(page.dataset.guardianState).toBe("form"));
    expect(page).toHaveAttribute("data-nevo-console", "student");
  });
});
