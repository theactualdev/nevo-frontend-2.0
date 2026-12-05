import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const { link, consent } = vi.hoisted(() => ({ link: vi.fn(), consent: vi.fn() }));
vi.mock("@/lib/api/me/guardian", () => ({ guardianApi: { link, consent } }));

import { GuardianConsentPage } from "./GuardianConsentPage";

/**
 * FRAME 61, against the guardian routes as the backend answers them at
 * e074d67 (`src/nevo/api/guardian_consent.py`).
 */

const AWAITING = {
  learnerFirstName: "Oyinkansola",
  state: "awaiting",
  consentTypes: ["data_processing", "cross_border_transfer"],
  noticeVersion: "me-guardian-2026-11",
};

const refused = (status: number, detail: unknown) =>
  new ApiError(status, `HTTP ${status}`, { detail });

const page = () => document.querySelector("[data-guardian-state]") as HTMLElement;

const open = async (answer: unknown = AWAITING) => {
  if (answer instanceof Error) link.mockRejectedValue(answer);
  else link.mockResolvedValue(answer);
  render(<GuardianConsentPage token="tok-1" />);
  await waitFor(() => expect(page().dataset.guardianState).not.toBe("reading"));
};

const ticks = () => screen.getAllByRole("checkbox");
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  link.mockReset();
  consent.mockReset();
});

describe("the form", () => {
  it("says frame 61's words, with the learner's first name from the link", async () => {
    await open();

    expect(link).toHaveBeenCalledWith("tok-1");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Oyinkansola would like to use Nevo.",
    );
    expect(page()).toHaveTextContent(
      "Nevo teaches a lesson to one learner at a time, adapting the level, pace and format as it " +
        "reads how they are working. Oyinkansola uploads the material they are studying and Nevo " +
        "teaches it to them.",
    );
    expect(ticks().map((t) => t.textContent)).toEqual([
      "I agree to Oyinkansola using Nevo to study their own course material.",
      "I agree to their material being sent outside Nigeria so that Nevo can prepare their lessons.",
    ]);
    expect(screen.getByLabelText("Your name")).toBeInTheDocument();
    expect(screen.getByLabelText("Your email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Your relationship to Oyinkansola")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give consent" })).toBeEnabled();
  });

  it("has two separate ticks, never one for both", async () => {
    await open();

    fireEvent.click(ticks()[0]);
    expect(ticks()[0]).toHaveAttribute("aria-checked", "true");
    expect(ticks()[1]).toHaveAttribute("aria-checked", "false");
    fireEvent.click(ticks()[1]);
    expect(ticks()[1]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(ticks()[0]);
    expect(ticks()[0]).toHaveAttribute("aria-checked", "false");
  });

  it("sends nothing with a tick or a name missing, and points at the first thing missing", async () => {
    await open();
    fireEvent.click(ticks()[0]);
    fill("Your email", "folake@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));

    expect(consent).not.toHaveBeenCalled();
    expect(ticks()[1]).toHaveFocus();
    expect(ticks()[1]).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
    expect(ticks()[0]).not.toHaveAttribute("aria-invalid");
    // No words of our own: the error lines are not written yet (ME-C4).
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sends both ticks as true, the guardian's name and email, and the relationship when given", async () => {
    consent.mockResolvedValue({ status: "consented" });
    await open();
    fireEvent.click(ticks()[0]);
    fireEvent.click(ticks()[1]);
    fill("Your name", "  Folake Adebayo ");
    fill("Your email", "folake@example.com");
    fill("Your relationship to Oyinkansola", "Mother");

    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));

    await waitFor(() => expect(page().dataset.guardianState).toBe("given"));
    expect(consent).toHaveBeenCalledWith("tok-1", {
      guardianName: "Folake Adebayo",
      guardianContact: "folake@example.com",
      relationship: "Mother",
      dataProcessing: true,
      crossBorderTransfer: true,
    });
  });

  it("leaves the relationship out when it is blank - the server takes none, never an empty one", async () => {
    consent.mockResolvedValue({ status: "consented" });
    await open();
    fireEvent.click(ticks()[0]);
    fireEvent.click(ticks()[1]);
    fill("Your name", "Folake Adebayo");
    fill("Your email", "folake@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));

    await waitFor(() => expect(consent).toHaveBeenCalled());
    expect(consent.mock.calls[0][1]).not.toHaveProperty("relationship");
  });
});

describe("given", () => {
  const giveWith = async (answer: { status: string }) => {
    consent.mockResolvedValue(answer);
    await open();
    fireEvent.click(ticks()[0]);
    fireEvent.click(ticks()[1]);
    fill("Your name", "Folake Adebayo");
    fill("Your email", "folake@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));
    await waitFor(() => expect(page().dataset.guardianState).toBe("given"));
  };

  it("thanks them, in frame 61's words", async () => {
    await giveWith({ status: "consented" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Thank you, that is done.");
    expect(page()).toHaveTextContent(
      "Oyinkansola can now upload their own material and carry on with their studying.",
    );
    expect(screen.queryByRole("button", { name: "Give consent" })).not.toBeInTheDocument();
  });

  it("is true for a consent already on record too", async () => {
    await giveWith({ status: "already_consented" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Thank you, that is done.");
  });
});

/**
 * Not drawn and not worded (ME-C4, ME-D5), so not shown: the page keeps its
 * mark and says nothing of its own - and never offers the form to a link that
 * cannot take it.
 */
describe("what has no frame yet", () => {
  const nothingSaid = () => {
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(page().textContent).toBe("");
    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
  };

  it.each([
    ["a link already consented to", { ...AWAITING, state: "consented" }, "unshown:consented"],
    ["a replaced link", { ...AWAITING, state: "replaced" }, "unshown:replaced"],
    ["a link whose learner is gone", { ...AWAITING, learnerFirstName: null }, "unshown:no-name"],
    [
      "a link asking for a consent this page does not draw",
      { ...AWAITING, consentTypes: ["data_processing", "cross_border_transfer", "marketing"] },
      "unshown:unknown-consent",
    ],
    ["no such link", refused(404, { code: "guardian_link_invalid" }), "unshown:invalid"],
    ["a read that failed", refused(503, { code: "unexpected_error" }), "unshown:unread"],
  ])("%s", async (_, answer, state) => {
    await open(answer);

    expect(page().dataset.guardianState).toBe(state);
    nothingSaid();
  });
});

describe("a send the server refuses", () => {
  const send = async (error: Error) => {
    consent.mockRejectedValue(error);
    await open();
    fireEvent.click(ticks()[0]);
    fireEvent.click(ticks()[1]);
    fill("Your name", "Folake Adebayo");
    fill("Your email", "folake@example");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Give consent" }));
    });
  };

  it("takes the form away from a link replaced while it was open", async () => {
    await send(refused(410, { code: "guardian_link_replaced" }));

    expect(page().dataset.guardianState).toBe("unshown:replaced");
  });

  // The body e074d67's validation handler sends (`nevo/main.py`), not
  // FastAPI's stock `[{loc, msg}]`, which this page used to read.
  const invalid = (...location: string[]) =>
    refused(422, {
      code: "validation_error",
      message: "Request validation failed.",
      errors: [{ type: "value_error", location, message: "value is not a valid email address" }],
    });

  it("marks the field a 422 names, and moves to it", async () => {
    await send(invalid("body", "guardianContact"));

    expect(page().dataset.guardianState).toBe("form");
    expect(screen.getByLabelText("Your email")).toHaveFocus();
    expect(screen.getByLabelText("Your email")).toHaveAttribute("aria-invalid", "true");
    expect(page()).not.toHaveTextContent("valid email");
  });

  it("marks a field the server names by its snake-cased attribute", async () => {
    await send(invalid("body", "guardian_name"));

    expect(screen.getByLabelText("Your name")).toHaveFocus();
    expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Your email")).not.toHaveAttribute("aria-invalid");
  });

  it("keeps the form, ticks and all, after any other failure", async () => {
    await send(refused(503, { code: "unexpected_error" }));

    expect(page().dataset.guardianState).toBe("form");
    expect(ticks()[0]).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Give consent" })).toBeEnabled();
  });
});
