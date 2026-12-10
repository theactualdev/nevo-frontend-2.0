import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { UploadRefusal } from "@/lib/api/me/library";
import type { MeTiers } from "@/lib/api/me/tiers";
import type { MeUploadState } from "./useMeUpload";
import type { MeUploadWords } from "./uploadWords";

/**
 * /me's upload screen in Lydia's fallback (M10, 8 Dec). The mechanics are
 * `useMeUpload`'s and tested there; it is stubbed here to stand the screen in
 * each of its states.
 *
 * Most tests use test words (capitals, no digits) swapped in over the real
 * slots, so each slot's absence can be proved; "Lydia's words" pins the real
 * ones, and HELD - every slot null - pins the hold.
 */

const hook = vi.hoisted(() => ({
  state: { kind: "idle" } as MeUploadState,
  send: vi.fn(),
  resume: vi.fn(),
  reset: vi.fn(),
}));
vi.mock("./useMeUpload", () => ({
  useMeUpload: () => ({
    state: hook.state,
    send: hook.send,
    resume: hook.resume,
    reset: hook.reset,
  }),
}));

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn() }),
}));

const account = vi.hoisted(() => ({ resend: vi.fn() }));
vi.mock("@/lib/api/me/account", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/account")>();
  return { ...actual, resendGuardianInvite: account.resend };
});

const words = vi.hoisted(() => ({ ruled: null as MeUploadWords | null }));
vi.mock("./uploadWords", async (importOriginal) => {
  const real = await importOriginal<typeof import("./uploadWords")>();
  return {
    ...real,
    get ME_UPLOAD_WORDS() {
      return words.ruled ?? real.ME_UPLOAD_WORDS;
    },
  };
});

/** The next tier's name is the server's, from `GET /me/tiers` (the Hub, 10 Dec 16:46Z). */
const read = vi.hoisted(() => ({ tiers: vi.fn() }));
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers: read.tiers } };
});
const TIERS: MeTiers = {
  tiers: [
    { key: "free", name: "Free", lessonsPerMonth: 3, history: "none" },
    { key: "monthly_12", name: "Standard", lessonsPerMonth: 12, priceNaira: 2499, history: "rolling", historyDays: 90 },
    { key: "monthly_25", name: "Full", lessonsPerMonth: 25, priceNaira: 6999, history: "all" },
  ],
  purchasable: true,
};

import { ME_UPLOAD_ACCEPT, ME_UPLOAD_SUBJECT_MAX, MeUpload } from "./MeUpload";

/** A line for every stage the server sends. */
const STAGES = {
  receiving_file: "RECEIVING",
  reading_document: "READING",
  finding_sections: "FINDING",
  preparing_adaptations: "ADAPTING",
  ready_to_assign: "READY STAGE",
};

/** Every slot worded. */
const ALL: MeUploadWords = {
  entry: "ENTRY",
  heading: "HEADING",
  choose: "CHOOSE",
  types: "TYPES",
  subject: "SUBJECT",
  send: "SEND",
  preparing: "PREPARING",
  stages: STAGES,
  ready: "READY",
  resumed: "RESUMED",
  card: "CARD",
  couldNotPrepare: "COULD NOT",
  unreachable: "UNREACHABLE",
  askAgain: "ASK AGAIN",
  again: "AGAIN",
};

/** Only what the flow needs; every slot it can go without left null. */
const FLOW: MeUploadWords = {
  entry: "ENTRY",
  heading: null,
  choose: "CHOOSE",
  types: null,
  subject: null,
  send: "SEND",
  preparing: null,
  stages: STAGES,
  ready: "READY",
  resumed: null,
  card: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

/** The hold: every slot null. */
const HELD: MeUploadWords = {
  ...FLOW,
  entry: null,
  choose: null,
  send: null,
  stages: {},
  ready: null,
};

const CONSENT: UploadRefusal = {
  code: "upload_consent_required",
  offer: "guardian_consent",
  guardianContact: "folake.adebayo@gmail.com",
};
const FREE_USED: UploadRefusal = {
  code: "upload_allowance_exhausted",
  offer: "upgrade",
  upgradeTo: { tier: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499 },
  usage: { used: 3, allowance: 3, resetsAt: "2027-02-28T23:00:00+00:00", tier: "free" },
};
const FULL_USED: UploadRefusal = {
  code: "upload_allowance_exhausted",
  offer: "contact",
  usage: { used: 25, allowance: 25, resetsAt: "2027-02-28T23:00:00+00:00", tier: "monthly_25" },
};
const CONFIRMING: UploadRefusal = {
  code: "upload_allowance_exhausted",
  offer: "payment_confirming",
  paymentConfirming: { tier: "monthly_12" },
  usage: { used: 3, allowance: 3, resetsAt: "2027-02-28T23:00:00+00:00", tier: "free" },
};

const EVERY_STATE: MeUploadState[] = [
  { kind: "idle" },
  { kind: "sending" },
  { kind: "preparing", uploadId: "u-1", stage: "reading_document", reused: false, resumed: false },
  { kind: "opening", uploadId: "u-1" },
  { kind: "prepared", lessonId: "lesson-1" },
  { kind: "could-not-prepare" },
  { kind: "refused", refusal: CONSENT },
  { kind: "refused", refusal: FREE_USED },
  { kind: "unreachable", canResume: true },
  { kind: "unreachable", canResume: false },
  { kind: "unshown", why: "cancelled" },
];

const at = (state: MeUploadState, with_: MeUploadWords | null = ALL) => {
  hook.state = state;
  words.ruled = with_;
  return render(<MeUpload />);
};
const screenOf = () => document.querySelector("[data-me-upload]") as HTMLElement;
const picker = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const choose = (name = "osmosis.pdf") => {
  const file = new File(["notes"], name, { type: "application/pdf" });
  fireEvent.change(picker(), { target: { files: [file] } });
  return file;
};
/** Every button and link on the screen says something. */
const noBlankControls = () => {
  for (const control of document.querySelectorAll("button, a")) {
    expect(control.textContent?.trim()).not.toBe("");
  }
};

beforeEach(() => {
  read.tiers.mockReset().mockResolvedValue(TIERS);
});

afterEach(() => {
  nav.replace.mockReset();
  hook.state = { kind: "idle" };
  hook.send.mockReset();
  hook.resume.mockReset();
  hook.reset.mockReset();
  account.resend.mockReset();
  words.ruled = null;
});

describe("while the words are held", () => {
  it.each(EVERY_STATE.map((s) => [s.kind, s] as const))(
    "draws nothing at all: %s",
    (_, state) => {
      const { container } = at(state, HELD);

      expect(container).toBeEmptyDOMElement();
    },
  );
});

describe("choosing a file", () => {
  it("is the file control, named by its label, taking only the types the server reads", () => {
    at({ kind: "idle" });

    expect(screen.getByLabelText("CHOOSE")).toBe(picker());
    expect(picker()).toHaveAttribute("accept", ".pdf,.docx,.pptx,.txt,.md");
    expect(ME_UPLOAD_ACCEPT).not.toMatch(/\.doc,|\.ppt,|\.doc$|\.ppt$/);
    expect(screen.getByRole("heading", { level: 1, name: "HEADING" })).toBeInTheDocument();
    expect(screen.getByText("TYPES")).toBeInTheDocument();
  });

  it("draws its near-black words at the 6 Dec contrast floor, 0.68 or above", () => {
    at({ kind: "idle" });
    choose();
    // Base ink only: the shared field's placeholder: variant paints nothing here, no placeholder is set.
    const alphas = [...screenOf().querySelectorAll("*")].flatMap((el) =>
      [...String(el.className).matchAll(/(?<![\w:/-])text-nevo-near-black\/(\d+)/g)].map((m) => Number(m[1])),
    );

    expect(screen.getByText("TYPES")).toHaveClass("text-nevo-near-black/68");
    expect(alphas.length).toBeGreaterThan(1);
    for (const alpha of alphas) expect(alpha).toBeGreaterThanOrEqual(68);
  });

  it("names the chosen file by its own name", () => {
    at({ kind: "idle" });
    choose("my notes.docx");

    expect(document.querySelector("[data-me-upload-file]")).toHaveTextContent("my notes.docx");
  });

  it("sends the chosen file with the subject typed", () => {
    at({ kind: "idle" });
    const file = choose();
    fireEvent.change(screen.getByLabelText("SUBJECT"), { target: { value: "Biology" } });
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));

    expect(hook.send).toHaveBeenCalledWith(file, "Biology");
  });

  it("holds a subject to the server's own limit", () => {
    at({ kind: "idle" });

    expect(screen.getByLabelText("SUBJECT")).toHaveAttribute("maxLength", String(ME_UPLOAD_SUBJECT_MAX));
    expect(ME_UPLOAD_SUBJECT_MAX).toBe(120);
  });

  it("with no file chosen, marks the file control and moves to it, saying nothing", () => {
    at({ kind: "idle" });
    const before = screenOf().textContent;
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));

    expect(hook.send).not.toHaveBeenCalled();
    expect(picker()).toHaveAttribute("aria-invalid", "true");
    expect(picker()).toHaveFocus();
    expect(screenOf().textContent).toBe(before);
  });

  it("moves to the file control again on a second empty Send", () => {
    at({ kind: "idle" });
    const send = screen.getByRole("button", { name: "SEND" });
    fireEvent.click(send);
    send.focus();
    fireEvent.click(send);

    expect(picker()).toHaveFocus();
  });

  it("clears the mark once a file is chosen", () => {
    at({ kind: "idle" });
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));
    choose();

    expect(picker()).not.toHaveAttribute("aria-invalid");
  });

  it("draws no subject field, and sends no subject, while the field is unworded", () => {
    at({ kind: "idle" }, FLOW);
    // Nor an empty line where the types line would be.
    expect(screenOf().querySelector("p")).toBeNull();
    const file = choose();
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(hook.send).toHaveBeenCalledWith(file, undefined);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    noBlankControls();
  });
});

describe("while it is prepared", () => {
  it.each([
    ["receiving_file", "RECEIVING"],
    ["reading_document", "READING"],
    ["finding_sections", "FINDING"],
    ["preparing_adaptations", "ADAPTING"],
    ["ready_to_assign", "READY STAGE"],
  ] as const)("says the stage's own line: %s", (stage, line) => {
    at({ kind: "preparing", uploadId: "u-1", stage, reused: false, resumed: false });

    expect(document.querySelector("[aria-live]")!.textContent).toBe(line);
  });

  it.each([
    ["the file still on its way", { kind: "sending" }, "RECEIVING"],
    ["an upload with no stage yet - the server's first", { kind: "preparing", uploadId: "u-1", stage: null, reused: true, resumed: false }, "RECEIVING"],
    ["the lesson being opened", { kind: "opening", uploadId: "u-1" }, "READY"],
  ] as [string, MeUploadState, string][])("says %s's line", (_, state, line) => {
    at(state);

    expect(document.querySelector("[aria-live]")!.textContent).toBe(line);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(picker()).toBeNull();
  });

  it("says the catch-all for a stage with no line of its own, and nothing without one", () => {
    const { unmount } = at(
      { kind: "preparing", uploadId: "u-1", stage: "structure", reused: false, resumed: false },
    );
    expect(document.querySelector("[aria-live]")!.textContent).toBe("PREPARING");
    unmount();

    at({ kind: "preparing", uploadId: "u-1", stage: "structure", reused: false, resumed: false }, FLOW);
    expect(document.querySelector("[aria-live]")).toBeEmptyDOMElement();
  });

  it("says the resumed line, in place of the stage's, on coming back to an upload", () => {
    at({ kind: "preparing", uploadId: "u-1", stage: "reading_document", reused: false, resumed: true });

    expect(document.querySelector("[aria-live]")!.textContent).toBe("RESUMED");
  });

  it("says the stage's line on coming back while the resumed line is unworded", () => {
    at({ kind: "preparing", uploadId: "u-1", stage: "reading_document", reused: false, resumed: true }, FLOW);

    expect(document.querySelector("[aria-live]")!.textContent).toBe("READING");
  });

  it("is announced: the line sits in a region that is always on the page", () => {
    const { rerender } = at({ kind: "idle" });
    const region = document.querySelector("[aria-live]");
    hook.state = { kind: "sending" };
    rerender(<MeUpload />);

    expect(document.querySelector("[aria-live]")).toBe(region);
    expect(region).toHaveTextContent("RECEIVING");
  });

  it("catches focus when Send leaves with the form, rather than drop it to the page", () => {
    const { rerender } = at({ kind: "idle" });
    choose();
    (document.activeElement as HTMLElement | null)?.blur();
    hook.state = { kind: "sending" };
    rerender(<MeUpload />);

    expect(document.querySelector("[aria-live]")).toHaveFocus();
  });

  it("leaves focus where it is when it is somewhere else", () => {
    const elsewhere = document.createElement("button");
    document.body.appendChild(elsewhere);
    const { rerender } = at({ kind: "idle" });
    elsewhere.focus();
    hook.state = { kind: "sending" };
    rerender(<MeUpload />);

    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });

  it("does not take focus when the screen first draws", () => {
    at({ kind: "preparing", uploadId: "u-1", stage: null, reused: false, resumed: false });

    expect(document.body).toHaveFocus();
  });
});

describe("prepared", () => {
  it("goes straight into the lesson in the player, in place of this screen, on the ready line", () => {
    at({ kind: "prepared", lessonId: "lesson 1" });

    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith("/me/lessons/lesson%201");
    expect(document.querySelector("[aria-live]")!.textContent).toBe("READY");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("goes nowhere until the lesson is prepared", () => {
    const { rerender } = at({ kind: "opening", uploadId: "u-1" });
    expect(nav.replace).not.toHaveBeenCalled();

    hook.state = { kind: "prepared", lessonId: "lesson-1" };
    rerender(<MeUpload />);
    expect(nav.replace).toHaveBeenCalledWith("/me/lessons/lesson-1");
  });

  it("goes nowhere while the words are held", () => {
    at({ kind: "prepared", lessonId: "lesson-1" }, HELD);

    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("refused", () => {
  it("routes a consent refusal into frame 57's consent panel", () => {
    at({ kind: "refused", refusal: CONSENT });

    expect(document.querySelector('[data-limit-panel="consent"]')).toHaveTextContent(
      "We sent folake.adebayo@gmail.com a page to read",
    );
  });

  it("sends the guardian's link again from the panel, once while one is on its way", async () => {
    let settle: () => void = () => {};
    account.resend.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)));
    at({ kind: "refused", refusal: CONSENT });
    const again = screen.getByRole("button", { name: "Send it again" });
    fireEvent.click(again);
    fireEvent.click(again);

    expect(account.resend).toHaveBeenCalledTimes(1);

    await act(async () => settle());
    fireEvent.click(again);
    expect(account.resend).toHaveBeenCalledTimes(2);
  });

  it("lets a resend that fails be pressed again, saying nothing either way", async () => {
    let fail: (e: Error) => void = () => {};
    account.resend.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    at({ kind: "refused", refusal: CONSENT });
    const before = screenOf().textContent;
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));
    await act(async () => fail(new Error("offline")));
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));

    expect(account.resend).toHaveBeenCalledTimes(2);
    expect(screenOf().textContent).toBe(before);
  });

  it("routes a used allowance into frame 57's panel: to the tiers below the top", async () => {
    at({ kind: "refused", refusal: FREE_USED });

    expect(await screen.findByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
    expect(document.querySelector('[data-limit-panel="allowance"]')).toBeInTheDocument();
  });

  it("names the next tier as GET /me/tiers names the refusal's key, read once", async () => {
    read.tiers.mockResolvedValue({
      ...TIERS,
      tiers: TIERS.tiers.map((t) => (t.key === "monthly_12" ? { ...t, name: "Plus" } : t)),
    });
    at({ kind: "refused", refusal: FREE_USED });

    await screen.findByRole("link", { name: "See the tiers" });
    expect(screenOf()).toHaveTextContent("If you need more before then, Plus gives you 12 lessons a month.");
    expect(screenOf()).not.toHaveTextContent("Standard");
    expect(read.tiers).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the tiers cannot be read", () => read.tiers.mockRejectedValue(new ApiError(503, "HTTP 503"))],
    [
      "no tier has the refusal's key",
      () => read.tiers.mockResolvedValue({ ...TIERS, tiers: TIERS.tiers.filter((t) => t.key !== "monthly_12") }),
    ],
  ])(
    "draws the panel reduced where %s: two sentences and the way to the tiers, naming no tier (the Hub, 18:05Z)",
    async (_, arrange) => {
      arrange();
      at({ kind: "refused", refusal: FREE_USED });

      expect(await screen.findByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
      expect(read.tiers).toHaveBeenCalledTimes(1);
      expect(document.querySelector('[data-limit-panel="allowance"]')).toHaveTextContent(
        "You have used all 3 of your lessons for this month. They reset on 1 March.",
      );
      expect(screenOf()).not.toHaveTextContent(/If you need more|monthly_12|Standard|lessons a month/);
    },
  );

  it("reads no tiers for a panel that names none, whatever else the refusal carries", () => {
    // The offer decides: a top-tier or confirming refusal that also carried an
    // upgradeTo still names no tier.
    const stray = { upgradeTo: FREE_USED.upgradeTo };
    for (const refusal of [CONSENT, FULL_USED, CONFIRMING, { ...FULL_USED, ...stray }, { ...CONFIRMING, ...stray }]) {
      const { unmount } = at({ kind: "refused", refusal });
      unmount();
    }

    expect(read.tiers).not.toHaveBeenCalled();
  });

  it("and to getting in touch on the top tier", () => {
    at({ kind: "refused", refusal: FULL_USED });

    expect(document.querySelector('[data-limit-panel="top"]')).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get in touch" })).toHaveAttribute("href", "/me/enquiry");
  });

  it("and, out of lessons while a payment confirms, back to the lessons (M15)", () => {
    at({ kind: "refused", refusal: CONFIRMING });

    expect(document.querySelector('[data-limit-panel="confirming"]')).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to my lessons" })).toHaveAttribute("href", "/me/lessons");
    expect(screen.queryByRole("link", { name: "See the tiers" })).not.toBeInTheDocument();
  });

  it.each([
    ["a consent refusal with nobody named", { code: "upload_consent_required", offer: "guardian_consent" } as UploadRefusal],
  ])("draws nothing for %s", (_, refusal) => {
    at({ kind: "refused", refusal });

    expect(document.querySelector("[aria-live]")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("when it goes wrong", () => {
  /** Stand the screen at a failure with a file chosen and sent from it. */
  const failedWith = (state: MeUploadState, with_: MeUploadWords = ALL) => {
    const { rerender } = at({ kind: "idle" }, with_);
    const file = choose();
    fireEvent.change(screen.getByLabelText("SUBJECT"), { target: { value: "Biology" } });
    hook.state = state;
    rerender(<MeUpload />);
    hook.send.mockClear();
    return { file, rerender };
  };
  const buttons = () => screen.queryAllByRole("button").map((b) => b.textContent);

  it("could not be prepared: the line, the same file again as the navy action, and another file", () => {
    const { file } = failedWith({ kind: "could-not-prepare" });

    expect(screenOf()).toHaveTextContent("COULD NOT");
    expect(buttons()).toEqual(["ASK AGAIN", "AGAIN"]);
    expect(screen.getByRole("button", { name: "ASK AGAIN" })).toHaveClass("bg-nevo-navy");
    expect(screen.getByRole("button", { name: "AGAIN" })).not.toHaveClass("bg-nevo-navy");
    fireEvent.click(screen.getByRole("button", { name: "ASK AGAIN" }));

    expect(hook.send).toHaveBeenCalledWith(file, "Biology");
    expect(hook.reset).not.toHaveBeenCalled();
  });

  it("could not be prepared with no file in hand - picked back up: only another file", () => {
    at({ kind: "could-not-prepare" });

    expect(buttons()).toEqual(["AGAIN"]);
  });

  it("another file: back to the control with nothing chosen", () => {
    const { rerender } = failedWith({ kind: "could-not-prepare" });
    fireEvent.click(screen.getByRole("button", { name: "AGAIN" }));
    expect(hook.reset).toHaveBeenCalledTimes(1);

    hook.state = { kind: "idle" };
    rerender(<MeUpload />);
    expect(document.querySelector("[data-me-upload-file]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));
    expect(hook.send).not.toHaveBeenCalled();
    expect(picker()).toHaveAttribute("aria-invalid", "true");
  });

  it("could not reach Nevo with an upload to ask about: asks again about the same one, never sends it twice", () => {
    failedWith({ kind: "unreachable", canResume: true });
    fireEvent.click(screen.getByRole("button", { name: "ASK AGAIN" }));

    expect(screenOf()).toHaveTextContent("UNREACHABLE");
    expect(hook.resume).toHaveBeenCalledTimes(1);
    expect(hook.send).not.toHaveBeenCalled();
    expect(hook.reset).not.toHaveBeenCalled();
  });

  it("could not reach Nevo before an upload existed: sends the same file again", () => {
    const { file } = failedWith({ kind: "unreachable", canResume: false });
    fireEvent.click(screen.getByRole("button", { name: "ASK AGAIN" }));

    expect(hook.send).toHaveBeenCalledWith(file, "Biology");
    expect(hook.resume).not.toHaveBeenCalled();
  });

  it("could not reach Nevo, an upload to ask about and no file in hand: still asks about it", () => {
    at({ kind: "unreachable", canResume: true });

    expect(buttons()).toEqual(["ASK AGAIN", "AGAIN"]);
  });

  it("keeps the chosen file through the way back", () => {
    const { rerender } = at({ kind: "idle" });
    const file = choose();
    hook.state = { kind: "could-not-prepare" };
    rerender(<MeUpload />);
    hook.state = { kind: "idle" };
    rerender(<MeUpload />);
    fireEvent.click(screen.getByRole("button", { name: "SEND" }));

    expect(hook.send).toHaveBeenCalledWith(file, "");
  });

  it.each([
    { kind: "could-not-prepare" },
    { kind: "unreachable", canResume: true },
    { kind: "unreachable", canResume: false },
  ] as MeUploadState[])("draws nothing for $kind while its words are unworded", (state) => {
    at(state, FLOW);

    expect(document.querySelector("[aria-live]")).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("draws the line alone, with no blank button, while the way on is unworded", () => {
    at({ kind: "could-not-prepare" }, { ...ALL, again: null, askAgain: null });

    expect(screenOf()).toHaveTextContent("COULD NOT");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("draws the way on alone, with no empty line, while the line is unworded", () => {
    at({ kind: "could-not-prepare" }, { ...ALL, couldNotPrepare: null });

    expect(screen.getByRole("button", { name: "AGAIN" })).toBeInTheDocument();
    expect(document.querySelector("[aria-live] p")).toBeNull();
  });

  it("draws nothing for an ending no screen draws yet", () => {
    at({ kind: "unshown", why: "unknown-refusal" });

    expect(document.querySelector("[aria-live]")).toBeEmptyDOMElement();
  });
});

describe("numbers", () => {
  it.each(
    EVERY_STATE.filter((s) => s.kind !== "refused").map((s) => [s.kind, s] as const),
  )("none on the screen of its own: %s", (_, state) => {
    at(state);
    if (state.kind === "idle") choose("notes.pdf");

    expect(screenOf().textContent).not.toMatch(/\d/);
    expect(screenOf().textContent).not.toMatch(/MB/);
  });
});
