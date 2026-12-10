import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LimitPanel, limitLine, limitPanelFor, type LimitPanelProps } from "./LimitPanel";
import { uploadRefusalOf, type UploadRefusal } from "@/lib/api/me/library";
import type { MeTiers } from "@/lib/api/me/tiers";

/**
 * FRAME 57's four panels, in the frame's approved words, filled from the
 * server's refusal. Bodies are the backend's own (`_upload_refusal` at
 * e074d67): a free learner on their third lesson, a Full learner on their
 * twenty-fifth, and an under-18 whose guardian has not agreed.
 */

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

const CONSENT: UploadRefusal = {
  code: "upload_consent_required",
  offer: "guardian_consent",
  guardianContact: "folake.adebayo@gmail.com",
};

const CONFIRMING: UploadRefusal = {
  code: "upload_allowance_exhausted",
  offer: "payment_confirming",
  paymentConfirming: { tier: "monthly_12" },
  usage: { used: 3, allowance: 3, resetsAt: "2027-02-28T23:00:00+00:00", tier: "free" },
};

/** `GET /me/tiers` (0cc6e3a): where the refusal's next tier gets its name. */
const TIERS: MeTiers = {
  tiers: [
    { key: "free", name: "Free", lessonsPerMonth: 3, history: "none" },
    { key: "monthly_12", name: "Standard", lessonsPerMonth: 12, priceNaira: 2499, history: "rolling", historyDays: 90 },
    { key: "monthly_25", name: "Full", lessonsPerMonth: 25, priceNaira: 6999, history: "all" },
  ],
  purchasable: true,
};

const panel = (props: LimitPanelProps) => render(<LimitPanel {...props} />);
const drawn = () => document.querySelector("[data-limit-panel]");

/** A viewer west of Lagos: a formatter that names no zone formats in theirs. */
const asViewerIn = (zone: string) => {
  const Real = Intl.DateTimeFormat;
  function Viewer(locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
    return new Real(locales, { timeZone: zone, ...options });
  }
  vi.stubGlobal("Intl", Object.create(Intl, { DateTimeFormat: { value: Viewer } }));
};
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("allowance used, lower tier", () => {
  it("says frame 57's words, with the reset day in Lagos and the next tier up", () => {
    // West of Lagos, so the viewer's own zone would print 28 February.
    asViewerIn("America/New_York");
    panel(limitPanelFor(FREE_USED, vi.fn(), TIERS)!);

    expect(drawn()!).toHaveTextContent(
      "You have used all 3 of your lessons for this month. They reset on 1 March. " +
        "If you need more before then, Standard gives you 12 lessons a month.",
    );
    expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
  });

  it("names Full as the next tier for a Standard learner", () => {
    panel({
      kind: "allowance",
      usage: { used: 12, allowance: 12, resetsAt: "2027-01-14T10:00:00+00:00", tier: "monthly_12" },
      upgradeTo: { tier: "monthly_25", lessonsPerMonth: 25, priceNaira: 6999 },
      next: "Full",
    });

    expect(drawn()!).toHaveTextContent(
      "You have used all 12 of your lessons for this month. They reset on 14 January. " +
        "If you need more before then, Full gives you 25 lessons a month.",
    );
  });

  it.each([
    ["no name", null, {}],
    ["an empty name", "", {}],
    ["a blank name", "   ", {}],
    ["no count for the next tier", "Standard", { lessonsPerMonth: undefined }],
  ])(
    "says the first two sentences and the way to the tiers, and never the third, for %s",
    (_, next, upgradeTo) => {
      const props = {
        kind: "allowance",
        usage: { used: 3, allowance: 3, resetsAt: "2027-02-28T23:00:00+00:00", tier: "free" },
        upgradeTo: { tier: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499, ...upgradeTo },
        next,
      } as LimitPanelProps;
      panel(props);

      expect(limitLine(props)).toBe("You have used all 3 of your lessons for this month. They reset on 1 March.");
      expect(drawn()!).toHaveTextContent("You have used all 3 of your lessons for this month. They reset on 1 March.");
      expect(drawn()!).not.toHaveTextContent(/If you need more|gives you|monthly_12|Standard/);
      expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
    },
  );

  it.each([
    ["an allowance", { allowance: undefined }],
    ["a whole allowance", { allowance: 2.5 }],
    ["a reset date it can read", { resetsAt: "soon" }],
  ])("is not drawn without %s to print, named tier or not", (_, usage) => {
    for (const next of ["Standard", null]) {
      const { unmount } = panel({
        kind: "allowance",
        usage: { ...FREE_USED.usage!, ...usage } as never,
        upgradeTo: { tier: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499 },
        next,
      });

      expect(drawn()).toBeNull();
      unmount();
    }
  });
});

/** The Hub, 10 Dec 16:46Z: the next tier is named by `GET /me/tiers`, the server's own name for the refusal's key. */
describe("the next tier's name, from the tiers read", () => {
  it("is the name the server gives that key", () => {
    const renamed = { ...TIERS, tiers: TIERS.tiers.map((t) => (t.key === "monthly_12" ? { ...t, name: "Plus" } : t)) };
    panel(limitPanelFor(FREE_USED, vi.fn(), renamed)!);

    expect(drawn()!).toHaveTextContent("If you need more before then, Plus gives you 12 lessons a month.");
    expect(drawn()!).not.toHaveTextContent("Standard");
  });

  it.each([
    ["the tiers could not be read", null],
    ["no tier has the refusal's key", { ...TIERS, tiers: TIERS.tiers.filter((t) => t.key !== "monthly_12") }],
    [
      "the server names no tier for it",
      { ...TIERS, tiers: TIERS.tiers.map((t) => (t.key === "monthly_12" ? { ...t, name: undefined } : t)) },
    ],
  ])(
    "draws the panel reduced where %s: two sentences and the way to the tiers, no bare key, no words of ours",
    (_, tiers) => {
      const props = limitPanelFor(FREE_USED, vi.fn(), tiers);
      expect(props).toEqual({ kind: "allowance", usage: FREE_USED.usage, upgradeTo: FREE_USED.upgradeTo, next: null });
      panel(props!);

      expect(drawn()!).toHaveTextContent("You have used all 3 of your lessons for this month. They reset on 1 March.");
      expect(drawn()!).not.toHaveTextContent(/If you need more|gives you|monthly_12|Standard/);
      expect(screen.getByRole("link", { name: "See the tiers" })).toHaveAttribute("href", "/me/tiers");
    },
  );

  it("asks for no name the panel does not say", () => {
    expect(limitPanelFor(FULL_USED, vi.fn(), null)).toEqual({ kind: "top", usage: FULL_USED.usage });
    expect(limitPanelFor(CONFIRMING, vi.fn(), null)).toEqual({ kind: "confirming" });
  });
});

describe("allowance used, top tier", () => {
  it("routes to a conversation, not a fourth price", () => {
    panel(limitPanelFor(FULL_USED, vi.fn())!);

    expect(drawn()!).toHaveTextContent(
      "You have used all 25 of your lessons for this month. They reset on 1 March. " +
        "If you need more than 25 a month, tell us what you are working on and we will find a way.",
    );
    expect(screen.getByRole("link", { name: "Get in touch" })).toHaveAttribute("href", "/me/enquiry");
    expect(screen.queryByText(/₦/)).not.toBeInTheDocument();
  });

  it("is not drawn over a reset date it cannot read", () => {
    panel({ kind: "top", usage: { used: 25, allowance: 25, resetsAt: "soon", tier: "monthly_25" } });

    expect(drawn()).toBeNull();
  });

  it("is not drawn without an allowance to print", () => {
    panel({
      kind: "top",
      usage: { used: 25, resetsAt: "2027-02-28T23:00:00+00:00", tier: "monthly_25" } as never,
    });

    expect(drawn()).toBeNull();
  });
});

describe("consent outstanding at upload", () => {
  it("names where the page went, and sends it again from here", () => {
    const resend = vi.fn();
    panel(limitPanelFor(CONSENT, resend)!);

    expect(drawn()!).toHaveTextContent(
      "Uploading opens once your guardian agrees. We sent folake.adebayo@gmail.com a page " +
        "to read, and you can send it again from here.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));
    expect(resend).toHaveBeenCalledTimes(1);
  });

  it("is pressable, never disabled", () => {
    panel(limitPanelFor(CONSENT, vi.fn())!);

    expect(screen.getByRole("button", { name: "Send it again" })).toBeEnabled();
  });
});

describe("progress locked", () => {
  it("says what Nevo is following and what the tier shows, at the server's price", () => {
    panel({ kind: "progress", priceNaira: 2499, historyDays: 90 });

    expect(drawn()!).toHaveTextContent(
      "Nevo is already following how your mastery is building across every concept you have " +
        "worked on, and bringing concepts back when they are ready. The ₦2,499 tier shows you " +
        "the picture: which of the three levels you have reached on each concept, and how it " +
        "has moved over the last 90 days.",
    );
    expect(screen.getByRole("link", { name: "See what's included" })).toHaveAttribute("href", "/me/tiers");
    expect(drawn()!.className).toMatch(/max-w-\[520px\]/);
  });

  it("never rounds a price", () => {
    panel({ kind: "progress", priceNaira: 2499, historyDays: 90 });

    expect(drawn()!).not.toHaveTextContent("₦2,500");
    expect(drawn()!).not.toHaveTextContent("₦2.5k");
  });

  it("counts the days of history the server sends for that tier (ME-K29)", () => {
    panel({ kind: "progress", priceNaira: 2499, historyDays: 60 });

    expect(drawn()!).toHaveTextContent("and how it has moved over the last 60 days.");
    expect(drawn()!).not.toHaveTextContent("90");
  });

  it.each([
    ["no count", undefined],
    ["a count that is not whole", 89.5],
    ["a single day", 1],
  ])("is not drawn with %s of history", (_, historyDays) => {
    panel({ kind: "progress", priceNaira: 2499, historyDays: historyDays as number });

    expect(drawn()).toBeNull();
  });
});

describe("out of lessons while a payment confirms (M15)", () => {
  it("says frame 56's heading and body, and goes back to the lessons", () => {
    panel(limitPanelFor(CONFIRMING, vi.fn())!);

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Your payment is still being confirmed",
    );
    expect(drawn()!).toHaveTextContent(
      "We have not had confirmation of your payment yet. This can take longer when the money " +
        "comes by bank transfer. You do not need to pay again. Your lessons unlock as soon as " +
        "the payment is confirmed.",
    );
    expect(screen.getByRole("link", { name: "Back to my lessons" })).toHaveAttribute(
      "href",
      "/me/lessons",
    );
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("invites no second payment and names no number", () => {
    panel(limitPanelFor(CONFIRMING, vi.fn())!);

    expect(screen.queryByRole("link", { name: /tiers|buy|choose/i })).not.toBeInTheDocument();
    expect(drawn()!.textContent).not.toMatch(/\d|₦/);
  });

  it("is drawn with no usage on the refusal - it needs none", () => {
    const bare = { ...CONFIRMING, usage: undefined } as UploadRefusal;
    expect(limitPanelFor(bare, vi.fn())?.kind).toBe("confirming");
  });

  it("is the only panel with a heading", () => {
    panel(limitPanelFor(FREE_USED, vi.fn(), TIERS)!);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});

describe("which panel a refusal draws", () => {
  it("branches on the code and the offer, never the status", () => {
    const resend = vi.fn();
    expect(limitPanelFor(FREE_USED, resend, TIERS)?.kind).toBe("allowance");
    expect(limitPanelFor(FULL_USED, resend)?.kind).toBe("top");
    expect(limitPanelFor(CONSENT, resend)?.kind).toBe("consent");
  });

  it("draws the confirming panel while a payment is still confirming (M15)", () => {
    expect(limitPanelFor(CONFIRMING, vi.fn())?.kind).toBe("confirming");
  });

  it("draws nothing for a consent refusal with nobody named - 'We sent  a page' is untrue", () => {
    expect(
      limitPanelFor({ code: "upload_consent_required", offer: "guardian_consent" }, vi.fn()),
    ).toBeNull();
  });

  it("reads the refusal out of an API error's nested detail, and nothing else", () => {
    expect(uploadRefusalOf({ detail: CONSENT })).toEqual(CONSENT);
    expect(uploadRefusalOf({ detail: { code: "school_account_required" } })).toBeNull();
    expect(uploadRefusalOf({ detail: "Not Found" })).toBeNull();
    expect(uploadRefusalOf(null)).toBeNull();
  });
});
