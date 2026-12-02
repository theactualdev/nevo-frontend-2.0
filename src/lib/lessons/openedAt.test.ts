import { describe, expect, it } from "vitest";
import { hasOpened, openedLabel } from "./openedAt";

/** C06b's "Opened" card (S1): the frame's "Yesterday, 8:00 AM", and never a time still to come. */

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo, d, h, mi).toISOString();
const NOW = new Date(2026, 11, 2, 15, 0).getTime();

describe("openedLabel", () => {
  it("says Today for the same day", () => {
    expect(openedLabel(at(2026, 11, 2, 9, 5), NOW)).toBe("Today, 9:05 AM");
  });

  it("says Yesterday for the day before, as the frame draws it", () => {
    expect(openedLabel(at(2026, 11, 1, 8), NOW)).toBe("Yesterday, 8:00 AM");
  });

  it("counts calendar days, not hours - twenty minutes across midnight is yesterday", () => {
    expect(openedLabel(at(2026, 11, 1, 23, 50), new Date(2026, 11, 2, 0, 10).getTime())).toBe(
      "Yesterday, 11:50 PM",
    );
  });

  it("gives the date for anything earlier", () => {
    expect(openedLabel(at(2026, 10, 28, 14, 30), NOW)).toBe("28 Nov, 2:30 PM");
  });
});

describe("hasOpened", () => {
  it("is true for a time that has passed", () => {
    expect(hasOpened(new Date(Date.now() - 3_600_000).toISOString())).toBe(true);
  });

  it("is false for a scheduled lesson whose time is still to come", () => {
    expect(hasOpened(new Date(Date.now() + 86_400_000).toISOString())).toBe(false);
  });

  it("is false for none, or for one that cannot be read", () => {
    expect(hasOpened(null)).toBe(false);
    expect(hasOpened(undefined)).toBe(false);
    expect(hasOpened("not a date")).toBe(false);
  });
});
