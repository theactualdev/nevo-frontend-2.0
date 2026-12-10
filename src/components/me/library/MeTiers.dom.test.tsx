import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import type { MeTier } from "@/lib/api/me/tiers";

const reads = vi.hoisted(() => ({
  tiers: vi.fn(),
  subscription: vi.fn(),
  consent: vi.fn(),
  resend: vi.fn(),
}));
vi.mock("@/lib/api/me/tiers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/tiers")>();
  return { ...actual, meTiersApi: { tiers: reads.tiers } };
});
vi.mock("@/lib/api/me/billing", () => ({ meBillingApi: { subscription: reads.subscription } }));
vi.mock("@/lib/api/me/account", () => ({
  meAccountApi: { consent: reads.consent },
  resendGuardianInvite: reads.resend,
}));

import { MeTiers, checkoutHref, tierCard } from "./MeTiers";

/**
 * Frame 54 against `GET /me/tiers` (0cc6e3a), `GET /me/subscription` and
 * `GET /me/consent`. The server's three tiers are the fixture: Free, 3 a
 * month, no history; Standard at ₦2,499, 90 days of it, the one the pricing
 * is built to sell; Full at ₦6,999, all of it. The free tier comes with no
 * price at all (`response_model_exclude_none`).
 */

const FREE: MeTier = { key: "free", name: "Free", lessonsPerMonth: 3, currency: "NGN", history: "none" };
const TWELVE: MeTier = {
  key: "monthly_12",
  name: "Standard",
  lessonsPerMonth: 12,
  priceNaira: 2499,
  currency: "NGN",
  recommended: true,
  history: "rolling",
  historyDays: 90,
};
const TWENTY_FIVE: MeTier = {
  key: "monthly_25",
  name: "Full",
  lessonsPerMonth: 25,
  priceNaira: 6999,
  currency: "NGN",
  history: "all",
};
const TIERS = { tiers: [FREE, TWELVE, TWENTY_FIVE], purchasable: true, aboveTopTier: "contact" };

const ADULT = { required: false, state: "not_required", blocked: [], actions: [] };
const WAITING = {
  required: true,
  state: "outstanding",
  guardianContact: "parent@example.com",
  blocked: ["upload"],
  actions: ["resend_invite", "change_contact"],
};

const page = () => document.querySelector("[data-me-tiers]") as HTMLElement;
const card = (key: string) => document.querySelector(`[data-tier="${key}"]`) as HTMLElement;

const open = async ({
  tiers = TIERS as unknown,
  tier = "free",
  consent = ADULT as unknown,
}: { tiers?: unknown; tier?: string; consent?: unknown } = {}) => {
  reads.tiers.mockReturnValue(tiers instanceof Error ? Promise.reject(tiers) : Promise.resolve(tiers));
  reads.subscription.mockResolvedValue({ tier, autoRenews: false });
  reads.consent.mockReturnValue(
    consent instanceof Error ? Promise.reject(consent) : Promise.resolve(consent),
  );
  render(<MeTiers />);
  await waitFor(() => expect(page().dataset.meTiers).not.toBe("reading"));
};

beforeEach(() => {
  reads.tiers.mockReset();
  reads.subscription.mockReset();
  reads.consent.mockReset();
  reads.resend.mockReset().mockResolvedValue({});
});

describe("the three tiers, on the free one", () => {
  it("draws the frame's heading and line, and each card from the server's numbers", async () => {
    await open();

    expect(page().dataset.meTiers).toBe("ready");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How many lessons a month?");
    expect(page()).toHaveTextContent(
      "You can change this whenever you like, and nothing renews on its own.",
    );

    expect(card("free")).toHaveTextContent("Free");
    expect(card("free")).toHaveTextContent("No card needed.");
    expect(card("free")).toHaveTextContent("3lessons a month");

    expect(card("monthly_12")).toHaveTextContent("Standard");
    expect(card("monthly_12")).toHaveTextContent("₦2,499a month");
    expect(card("monthly_12")).toHaveTextContent("12lessons a month");

    expect(card("monthly_25")).toHaveTextContent("Full");
    expect(card("monthly_25")).toHaveTextContent("₦6,999a month");
    expect(card("monthly_25")).toHaveTextContent("25lessons a month");
  });

  it("carries the frame's description on each card, verbatim", async () => {
    await open();

    expect(card("free")).toHaveTextContent(
      "Three lessons a month, so you can see how Nevo teaches you. Your mastery is tracked from your first lesson, and Standard shows it to you.",
    );
    expect(card("monthly_12")).toHaveTextContent(
      "Twelve lessons a month, and your progress across every concept you have worked on. Ninety days of history, so you can see how a subject has moved.",
    );
    expect(card("monthly_25")).toHaveTextContent(
      "Twenty five lessons a month, and everything you have ever studied. Your whole history, with nothing dropping off.",
    );
  });

  it("marks the card the learner is on with the card itself: 'You are on this one', no badge", async () => {
    await open();

    expect(card("free").dataset.held).toBe("true");
    expect(card("monthly_12").dataset.held).toBeUndefined();
    // The navy border and the elevated fill are the mark.
    expect(card("free")).toHaveClass("border-nevo-navy", "bg-nevo-cream-elevated");
    expect(card("monthly_12")).not.toHaveClass("border-nevo-navy", "bg-nevo-cream-elevated");
    expect(within(card("free")).getByRole("button", { name: "You are on this one" })).toBeEnabled();
    expect(page()).not.toHaveTextContent(/current/i);
  });

  it("offers each paid tier at checkout, by the server's key", async () => {
    await open();

    expect(within(card("monthly_12")).getByRole("link", { name: "Choose Standard" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
    expect(within(card("monthly_25")).getByRole("link", { name: "Choose Full" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_25",
    );
  });

  it("draws the More card to the enquiry, the foot line, and the way back to Your plan", async () => {
    await open();

    expect(page()).toHaveTextContent(
      "More than twenty five lessons a month, or a group, a centre or a school.",
    );
    expect(page()).toHaveTextContent("Tell us what you are working on and we will find a way.");
    expect(screen.getByRole("link", { name: "Get in touch" })).toHaveAttribute("href", "/me/enquiry");
    expect(page()).toHaveTextContent("Lessons are counted per month and do not roll over.");
    expect(screen.getByRole("link", { name: "Your plan" })).toHaveAttribute("href", "/me/plan");
  });

  it("has no renewal control of any kind", async () => {
    await open();

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(page()).not.toHaveTextContent(/auto-renew|renew automatically|saved card/i);
  });
});

describe("on a paid month", () => {
  it("marks Standard, offers Full, and gives the Free card no button - there is nothing to buy", async () => {
    await open({ tier: "monthly_12" });

    expect(card("monthly_12").dataset.held).toBe("true");
    expect(within(card("monthly_12")).getByRole("button", { name: "You are on this one" })).toBeInTheDocument();
    expect(within(card("monthly_25")).getByRole("link", { name: "Choose Full" })).toBeInTheDocument();
    expect(within(card("free")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(card("free")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("on the top tier, offers Standard still", async () => {
    await open({ tier: "monthly_25" });

    expect(within(card("monthly_25")).getByRole("button", { name: "You are on this one" })).toBeInTheDocument();
    expect(within(card("monthly_12")).getByRole("link", { name: "Choose Standard" })).toBeInTheDocument();
  });
});

/** What checkout would refuse is not offered; Lydia's words stand in (M13, 8 Dec). */
describe("when checkout would refuse", () => {
  it("buying switched off: no choose buttons, and Lydia's line in the place of 'you can change'", async () => {
    await open({ tiers: { ...TIERS, purchasable: false } });

    expect(screen.queryByRole("link", { name: /^Choose/ })).not.toBeInTheDocument();
    expect(page()).not.toHaveTextContent("You can change this whenever you like");
    const line = screen.getByText("Plans are not available to buy right now.");
    expect(line.previousElementSibling).toBe(screen.getByRole("heading", { level: 1 }));
    expect(line).toHaveClass("text-nevo-near-black/72");
    expect(card("monthly_12")).toHaveTextContent("₦2,499");
    expect(within(card("free")).getByRole("button", { name: "You are on this one" })).toBeInTheDocument();
  });

  it("buying switched off, under 18 and waiting: the switched-off line only, no consent panel", async () => {
    await open({ tiers: { ...TIERS, purchasable: false }, consent: WAITING });

    expect(screen.getByText("Plans are not available to buy right now.")).toBeInTheDocument();
    expect(document.querySelector("[data-limit-panel]")).toBeNull();
  });

  it("a guardian's consent still holding uploads back: frame 57's consent panel stands in for the buttons", async () => {
    await open({ consent: WAITING });

    expect(screen.queryByRole("link", { name: /^Choose/ })).not.toBeInTheDocument();
    expect(page()).not.toHaveTextContent("You can change this whenever you like");
    expect(page()).not.toHaveTextContent("Plans are not available to buy right now.");
    const panel = document.querySelector("[data-limit-panel='consent']") as HTMLElement;
    expect(panel).toHaveTextContent(
      "Uploading opens once your guardian agrees. We sent parent@example.com a page to read, and you can send it again from here.",
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Send it again" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Send it again" }));
    expect(reads.resend).toHaveBeenCalledTimes(1);
  });

  it("draws no consent panel the guardian's page cannot be sent again from", async () => {
    await open({ consent: { ...WAITING, guardianContact: null, actions: ["invite_guardian"] } });

    expect(document.querySelector("[data-limit-panel]")).toBeNull();
    expect(screen.queryByRole("link", { name: /^Choose/ })).not.toBeInTheDocument();
  });

  it("draws no consent panel where the server offers no resend", async () => {
    await open({ consent: { ...WAITING, actions: [] } });

    expect(document.querySelector("[data-limit-panel]")).toBeNull();
  });

  it("draws no consent panel once uploads are no longer held back", async () => {
    await open({ consent: { ...WAITING, blocked: [] } });

    expect(document.querySelector("[data-limit-panel]")).toBeNull();
    expect(screen.getAllByRole("link", { name: /^Choose/ })).toHaveLength(2);
  });

  it("draws no consent panel for an adult", async () => {
    await open();

    expect(document.querySelector("[data-limit-panel]")).toBeNull();
  });

  it("a payment still waiting on the bank: the same - never invite a second one", async () => {
    reads.tiers.mockResolvedValue(TIERS);
    reads.subscription.mockResolvedValue({
      tier: "free",
      autoRenews: false,
      pendingPayment: { reference: "ref-1", tier: "monthly_12" },
    });
    reads.consent.mockResolvedValue(ADULT);
    render(<MeTiers />);
    await waitFor(() => expect(page().dataset.meTiers).toBe("ready"));

    expect(screen.queryByRole("link", { name: /^Choose/ })).not.toBeInTheDocument();
    expect(page()).not.toHaveTextContent("You can change this whenever you like");
    expect(page()).not.toHaveTextContent("Plans are not available");
    expect(document.querySelector("[data-limit-panel]")).toBeNull();
  });

  it("consent granted: buying is open", async () => {
    await open({ consent: { ...WAITING, state: "granted", blocked: [], actions: [] } });

    expect(screen.getAllByRole("link", { name: /^Choose/ })).toHaveLength(2);
  });
});

/** M16 (Lydia, 8 Dec): every number the frame states is the server's, spelled. */
describe("when the server's numbers move", () => {
  it("spells the server's count in the description, and keeps the rest of it", async () => {
    await open({ tiers: { ...TIERS, tiers: [{ ...FREE, lessonsPerMonth: 5 }, { ...TWELVE, lessonsPerMonth: 15 }, TWENTY_FIVE] } });

    expect(card("free")).toHaveTextContent(
      "Five lessons a month, so you can see how Nevo teaches you. Your mastery is tracked from your first lesson, and Standard shows it to you.",
    );
    expect(card("monthly_12")).toHaveTextContent("15lessons a month");
    expect(card("monthly_12")).toHaveTextContent(
      "Fifteen lessons a month, and your progress across every concept you have worked on.",
    );
    expect(card("monthly_12")).not.toHaveTextContent("Twelve");
    expect(card("monthly_25")).toHaveTextContent("Twenty five lessons a month");
  });

  it("drops a description whose count has no spelling, or is one, and keeps the card", async () => {
    await open({ tiers: { ...TIERS, tiers: [{ ...FREE, lessonsPerMonth: 1 }, TWELVE, { ...TWENTY_FIVE, lessonsPerMonth: 120 }] } });

    expect(card("free")).toHaveTextContent("1lessons a month");
    expect(card("free")).not.toHaveTextContent("so you can see how Nevo teaches you");
    expect(card("monthly_25")).toHaveTextContent("120lessons a month");
    expect(card("monthly_25")).not.toHaveTextContent("everything you have ever studied");
    expect(page()).not.toHaveTextContent("More than");
  });

  it("names the server's top allowance in the More card, and keeps the way to get in touch", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, TWELVE, { ...TWENTY_FIVE, lessonsPerMonth: 30 }] } });

    expect(page()).toHaveTextContent("More than thirty lessons a month, or a group, a centre or a school.");
    expect(page()).not.toHaveTextContent("twenty five");
    expect(screen.getByRole("link", { name: "Get in touch" })).toBeInTheDocument();
  });

  it("draws no More card when the server sends nothing above the top tier", async () => {
    await open({ tiers: { tiers: TIERS.tiers, purchasable: true } });

    expect(screen.queryByRole("link", { name: "Get in touch" })).not.toBeInTheDocument();
  });

  it("leaves out a tier it has no name for, never printing the key", async () => {
    await open({ tiers: { ...TIERS, tiers: [...TIERS.tiers, { key: "monthly_40", lessonsPerMonth: 40, priceNaira: 9999 }] } });

    expect(card("monthly_40")).toBeNull();
    expect(page()).not.toHaveTextContent("monthly_40");
    // Its allowance is still one the server sells, so More is above it.
    expect(page()).toHaveTextContent("More than forty lessons a month");
  });
});

/** ME-K7 and ME-K29 (0cc6e3a): each tier names itself and says how much history it shows. */
describe("when the server names the tiers and their history", () => {
  it("names each card as the server does, whatever the key", async () => {
    const MAX: MeTier = { key: "monthly_40", name: "Max", lessonsPerMonth: 40, priceNaira: 9999, history: "all" };
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, name: "Plus" }, TWENTY_FIVE, MAX] } });

    expect(card("monthly_12")).toHaveTextContent("Plus");
    expect(card("monthly_12")).not.toHaveTextContent("Standard");
    expect(within(card("monthly_12")).getByRole("link", { name: "Choose Plus" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_12",
    );
    expect(within(card("monthly_40")).getByRole("link", { name: "Choose Max" })).toHaveAttribute(
      "href",
      "/me/checkout?tier=monthly_40",
    );
  });

  it("leaves out a tier the server sends no name for, even one whose key the frames name", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, name: undefined }, TWENTY_FIVE] } });

    expect(card("monthly_12")).toBeNull();
    expect(page()).not.toHaveTextContent("Standard");
    expect(page()).not.toHaveTextContent("monthly_12");
    expect(card("monthly_25")).toBeInTheDocument();
  });

  it("names, on the free card, the tier that shows a learner their history", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, name: "Plus" }, TWENTY_FIVE] } });

    expect(card("free")).toHaveTextContent(
      "Three lessons a month, so you can see how Nevo teaches you. Your mastery is tracked from your first lesson, and Plus shows it to you.",
    );
  });

  it("drops the free card's description where no tier shows that history", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, history: "none", historyDays: null }] } });

    expect(card("free")).toHaveTextContent("3lessons a month");
    expect(page()).not.toHaveTextContent("shows it to you");
  });

  it("counts the days of history the server sends, spelled the frame's way", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, historyDays: 60 }, TWENTY_FIVE] } });

    expect(card("monthly_12")).toHaveTextContent(
      "Twelve lessons a month, and your progress across every concept you have worked on. Sixty days of history, so you can see how a subject has moved.",
    );
    expect(page()).not.toHaveTextContent("Ninety");
  });

  it.each([
    ["no count", { historyDays: null }],
    ["a count with no spelling", { historyDays: 365 }],
    ["a single day", { historyDays: 1 }],
  ])("drops the rolling description for %s, and keeps the card", async (_, change) => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, ...change }, TWENTY_FIVE] } });

    expect(card("monthly_12")).toHaveTextContent("12lessons a month");
    expect(card("monthly_12")).not.toHaveTextContent("days of history");
    expect(card("monthly_12")).not.toHaveTextContent("your progress across every concept");
  });

  it("says what each tier shows by the history the server sends, not by its key", async () => {
    await open({
      tiers: {
        ...TIERS,
        tiers: [
          FREE,
          { ...TWELVE, history: "all", historyDays: null },
          { ...TWENTY_FIVE, history: "rolling", historyDays: 90 },
        ],
      },
    });

    expect(card("monthly_12")).toHaveTextContent(
      "Twelve lessons a month, and everything you have ever studied. Your whole history, with nothing dropping off.",
    );
    expect(card("monthly_25")).toHaveTextContent(
      "Twenty five lessons a month, and your progress across every concept you have worked on. Ninety days of history, so you can see how a subject has moved.",
    );
  });

  it("draws no description for a history it has no words for", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, TWELVE, { ...TWENTY_FIVE, history: undefined }] } });

    expect(card("monthly_25")).toHaveTextContent("25lessons a month");
    expect(card("monthly_25")).not.toHaveTextContent("Twenty five lessons a month");
  });
});

/** M12 and Lydia's 6 Dec §14: one navy button on the screen, the recommended tier's (ME-K15). */
describe("the recommended tier", () => {
  const navies = () => [...page().querySelectorAll("a, button")].filter((el) => el.classList.contains("bg-nevo-navy"));

  it("has the screen's one navy button; the other choice and Get in touch take the secondary treatment", async () => {
    await open();

    expect(within(card("monthly_12")).getByRole("link", { name: "Choose Standard" })).toHaveClass(
      "bg-nevo-navy",
      "text-nevo-cream",
    );
    const others = [
      within(card("monthly_25")).getByRole("link", { name: "Choose Full" }),
      screen.getByRole("link", { name: "Get in touch" }),
    ];
    for (const link of others) {
      expect(link).not.toHaveClass("bg-nevo-navy");
      expect(link).toHaveClass("border-[1.5px]", "border-nevo-navy", "bg-nevo-cream", "text-nevo-navy");
    }
    expect(navies()).toHaveLength(1);
  });

  it("follows the server when it recommends another tier", async () => {
    await open({
      tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, recommended: false }, { ...TWENTY_FIVE, recommended: true }] },
    });

    expect(within(card("monthly_25")).getByRole("link", { name: "Choose Full" })).toHaveClass("bg-nevo-navy");
    expect(within(card("monthly_12")).getByRole("link", { name: "Choose Standard" })).not.toHaveClass("bg-nevo-navy");
    expect(navies()).toHaveLength(1);
  });

  it("draws no navy button where the server recommends none", async () => {
    await open({ tiers: { ...TIERS, tiers: [FREE, { ...TWELVE, recommended: undefined }, TWENTY_FIVE] } });

    expect(screen.getAllByRole("link", { name: /^Choose/ })).toHaveLength(2);
    expect(navies()).toHaveLength(0);
  });

  it("draws no navy button when the learner is already on it", async () => {
    await open({ tier: "monthly_12" });

    expect(within(card("monthly_12")).getByRole("button", { name: "You are on this one" })).toBeInTheDocument();
    expect(navies()).toHaveLength(0);
  });
});

describe("nothing to draw", () => {
  const onlyTheWayBack = () => {
    expect(screen.getByRole("link", { name: "Your plan" })).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(page().textContent).toBe("Your plan");
  };

  it.each([
    ["the tiers", { tiers: new ApiError(503, "HTTP 503") }],
    ["the consent", { consent: new ApiError(500, "HTTP 500") }],
  ])("%s cannot be read: the way back, nothing else", async (_, given) => {
    await open(given);

    expect(page().dataset.meTiers).toBe("unread");
    onlyTheWayBack();
  });

  it("the plan cannot be read: the same", async () => {
    reads.tiers.mockResolvedValue(TIERS);
    reads.subscription.mockRejectedValue(new ApiError(0, "Network"));
    reads.consent.mockResolvedValue(ADULT);
    render(<MeTiers />);
    await waitFor(() => expect(page().dataset.meTiers).toBe("unread"));

    onlyTheWayBack();
  });

  it("no tier the page can draw truthfully", async () => {
    await open({ tiers: { ...TIERS, tiers: [{ key: "monthly_40", lessonsPerMonth: 40, priceNaira: 9999 }] } });

    expect(page().dataset.meTiers).toBe("none");
    onlyTheWayBack();
  });
});

describe("tierCard", () => {
  it("is null for a paid tier with no whole-naira price, and for a count that is not whole", () => {
    expect(tierCard({ ...TWELVE, priceNaira: null }, "free", true)).toBeNull();
    expect(tierCard({ ...TWELVE, priceNaira: 2499.5 }, "free", true)).toBeNull();
    expect(tierCard({ ...TWELVE, lessonsPerMonth: 12.5 }, "free", true)).toBeNull();
  });

  it("never calls a priced tier free", () => {
    expect(tierCard({ ...FREE, priceNaira: 500 }, "free", true)).toBeNull();
  });

  it("gives the held tier its own action, never a choose", () => {
    expect(tierCard(TWELVE, "monthly_12", true)?.action).toBe("held");
    expect(tierCard(TWELVE, "free", true)?.action).toBe("choose");
    expect(tierCard(TWELVE, "free", false)?.action).toBeNull();
    expect(tierCard(FREE, "monthly_12", true)?.action).toBeNull();
  });
});

describe("checkoutHref", () => {
  it("carries the server's key as the tier", () => {
    expect(checkoutHref("monthly_25")).toBe("/me/checkout?tier=monthly_25");
    expect(checkoutHref("a&b")).toBe("/me/checkout?tier=a%26b");
  });
});
