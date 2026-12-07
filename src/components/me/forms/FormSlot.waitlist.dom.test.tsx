import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";

const calls = vi.hoisted(() => ({
  joinWaitlist: vi.fn(),
  back: vi.fn(),
  push: vi.fn(),
  report: vi.fn(),
}));
vi.mock("@/lib/api/me/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/forms")>();
  return { ...actual, meFormsApi: { joinWaitlist: calls.joinWaitlist } };
});
// The waitlist is public and outside /me: it must never reach for an account.
vi.mock("@/components/me/app/MeAccount", () => ({
  useMeAccount: () => {
    throw new Error("the waitlist has no /me account");
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: calls.back, push: calls.push, replace: vi.fn() }),
  usePathname: () => "/waitlist",
}));
// Board 28 reports what it caught; never let that reach a network here.
vi.mock("@/lib/api/clientErrors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/clientErrors")>();
  return { ...actual, reportClientError: calls.report };
});

import { FormSlot, cameFromOurSite, waitlistBody } from "./FormSlot";

/**
 * Frame 59 (`Nevo Form Slot Frame`, screen "waitlist") against e074d67's
 * `POST /me/waitlist`: `{email, note?}`, 202 for every send. The undrawn
 * states are the enquiry's, as the Hub ruled them on 5 Dec.
 */

const BODY =
  "Nevo opens to individual learners soon, and we will write to you the moment it does.";
const BODY_2 = "Tell us what you are studying if you like, so we know what to have ready.";
const NOTE = "What are you studying? (optional)";

/** The 422 e074d67's validation handler sends (`nevo/main.py`). */
const refused = (...fields: string[]) =>
  new ApiError(422, "Unprocessable Entity", {
    detail: {
      code: "validation_error",
      message: "Request validation failed.",
      errors: fields.map((f) => ({ type: "value_error", location: ["body", f], message: "x" })),
    },
  });

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const joinButton = () => screen.getByRole("button", { name: "Join the waitlist" });
const join = () => fireEvent.click(joinButton());
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const wordmarks = () => screen.queryAllByRole("img", { name: "Nevo" });

const history = (length: number) =>
  vi.spyOn(window.history, "length", "get").mockReturnValue(length);
const referrer = (from: string) => vi.spyOn(document, "referrer", "get").mockReturnValue(from);

beforeEach(() => {
  calls.joinWaitlist.mockReset();
  calls.back.mockReset();
  calls.push.mockReset();
  calls.report.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the waitlist form", () => {
  it("says what the frame says, word for word", () => {
    render(<FormSlot screen="waitlist" />);
    expect(screen.getByRole("heading", { level: 1, name: "Join the waitlist" })).toBeInTheDocument();
    expect(screen.getByText(BODY)).toBeInTheDocument();
    expect(screen.getByText(BODY_2)).toBeInTheDocument();
    expect(field("Your email")).toHaveAttribute("type", "email");
    expect(field(NOTE).tagName).toBe("INPUT");
    expect(joinButton()).toHaveAttribute("type", "submit");
    expect(screen.getByText("We will only write to you about this.")).toBeInTheDocument();
  });

  it("is bare, as frame 59 draws it: the wordmark in the corner, one column centred", () => {
    render(<FormSlot screen="waitlist" />);
    expect(wordmarks()).toHaveLength(1);
    expect(screen.getByRole("banner")).toContainElement(wordmarks()[0]);
    expect(screen.getByRole("main")).toContainElement(joinButton());
    expect(screen.getByRole("main")).toHaveClass("items-center");
    expect(screen.getByRole("main").firstElementChild).toHaveClass("max-w-[820px]", "mx-auto");
  });

  it("draws the two fields in the frame's order, both empty", () => {
    render(<FormSlot screen="waitlist" />);
    const labels = Array.from(document.querySelectorAll("form label > span")).map(
      (s) => s.textContent,
    );
    expect(labels).toEqual(["Your email", NOTE]);
    expect(field("Your email").value).toBe("");
    expect(field(NOTE).value).toBe("");
  });

  it("holds the note to what the server takes", () => {
    render(<FormSlot screen="waitlist" />);
    expect(field(NOTE)).toHaveAttribute("maxLength", "2000");
  });

  it("shows no number anywhere", () => {
    render(<FormSlot screen="waitlist" />);
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it("draws its words at the 6 Dec contrast floor, as the frame inks them", () => {
    render(<FormSlot screen="waitlist" />);
    for (const label of document.querySelectorAll("form label > span")) {
      expect(label).toHaveClass("text-nevo-violet-text");
      expect(label.className).not.toMatch(/text-nevo-violet(?!-text)|text-nevo-violet-text\//);
    }
    expect(screen.getByText(BODY)).toHaveClass("text-nevo-near-black/74");
    expect(screen.getByText(BODY_2)).toHaveClass("text-nevo-near-black/74", "mt-[9px]");
    expect(screen.getByText(BODY_2)).not.toHaveClass("mt-3");
    expect(screen.getByText("We will only write to you about this.")).toHaveClass(
      "text-nevo-near-black/68",
    );
    expect(document.body.innerHTML).not.toMatch(/placeholder=/);
  });
});

describe("joining", () => {
  it("sends the address trimmed, leaving out a blank note", async () => {
    calls.joinWaitlist.mockResolvedValue({ status: "accepted" });
    render(<FormSlot screen="waitlist" />);
    type("Your email", "  ada@example.com ");
    type(NOTE, "   ");
    join();
    await screen.findByRole("heading", { name: "You are on the list" });
    expect(calls.joinWaitlist).toHaveBeenCalledWith({ email: "ada@example.com" });
  });

  it("sends the note as written when there is one", async () => {
    calls.joinWaitlist.mockResolvedValue({ status: "accepted" });
    render(<FormSlot screen="waitlist" />);
    type("Your email", "ada@example.com");
    type(NOTE, "WAEC chemistry ");
    join();
    await screen.findByRole("heading", { name: "You are on the list" });
    expect(calls.joinWaitlist).toHaveBeenCalledWith({
      email: "ada@example.com",
      note: "WAEC chemistry ",
    });
  });

  it("keeps Join pressable while it is on its way, and sends once", async () => {
    let answer: (v: unknown) => void = () => {};
    calls.joinWaitlist.mockReturnValue(new Promise((r) => (answer = r)));
    render(<FormSlot screen="waitlist" />);
    type("Your email", "ada@example.com");
    join();
    expect(joinButton()).toBeEnabled();
    join();
    join();
    expect(calls.joinWaitlist).toHaveBeenCalledTimes(1);
    answer({ status: "accepted" });
    await screen.findByRole("heading", { name: "You are on the list" });
  });
});

describe("on the list", () => {
  const joined = async (address = "ada@example.com") => {
    calls.joinWaitlist.mockResolvedValue({ status: "accepted" });
    render(<FormSlot screen="waitlist" />);
    type("Your email", ` ${address} `);
    join();
    return screen.findByRole("heading", { level: 1, name: "You are on the list" });
  };

  it("says it is in, naming the address it will write to", async () => {
    await joined("oyin@example.com");
    expect(screen.getByText("We will write to oyin@example.com as soon as Nevo opens.")).toBeInTheDocument();
    expect(document.querySelector("[data-me-waitlist]")).toHaveAttribute("data-me-waitlist", "sent");
    expect(screen.queryByRole("button", { name: "Join the waitlist" })).toBeNull();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(wordmarks()).toHaveLength(1);
  });

  it("draws the navy circle with the cream check", async () => {
    await joined();
    const circle = document.querySelector("[data-me-waitlist] > span")!;
    expect(circle).toHaveClass("bg-nevo-navy", "rounded-full", "size-14");
    expect(circle.querySelector("path")).toHaveClass("stroke-nevo-cream");
  });

  it("moves focus to what it says, so a screen reader hears it", async () => {
    const heading = await joined();
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("goes Back to the page before when that page was ours", async () => {
    history(3);
    referrer(`${window.location.origin}/legal/privacy`);
    await joined();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.back).toHaveBeenCalledTimes(1);
    expect(calls.push).not.toHaveBeenCalled();
  });

  it("goes Back to the landing page when the visitor came from another site", async () => {
    history(3);
    referrer("https://t.co/");
    await joined();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.push).toHaveBeenCalledWith("/");
    expect(calls.back).not.toHaveBeenCalled();
  });

  it("goes Back to the landing page when the address was typed or pasted", async () => {
    history(1);
    referrer("");
    await joined();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(calls.push).toHaveBeenCalledWith("/");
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
    it(`marks and focuses ${what}, and sends nothing`, () => {
      render(<FormSlot screen="waitlist" />);
      type("Your email", value);
      const before = document.body.textContent;
      join();
      expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
      expect(field("Your email")).toHaveFocus();
      expect(field(NOTE)).not.toHaveAttribute("aria-invalid");
      expect(calls.joinWaitlist).not.toHaveBeenCalled();
      // The mark is the whole message: no line is written for it (ME-C1).
      expect(document.body.textContent).toBe(before);
    });
  }

  it("focuses it again on every press", () => {
    render(<FormSlot screen="waitlist" />);
    join();
    field(NOTE).focus();
    join();
    expect(field("Your email")).toHaveFocus();
  });

  it("takes the mark away as soon as the address changes", () => {
    render(<FormSlot screen="waitlist" />);
    join();
    type("Your email", "a");
    expect(field("Your email")).not.toHaveAttribute("aria-invalid");
  });
});

describe("a 422", () => {
  for (const [named, label] of [
    ["email", "Your email"],
    ["note", NOTE],
  ]) {
    it(`marks and focuses the field it names: ${named}`, async () => {
      calls.joinWaitlist.mockRejectedValue(refused(named));
      render(<FormSlot screen="waitlist" />);
      type("Your email", "ada@example.com");
      type(NOTE, "Physics");
      const before = document.body.textContent;
      join();
      await waitFor(() => expect(field(label)).toHaveAttribute("aria-invalid", "true"));
      await waitFor(() => expect(field(label)).toHaveFocus());
      for (const other of ["Your email", NOTE]) {
        if (other !== label) expect(field(other)).not.toHaveAttribute("aria-invalid");
      }
      expect(document.body.textContent).toBe(before);
      expect(calls.report).not.toHaveBeenCalled();
    });
  }

  it("takes the note's mark away as soon as the note changes, leaving the address's", async () => {
    calls.joinWaitlist.mockRejectedValue(refused("email", "note"));
    render(<FormSlot screen="waitlist" />);
    type("Your email", "ada@example.com");
    type(NOTE, "Physics");
    join();
    await waitFor(() => expect(field(NOTE)).toHaveAttribute("aria-invalid", "true"));
    type(NOTE, "Physics and chemistry");
    expect(field(NOTE)).not.toHaveAttribute("aria-invalid");
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
  });

  it("is board 28's error when it names no field drawn here - ours to fix, so reported", async () => {
    calls.joinWaitlist.mockRejectedValue(refused("who"));
    render(<FormSlot screen="waitlist" />);
    type("Your email", "ada@example.com");
    join();
    await screen.findByRole("heading", { name: "Something went wrong" });
    await waitFor(() => expect(calls.report).toHaveBeenCalledTimes(1));
  });
});

describe("a send that does not get through", () => {
  const fail = async (cause: unknown) => {
    calls.joinWaitlist.mockRejectedValueOnce(cause);
    render(<FormSlot screen="waitlist" />);
    type("Your email", "ada@example.com");
    type(NOTE, "Further maths");
    join();
    await screen.findByRole("heading", { name: "Something went wrong" });
  };

  it("is board 28's error, for the server, and reports it", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    expect(screen.queryByRole("heading", { name: "Join the waitlist" })).toBeNull();
    await waitFor(() => expect(calls.report).toHaveBeenCalledTimes(1));
  });

  it("is board 28's error, for the network", async () => {
    await fail(new TypeError("Failed to fetch"));
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("sends what was typed again on Try again", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    calls.joinWaitlist.mockResolvedValue({ status: "accepted" });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "You are on the list" });
    expect(calls.joinWaitlist).toHaveBeenCalledTimes(2);
    expect(calls.joinWaitlist.mock.calls[1]).toEqual(calls.joinWaitlist.mock.calls[0]);
  });

  it("returns to the form with the mark focused when Try again meets a 422", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    calls.joinWaitlist.mockRejectedValue(refused("email"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(field("Your email")).toHaveFocus());
    expect(field("Your email")).toHaveAttribute("aria-invalid", "true");
    expect(field(NOTE).value).toBe("Further maths");
  });

  it("goes back to the form with every word still in it", async () => {
    await fail(new ApiError(503, "Service Unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByRole("heading", { name: "Join the waitlist" })).toBeInTheDocument();
    expect(field("Your email").value).toBe("ada@example.com");
    expect(field(NOTE).value).toBe("Further maths");
    expect(calls.back).not.toHaveBeenCalled();
    expect(calls.push).not.toHaveBeenCalled();
  });
});

describe("waitlistBody", () => {
  it("is the address alone when there is no note", () => {
    expect(waitlistBody("ada@example.com", "")).toEqual({ email: "ada@example.com" });
    expect(waitlistBody("ada@example.com", "  \n ")).toEqual({ email: "ada@example.com" });
  });

  it("carries a note that says something, as written", () => {
    expect(waitlistBody("ada@example.com", " JAMB ")).toEqual({
      email: "ada@example.com",
      note: " JAMB ",
    });
  });
});

describe("cameFromOurSite", () => {
  const here = "https://nevolearning.com";

  it("is true only for a page of ours with somewhere to go back to", () => {
    expect(cameFromOurSite(`${here}/`, here, 2)).toBe(true);
    expect(cameFromOurSite(`${here}/legal/privacy`, here, 4)).toBe(true);
  });

  it("is false for another site, an empty or broken referrer, or a fresh tab", () => {
    expect(cameFromOurSite("https://t.co/abc", here, 3)).toBe(false);
    expect(cameFromOurSite("https://nevolearning.com.evil.test/", here, 3)).toBe(false);
    expect(cameFromOurSite("", here, 3)).toBe(false);
    expect(cameFromOurSite("not a url", here, 3)).toBe(false);
    expect(cameFromOurSite(`${here}/`, here, 1)).toBe(false);
  });
});
