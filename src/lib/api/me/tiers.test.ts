import { describe, expect, it } from "vitest";
import {
  historyShownBy,
  naira,
  rollingDays,
  tierName,
  tierNameOf,
  tierOf,
  topAllowance,
  type MeTier,
} from "./tiers";

/** `GET /me/tiers` at 0cc6e3a: each tier names itself and says how much history it shows. */
const FREE: MeTier = { key: "free", name: "Free", lessonsPerMonth: 3, history: "none" };
const TWELVE: MeTier = {
  key: "monthly_12",
  name: "Standard",
  lessonsPerMonth: 12,
  priceNaira: 2499,
  recommended: true,
  history: "rolling",
  historyDays: 90,
};
const TWENTY_FIVE: MeTier = {
  key: "monthly_25",
  name: "Full",
  lessonsPerMonth: 25,
  priceNaira: 6999,
  history: "all",
};
const TIERS = { tiers: [FREE, TWELVE, TWENTY_FIVE], purchasable: true };

describe("tierNameOf (ME-K7)", () => {
  it("is the name the server sends, whatever the key", () => {
    expect(tierNameOf(TWELVE)).toBe("Standard");
    expect(tierNameOf({ ...TWELVE, name: "Plus" })).toBe("Plus");
    expect(tierNameOf({ key: "monthly_40", name: "Max", lessonsPerMonth: 40 })).toBe("Max");
  });

  it("is null where the server sends no name - never the key, never the frames' name", () => {
    expect(tierNameOf({ ...TWELVE, name: undefined })).toBeNull();
    expect(tierNameOf({ ...TWELVE, name: "   " })).toBeNull();
    expect(tierNameOf({ ...TWELVE, name: 12 as never })).toBeNull();
    expect(tierNameOf(null)).toBeNull();
  });
});

describe("tierOf", () => {
  it("is the tier with that key, as the server sends it", () => {
    expect(tierOf(TIERS, "monthly_25")).toBe(TWENTY_FIVE);
  });

  it("is null for a key no tier has, no key, or no tiers", () => {
    expect(tierOf(TIERS, "monthly_40")).toBeNull();
    expect(tierOf(TIERS, undefined)).toBeNull();
    expect(tierOf(null, "free")).toBeNull();
  });
});

describe("rollingDays (ME-K29)", () => {
  it("is the days of history a rolling tier shows, as the server counts them", () => {
    expect(rollingDays(TWELVE)).toBe(90);
    expect(rollingDays({ ...TWELVE, historyDays: 60 })).toBe(60);
  });

  it("is null for a tier that shows none or all of it, or sends no whole count", () => {
    expect(rollingDays(FREE)).toBeNull();
    expect(rollingDays(TWENTY_FIVE)).toBeNull();
    expect(rollingDays({ ...TWENTY_FIVE, historyDays: 90 })).toBeNull();
    expect(rollingDays({ ...TWELVE, historyDays: null })).toBeNull();
    expect(rollingDays({ ...TWELVE, historyDays: undefined })).toBeNull();
    expect(rollingDays({ ...TWELVE, historyDays: 0 })).toBeNull();
    expect(rollingDays({ ...TWELVE, historyDays: 89.5 })).toBeNull();
    expect(rollingDays(null)).toBeNull();
  });
});

describe("historyShownBy", () => {
  it("names the first tier, in the server's order, that shows a learner their history", () => {
    expect(historyShownBy(TIERS)).toBe("Standard");
    expect(historyShownBy({ ...TIERS, tiers: [FREE, { ...TWELVE, name: "Plus" }, TWENTY_FIVE] })).toBe("Plus");
    expect(historyShownBy({ ...TIERS, tiers: [FREE, TWENTY_FIVE, TWELVE] })).toBe("Full");
  });

  it("is null where no tier shows it, or the one that does has no name", () => {
    expect(historyShownBy({ ...TIERS, tiers: [FREE] })).toBeNull();
    expect(historyShownBy({ ...TIERS, tiers: [FREE, { ...TWELVE, name: undefined }, TWENTY_FIVE] })).toBeNull();
    expect(historyShownBy(null)).toBeNull();
  });
});

describe("tierName", () => {
  it("is the frames' name for each of the server's keys", () => {
    expect(tierName("free")).toBe("Free");
    expect(tierName("monthly_12")).toBe("Standard");
    expect(tierName("monthly_25")).toBe("Full");
  });

  it("is null for a key it does not know - never the key itself", () => {
    expect(tierName("monthly_40")).toBeNull();
    expect(tierName("toString")).toBeNull();
    expect(tierName(null)).toBeNull();
    expect(tierName("")).toBeNull();
  });
});

describe("naira", () => {
  it("is the price exactly as sent, never rounded", () => {
    expect(naira(2499)).toBe("₦2,499");
    expect(naira(6999)).toBe("₦6,999");
    expect(naira(0)).toBe("₦0");
  });

  it("is null for anything that is not a whole-naira price", () => {
    expect(naira(null)).toBeNull();
    expect(naira(undefined)).toBeNull();
    expect(naira(2499.5)).toBeNull();
    expect(naira(-1)).toBeNull();
  });
});

describe("topAllowance", () => {
  const of = (...counts: unknown[]) => ({
    tiers: counts.map((n, i) => ({ key: "t" + i, lessonsPerMonth: n as number })),
    purchasable: false,
  });

  it("is the most lessons a month any tier allows, named or not", () => {
    expect(topAllowance(of(3, 12, 25))).toBe(25);
    expect(topAllowance(of(3, 40, 25))).toBe(40);
  });

  it("passes over a count that is not a whole number", () => {
    expect(topAllowance(of(3, 25, 30.5, "40"))).toBe(25);
  });

  it("is null with nothing to read", () => {
    expect(topAllowance(of())).toBeNull();
    expect(topAllowance(of(2.5))).toBeNull();
    expect(topAllowance(null)).toBeNull();
    expect(topAllowance(undefined)).toBeNull();
  });
});
