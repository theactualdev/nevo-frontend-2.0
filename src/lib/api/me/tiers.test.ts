import { describe, expect, it } from "vitest";
import { naira, tierName, topAllowance } from "./tiers";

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
