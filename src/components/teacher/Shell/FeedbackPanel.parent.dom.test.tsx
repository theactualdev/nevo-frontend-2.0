import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/parent-portal/settings" }));
vi.mock("@/lib/api/feedback", () => ({ feedbackApi: { submit } }));

import { FeedbackPanel } from "./FeedbackPanel";

/**
 * A PARENT'S THANKS (Lydia, 13f, 7 Nov): "Thank you. We've got your note."
 * The note is stored with the parent's account ({type, note, context}) - not
 * on the child's record, and not passed anywhere - so the line claims nothing
 * about where it sits or goes. The teacher's panel keeps its own words.
 */

const sendNote = () => {
  fireEvent.change(screen.getByLabelText("Your feedback"), {
    target: { value: "The weekly summary is lovely." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send Feedback" }));
};

beforeEach(() => {
  submit.mockReset();
  submit.mockResolvedValue({});
});

describe("a parent's feedback, once sent", () => {
  it("says Lydia's line, and nothing about a record or where it goes", async () => {
    render(<FeedbackPanel role="parent" onClose={vi.fn()} />);
    sendNote();
    const done = await screen.findByRole("dialog", { name: "Feedback sent" });
    expect(done).toHaveTextContent("Thank you. We’ve got your note.");
    expect(done).not.toHaveTextContent(/record|on its way|pass/i);
  });

  it("leaves the teacher's thanks as it was", async () => {
    render(<FeedbackPanel onClose={vi.fn()} />);
    sendNote();
    const done = await screen.findByRole("dialog", { name: "Feedback sent" });
    expect(done).toHaveTextContent("Thank you - that’s on its way");
  });
});

/**
 * parent-71 (audit 30 Nov): D23's parent footer note, its true half only.
 * Nothing passes a consent-like message anywhere, so that half stays out.
 */
describe("the parent panel's footer note", () => {
  it("says it is for product feedback and where consent and data are managed, and claims no routing", () => {
    render(<FeedbackPanel role="parent" onClose={vi.fn()} />);

    const note = document.querySelector("[data-parent-feedback-note]");
    expect(note).toHaveTextContent(
      "This is for product feedback. To change consent or manage your child's data, use your data controls.",
    );
    expect(note?.textContent).not.toMatch(/pass it|explain plainly|consent request/i);
  });

  it("is not on the teacher's panel", () => {
    render(<FeedbackPanel onClose={vi.fn()} />);

    expect(document.querySelector("[data-parent-feedback-note]")).toBeNull();
    expect(screen.queryByText(/This is for product feedback/)).toBeNull();
  });
});
