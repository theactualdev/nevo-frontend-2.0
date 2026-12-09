import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const { link, consent } = vi.hoisted(() => ({ link: vi.fn(), consent: vi.fn() }));
vi.mock("@/lib/api/me/guardian", () => ({ guardianApi: { link, consent } }));

import { GuardianConsentPage } from "./GuardianConsentPage";

/**
 * FRAME 61, against the guardian routes as the backend answers them at
 * 67f0a00 (`src/nevo/api/guardian_consent.py`), with Lydia's lines for the
 * states the frame does not draw (8 Dec, M9).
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

  it("draws the wordmark at frame 61's own heights: 16 on a phone, 18 on a tablet, 19 on a desktop", async () => {
    await open();

    const mark = screen.getByAltText("Nevo");
    const box = mark.parentElement as HTMLElement;
    expect(box.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["h-4", "w-[54px]", "md:h-[18px]", "md:w-[60px]", "xl:h-[19px]", "xl:w-[63px]"]),
    );
    // The frame's crop at each height: the 1080 file at ten times the height,
    // moved by the glyph's corner (x392, y523) at that scale.
    expect(mark.className.split(/\s+/)).toEqual(
      expect.arrayContaining([
        "h-[160px]",
        "w-[160px]",
        "-translate-x-[58px]",
        "-translate-y-[77px]",
        "md:h-[180px]",
        "md:w-[180px]",
        "md:-translate-x-[65px]",
        "md:-translate-y-[87px]",
        "xl:h-[190px]",
        "xl:w-[190px]",
        "xl:-translate-x-[69px]",
        "xl:-translate-y-[92px]",
      ]),
    );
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
  });

  it("says Lydia's two lines for what is missing, each under its own control and tied to it", async () => {
    await open();
    fireEvent.click(ticks()[0]);
    fill("Your email", "folake@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));

    const tickLine = screen.getByText("Tick both boxes to give consent.");
    const nameLine = screen.getByText("Enter your name.");
    // Under the ticks, and under the name - not at the foot of the form.
    expect(ticks()[1].parentElement?.nextElementSibling).toBe(tickLine);
    expect(screen.getByLabelText("Your name").closest("label")?.nextElementSibling).toBe(nameLine);
    expect(ticks()[1]).toHaveAccessibleDescription("Tick both boxes to give consent.");
    expect(ticks()[0]).toHaveAccessibleDescription("Tick both boxes to give consent.");
    expect(screen.getByLabelText("Your name")).toHaveAccessibleDescription("Enter your name.");
    expect(screen.getByLabelText("Your email")).not.toHaveAccessibleDescription();
    expect(page().textContent?.match(/Tick both boxes|Enter your name/g)).toHaveLength(2);
  });

  it("takes each line away once its own thing is put right", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Give consent" }));
    expect(screen.getByText("Tick both boxes to give consent.")).toBeInTheDocument();

    fireEvent.click(ticks()[0]);
    // One box is still unticked, so the line stays.
    expect(screen.getByText("Tick both boxes to give consent.")).toBeInTheDocument();
    fireEvent.click(ticks()[1]);
    expect(screen.queryByText("Tick both boxes to give consent.")).not.toBeInTheDocument();
    expect(ticks()[1]).not.toHaveAccessibleDescription();

    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    fill("Your name", "Folake Adebayo");
    expect(screen.queryByText("Enter your name.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).not.toHaveAccessibleDescription();
  });

  it("cannot take a name or relationship longer than the server keeps", async () => {
    await open();

    expect(screen.getByLabelText("Your name")).toHaveAttribute("maxLength", "255");
    expect(screen.getByLabelText("Your relationship to Oyinkansola")).toHaveAttribute("maxLength", "80");
    expect(screen.getByLabelText("Your email")).not.toHaveAttribute("maxLength");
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

  it("is what a link opened again after consenting shows (Lydia, M9)", async () => {
    await open({ ...AWAITING, state: "consented" });

    expect(page().dataset.guardianState).toBe("given");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Thank you, that is done.");
    expect(page()).toHaveTextContent(
      "Oyinkansola can now upload their own material and carry on with their studying.",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps only the heading for a consented link whose learner is gone", async () => {
    await open({ ...AWAITING, state: "consented", learnerFirstName: null });

    expect(page().dataset.guardianState).toBe("given");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Thank you, that is done.");
    expect(page()).not.toHaveTextContent("can now upload");
    expect(page()).not.toHaveTextContent("null");
  });
});

describe("a link that cannot take consent", () => {
  const nothingToPress = () => {
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Nevo" })).toBeInTheDocument();
  };

  it("says a replaced link was replaced, and who to ask for the new one", async () => {
    await open({ ...AWAITING, state: "replaced" });

    expect(page().dataset.guardianState).toBe("replaced");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "This link has been replaced by a newer one. Ask Oyinkansola to send it again.",
    );
    nothingToPress();
  });

  it("says a link the server does not know is no longer active", async () => {
    await open(refused(404, { code: "guardian_link_invalid" }));

    expect(page().dataset.guardianState).toBe("invalid");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "This link is no longer active.",
    );
    nothingToPress();
  });

  it("says nothing of the kind for a 404 that is not the link's", async () => {
    await open(refused(404, { code: "not_found" }));

    expect(page().dataset.guardianState).toBe("unshown:unread");
    expect(page()).not.toHaveTextContent("no longer active");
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
    [
      "a replaced link whose learner is gone",
      { ...AWAITING, state: "replaced", learnerFirstName: null },
      "unshown:replaced",
    ],
    ["a link whose learner is gone", { ...AWAITING, learnerFirstName: null }, "unshown:no-name"],
    ["a link whose learner's name is blank", { ...AWAITING, learnerFirstName: "  " }, "unshown:no-name"],
    [
      "a link asking for a consent this page does not draw",
      { ...AWAITING, consentTypes: ["data_processing", "cross_border_transfer", "marketing"] },
      "unshown:unknown-consent",
    ],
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

  it("takes the form away from a link replaced while it was open, and says so", async () => {
    await send(refused(410, { code: "guardian_link_replaced" }));

    expect(page().dataset.guardianState).toBe("replaced");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "This link has been replaced by a newer one. Ask Oyinkansola to send it again.",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  // A plain resend overwrites the token (67f0a00), so the old link is unknown.
  it("takes the form away from a link resent while it was open, and says so", async () => {
    await send(refused(404, { code: "guardian_link_invalid" }));

    expect(page().dataset.guardianState).toBe("invalid");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "This link is no longer active.",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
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
    // Neither of Lydia's two lines is about the email.
    expect(page()).not.toHaveTextContent("Enter your name.");
    expect(page()).not.toHaveTextContent("Tick both boxes");
  });

  it("says the name line for a 422 on the name", async () => {
    await send(invalid("body", "guardianName"));

    expect(screen.getByLabelText("Your name")).toHaveFocus();
    expect(screen.getByLabelText("Your name")).toHaveAccessibleDescription("Enter your name.");
    expect(page()).not.toHaveTextContent("Tick both boxes");
  });

  it("says the tick line for a 422 on either consent", async () => {
    await send(invalid("body", "crossBorderTransfer"));

    expect(ticks()[1]).toHaveFocus();
    expect(ticks()[1]).toHaveAccessibleDescription("Tick both boxes to give consent.");
    expect(page()).not.toHaveTextContent("Enter your name.");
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
    expect(page()).not.toHaveTextContent("no longer active");
    expect(page()).not.toHaveTextContent("Enter your name.");
  });
});
