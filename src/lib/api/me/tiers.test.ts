import { describe, expect, it } from "vitest";
import { naira, tierName } from "./tiers";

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
