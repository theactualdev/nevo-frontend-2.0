import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const calls = vi.hoisted(() => ({
  enquire: vi.fn(),
  back: vi.fn(),
  push: vi.fn(),
  report: vi.fn(),
  account: { email: "ada@example.com" as string | null | undefined },
  tiers: vi.fn(),
}));
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers: calls.tiers } };
});
vi.mock("@/lib/api/me/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/forms")>();
  return { ...actual, meFormsApi: { enquire: calls.enquire } };
});
vi.mock("@/components/me/app/MeAccount", () => ({
  useMeAccount: () => ({
    userId: "u1",
    accountType: "individual",
    role: "student",
    emailVerified: true,
    email: calls.account.email,
    firstName: "Ada",
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: calls.back, push: calls.push, replace: vi.fn() }),
  usePathname: () => "/me/enquiry",
}));
// Board 28 reports what it caught; never let that reach a network here.
vi.mock("@/lib/api/clientErrors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/clientErrors")>();
  return { ...actual, reportClientError: calls.report };
});

import { FormSlot, enquiryBody, enquiryLine } from "./FormSlot";

/**
 * Frame 60 (`Nevo Form Slot Frame`, screen "enquiry") against e074d67's
 * `POST /me/enquiry`: `{email, who, name?, note?}`, 202 for every send. The
 * undrawn states are the Hub's 5 Dec ruling: Send always pressable, marks and
 * focus and no words, board 28 for anything else.
 */

const BODY =
  "If you need more than twenty five lessons a month, or you teach a group, a centre or a school, tell us what you are working on and we will find a way.";

/** e074d67's three tiers, `GET /me/tiers`: the top one allows 25. */
const TIERS = {
  tiers: [
    { key: "free", lessonsPerMonth: 3, currency: "NGN" },
    { key: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499, currency: "NGN" },
    { key: "monthly_25", lessonsPerMonth: 25, priceNaira: 6999, currency: "NGN" },
  ],
  purchasable: false,
  aboveTopTier: "contact" as const,
};

/** The screen, once the tiers it names a number from have been read. */
const open = async () => {
  render(<FormSlot screen="enquiry" />);
  await screen.findByRole("heading", { level: 1, name: "Tell us what you need" });
};

/** The 422 e074d67's validation handler sends (`nevo/main.py`). */
const refused = (...fields: string[]) =>
  new ApiError(422, "Unprocessable Entity", {
    detail: {
      code: "validation_error",
      message: "Request validation failed.",
      errors: fields.map((f) => ({ type: "value_error", location: ["body", f], message: "x" })),
    },
  });

const field = (label: string) =>
  screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement;
const sendButton = () => screen.getByRole("button", { name: "Send" });
const send = () => fireEvent.click(sendButton());
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const wordmarks = () => screen.queryAllByRole("img", { name: "Nevo" });

const history = (length: number) =>
  vi.spyOn(window.history, "length", "get").mockReturnValue(length);

beforeEach(() => {
  calls.tiers.mockReset().mockResolvedValue(TIERS);
  calls.enquire.mockReset();
  calls.back.mockReset();
  calls.push.mockReset();
  calls.report.mockReset();
  calls.account.email = "ada@example.com";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the enquiry form", () => {
  it("names the server's top allowance, spelled as the frame spells it (M16)", async () => {
    calls.tiers.mockResolvedValue({
      ...TIERS,
      tiers: [...TIERS.tiers, { key: "monthly_40", lessonsPerMonth: 40, priceNaira: 9999 }],
    });
    await open();
    expect(
      screen.getByText(
        "If you need more than forty lessons a month, or you teach a group, a centre or a school, tell us what you are working on and we will find a way.",
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/twenty five|[0-9]/);
  });

  it("draws nothing until the tiers are read - no line landing under a finger", async () => {
    let settle: (v: unknown) => void = () => {};
    calls.tiers.mockReturnValue(new Promise((r) => (settle = r)));
    render(<FormSlot screen="enquiry" />);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    settle(TIERS);
    expect(await screen.findByText(BODY)).toBeInTheDocument();
  });

  it("keeps the form, without the line, when the tiers cannot be read", async () => {
    calls.tiers.mockRejectedValue(new ApiError(503, "Service Unavailable", {}));
    await open();
    expect(screen.queryByText(/lessons a month/)).not.toBeInTheDocument();
    expect(field("Your email").value).toBe("ada@example.com");
    expect(sendButton()).toBeEnabled();
  });

  it("says what the frame says, word for word", async () => {
    await open();
    expect(
      screen.getByRole("heading", { level: 1, name: "Tell us what you need" }),
    ).toBeInTheDocument();
    expect(screen.getByText(BODY)).toBeInTheDocument();
    expect(field("Your name")).toBeInTheDocument();
    expect(field("Your email")).toBeInTheDocument();
    expect(field("What are you working on?").tagName).toBe("TEXTAREA");
    expect(sendButton()).toHaveAttribute("type", "submit");
    expect(
      screen.getByText("We read every one of these and we reply ourselves."),
    ).toBeInTheDocument();
  });

  it("is bare, as frame 60 draws it: the wordmark in the corner, above the form", async () => {
    await open();
    expect(wordmarks()).toHaveLength(1);
    expect(screen.getByRole("banner")).toContainElement(wordmarks()[0]);
    expect(screen.getByRole("main")).toContainElement(sendButton());
    // One column, centred on every width - frame 60 never starts it at the top.
    expect(screen.getByRole("main")).toHaveClass("items-center");
    expect(screen.getByRole("main")).not.toHaveClass("items-start");
  });

  it("draws the three fields in the frame's order", async () => {
    await open();
    const labels = Array.from(document.querySelectorAll("form label > span")).map(
      (s) => s.textContent,
    );
    expect(labels).toEqual(["Your name", "Your email", "What are you working on?"]);
  });

  it("shows no number anywhere", async () => {
    await open();
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it("draws its foot at the 6 Dec contrast floor, 0.68, as the frame inks it", async () => {
    await open();
    expect(
      screen.getByText("We read every one of these and we reply ourselves."),
    ).toHaveClass("text-nevo-near-black/68");
  });

  it("starts the email as the account's own, and the name and note empty", async () => {
    await open();
    expect(field("Your email").value).toBe("ada@example.com");
    expect(field("Your name").value).toBe("");
    expect(field("What are you working on?").value).toBe("");
  });

  it("starts the email empty when the account has none", async () => {
    calls.account.email = null;
    await open();
    expect(field("Your email").value).toBe("");
  });

  it("holds the name and the note to what the server takes", async () => {
    await open();
    expect(field("Your name")).toHaveAttribute("maxLength", "255");
    expect(field("What are you working on?")).toHaveAttribute("maxLength", "2000");
  });
});

describe("sending it", () => {
  it("sends the address as a learner, leaving out a blank name and note", async () => {
    calls.enquire.mockResolvedValue({ status: "accepted" });
    await open();
    send();
    await waitFor(() => expect(calls.enquire).toHaveBeenCalledTimes(1));
    expect(calls.enquire).toHaveBeenCalledWith({ email: "ada@example.com", who: "learner" });
  });

  it("sends what was typed: the address and name trimmed, the note as written", async () => {
    calls.enquire.mockResolvedValue({ status: "accepted" });
    await open();
    type("Your name", "  Ada Obi ");
    type("Your email", " centre@example.com  ");
    type("What are you working on?", "Forty pupils, SS2 chemistry.\n");
    send();
    await waitFor(() => expect(calls.enquire).toHaveBeenCalledTimes(1));
    expect(calls.enquire).toHaveBeenCalledWith({
      email: "centre@example.com",
      who: "learner",
      name: "Ada Obi",
      note: "Forty pupils, SS2 chemistry.\n",
    });
  });

  it("keeps Send pressable while it is on its way, and sends once", async () => {
    let answer: (v: unknown) => void = () => {};
    calls.enquire.mockReturnValue(new Promise((r) => (answer = r)));
    await open();
    send();
    expect(sendButton()).toBeEnabled();
    send();
    send();
    expect(calls.enquire).toHaveBeenCalledTimes(1);
    answer({ status: "accepted" });
    await screen.findByRole("heading", { name: "Thank you, we have it" });
  });
});

describe("sent", () => {
  const sent = async (address = "ada@example.com") => {
    calls.enquire.mockResolvedValue({ status: "accepted" });
    await open();
    type("Your email", ` ${address} `);
    send();
    return screen.findByRole("heading", { level: 1, name: "Thank you, we have it" });
  };

  it("says it is in, and names the address the reply goes to", async () => {
    await sent("centre@example.com");
    expect(
      screen.getByText("We will reply to centre@example.com directly."),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-me-enquiry]")).toHaveAttribute(
      "data-me-enquiry",
      "sent",
    );
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    expect(wordmarks()).toHaveLength(1);
  });

  it("moves focus to what it says, so a screen reader hears it", async () => {
    const heading = await sent();
    // Moved in an effect, once the sent screen is drawn.
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("goes Back to wherever the learner was", async () => {
    history(3);
    await sent();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.back).toHaveBeenCalledTimes(1);
    expect(calls.push).not.toHaveBeenCalled();
  });

  it("goes Back to Home when it was opened in a tab of its own", async () => {
    history(1);
    await sent();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.push).toHaveBeenCalledWith("/me/home");
    expect(calls.back).not.toHaveBeenCalled();
  });
});

describe("an address that will not do", () => {
  for (const [what, value] of [
    ["a blank address", "   "],
    ["no @", "ada.example.com"],
    ["nothing after the @", "ada@"],
    ["no dot after the @", "ada@example"],
    ["a space inside", "ada obi@example.com"],
  ]) {
    it(`marks and focuses ${what}, and sends nothing`, async () => {
      await open();
      type("Your email", value);
      const before = document.body.textContent;
      send();
      expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
      expect(field("Your email")).toHaveFocus();
      expect(calls.enquire).not.toHaveBeenCalled();
      // The mark is the whole message: no line is written for it (ME-C1).
      expect(document.body.textContent).toBe(before);
    });
  }

  it("focuses it again on every press", async () => {
    await open();
    type("Your email", "");
    send();
    field("Your name").focus();
    send();
    expect(field("Your email")).toHaveFocus();
  });

  it("takes the mark away as soon as the address changes", async () => {
    await open();
    type("Your email", "");
    send();
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
    type("Your email", "a");
    expect(field("Your email")).not.toHaveAttribute("aria-invalid");
  });

  it("leaves the name and note unmarked", async () => {
    await open();
    type("Your email", "");
    send();
    expect(field("Your name")).not.toHaveAttribute("aria-invalid");
    expect(field("What are you working on?")).not.toHaveAttribute("aria-invalid");
  });
});

describe("a 422", () => {
  for (const [named, label] of [
    ["email", "Your email"],
    ["name", "Your name"],
    ["note", "What are you working on?"],
  ]) {
    it(`marks and focuses the field it names: ${named}`, async () => {
      calls.enquire.mockRejectedValue(refused(named));
      await open();
      type("Your name", "Ada");
      const before = document.body.textContent;
      send();
      await waitFor(() => expect(field(label)).toHaveAttribute("aria-invalid", "true"));
      await waitFor(() => expect(field(label)).toHaveFocus());
      for (const other of ["Your email", "Your name", "What are you working on?"]) {
        if (other !== label) expect(field(other)).not.toHaveAttribute("aria-invalid");
      }
      expect(document.body.textContent).toBe(before);
      expect(calls.report).not.toHaveBeenCalled();
    });
  }

  it("marks the tall field's box as MeField marks its own", async () => {
    calls.enquire.mockRejectedValue(refused("note"));
    await open();
    send();
    const box = await waitFor(() => {
      const label = field("What are you working on?").closest("label")!;
      expect(label).toHaveClass("border-nevo-violet");
      return label;
    });
    expect(box).not.toHaveClass("border-nevo-navy/30");
  });

  it("marks every field it names and focuses the first", async () => {
    calls.enquire.mockRejectedValue(refused("note", "email"));
    await open();
    send();
    await waitFor(() =>
      expect(field("What are you working on?")).toHaveAttribute("aria-invalid", "true"),
    );
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(field("What are you working on?")).toHaveFocus());
  });

  it("leaves focus where the learner is typing, in a field it did not mark", async () => {
    calls.enquire.mockRejectedValue(refused("email"));
    await open();
    send();
    await waitFor(() => expect(field("Your email")).toHaveFocus());
    field("Your name").focus();
    type("Your name", "A");
    type("Your name", "Ad");
    expect(field("Your name")).toHaveFocus();
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
  });

  it("leaves focus where the learner is typing, in one of two fields it marked", async () => {
    calls.enquire.mockRejectedValue(refused("name", "email"));
    await open();
    send();
    await waitFor(() => expect(field("Your name")).toHaveFocus());
    field("Your email").focus();
    type("Your email", "ada@example.org");
    expect(field("Your email")).toHaveFocus();
    expect(field("Your email")).not.toHaveAttribute("aria-invalid");
    expect(field("Your name")).toHaveAttribute("aria-invalid", "true");
  });

  for (const [named, label, value] of [
    ["name", "Your name", "Ada Obi"],
    ["note", "What are you working on?", "A centre"],
  ]) {
    it(`takes the ${named} mark away as soon as the ${named} changes`, async () => {
      calls.enquire.mockRejectedValue(refused(named));
      await open();
      send();
      await waitFor(() => expect(field(label)).toHaveAttribute("aria-invalid", "true"));
      type(label, value);
      expect(field(label)).not.toHaveAttribute("aria-invalid");
    });
  }

  it("keeps a mark through a press that gets no answer about it", async () => {
    calls.enquire.mockRejectedValueOnce(refused("note"));
    await open();
    send();
    await waitFor(() =>
      expect(field("What are you working on?")).toHaveAttribute("aria-invalid", "true"),
    );
    calls.enquire.mockRejectedValueOnce(new ApiError(503, "Service Unavailable"));
    send();
    await screen.findByRole("heading", { name: "Something went wrong" });
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(field("What are you working on?")).toHaveAttribute("aria-invalid", "true");
  });

  it("is board 28's error when it names no field drawn here - ours to fix, so reported", async () => {
    calls.enquire.mockRejectedValue(refused("who"));
    await open();
    send();
    await screen.findByRole("heading", { name: "Something went wrong" });
    await waitFor(() => expect(calls.report).toHaveBeenCalledTimes(1));
  });

  it("is board 28's error in FastAPI's stock shape, which this backend does not send", async () => {
    calls.enquire.mockRejectedValue(
      new ApiError(422, "Unprocessable", { detail: [{ loc: ["body", "email"], msg: "x" }] }),
    );
    await open();
    send();
    await screen.findByRole("heading", { name: "Something went wrong" });
  });
});

describe("a send that does not get through", () => {
  const fail = async (cause: unknown) => {
    calls.enquire.mockRejectedValueOnce(cause);
    await open();
    type("Your name", "Ada");
    type("What are you working on?", "A tutorial centre.");
    send();
    await screen.findByRole("heading", { name: "Something went wrong" });
  };

  it("is board 28's error, for the server, and reports it", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    expect(screen.queryByRole("heading", { name: "Tell us what you need" })).toBeNull();
    // Board 28 reports in an effect, once it is on screen.
    await waitFor(() => expect(calls.report).toHaveBeenCalledTimes(1));
  });

  it("is board 28's error, for the network", async () => {
    await fail(new TypeError("Failed to fetch"));
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("is board 28 as drawn on its own: one wordmark, no door frame round it", async () => {
    await fail(new ApiError(500, "Internal"));
    expect(wordmarks()).toHaveLength(1);
    expect(screen.queryByRole("banner")).toBeNull();
  });

  it("sends what was typed again on Try again", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    calls.enquire.mockResolvedValue({ status: "accepted" });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Thank you, we have it" });
    expect(calls.enquire).toHaveBeenCalledTimes(2);
    expect(calls.enquire.mock.calls[1]).toEqual(calls.enquire.mock.calls[0]);
  });

  it("shows Try again working while it resends - the button's own state, no words", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    let answer: (v: unknown) => void = () => {};
    calls.enquire.mockReturnValue(new Promise((r) => (answer = r)));
    const before = document.body.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Try again" })).toHaveAttribute(
        "aria-busy",
        "true",
      ),
    );
    expect(document.body.textContent).toBe(before);
    answer({ status: "accepted" });
    await screen.findByRole("heading", { name: "Thank you, we have it" });
  });

  it("returns to the form with the mark focused when Try again meets a 422", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    calls.enquire.mockRejectedValue(refused("email"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(field("Your email")).toHaveFocus());
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
    expect(field("Your name").value).toBe("Ada");
  });

  it("goes back to the form with every word still in it", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("heading", { name: "Tell us what you need" })).toBeInTheDocument();
    expect(field("Your name").value).toBe("Ada");
    expect(field("What are you working on?").value).toBe("A tutorial centre.");
    expect(field("Your email").value).toBe("ada@example.com");
    expect(calls.back).not.toHaveBeenCalled();
    expect(calls.push).not.toHaveBeenCalled();
  });
});

describe("enquiryLine", () => {
  it("has no line over an allowance it cannot spell", () => {
    const top = (lessonsPerMonth: number) => ({
      ...TIERS,
      tiers: [{ key: "monthly_25", lessonsPerMonth, priceNaira: 6999 }],
    });
    expect(enquiryLine(top(25))).toBe(BODY);
    expect(enquiryLine(top(100))).toBeNull();
    expect(enquiryLine(top(2.5))).toBeNull();
    expect(enquiryLine({ ...TIERS, tiers: [] })).toBeNull();
  });
});

describe("enquiryBody", () => {

  it("is always a learner's", async () => {
    expect(enquiryBody("a@b.co", "", "").who).toBe("learner");
  });

  it("leaves out a name or a note that is only spaces", async () => {
    expect(enquiryBody("a@b.co", "   ", " \n ")).toEqual({ email: "a@b.co", who: "learner" });
  });
});
