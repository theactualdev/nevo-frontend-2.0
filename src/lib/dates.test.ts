import { afterEach, describe, expect, it, vi } from "vitest";
import { lagosDate, longDate } from "./dates";

/**
 * A date we cannot read is a fact we do not have, and this console does not
 * print a placeholder for one - the caller drops the line. The alternative,
 * shipped elsewhere in this codebase before now, is a row reading
 * "Assigned Invalid Date" on a screen about a member of staff.
 */
describe("longDate", () => {
  it("writes a full month and an explicit year", () => {
    // The year is not optional: an assignment can predate this school year,
    // and "14 July" beside a role would read as the current one.
    expect(longDate("2026-07-14T09:30:00Z")).toBe("14 July 2026");
  });

  it("is null for every shape that is not a date", () => {
    expect(longDate(null)).toBeNull();
    expect(longDate(undefined)).toBeNull();
    expect(longDate("")).toBeNull();
    expect(longDate("not a date")).toBeNull();
  });
});

/**
 * /me's reset date. The server sends the first moment of next month in Lagos,
 * which is 23:00 UTC the day before; read anywhere west of Lagos in the
 * viewer's own zone, that is the wrong day.
 */
describe("lagosDate", () => {
  /**
   * A viewer in another zone: every formatter that names no zone of its own
   * formats in theirs. (Setting `TZ` does not reach a vitest worker thread,
   * and this machine is on Lagos time anyway, so the zone is put here.)
   */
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

  it("is the day in Lagos, whatever zone the viewer is in", () => {
    for (const viewer of ["Pacific/Honolulu", "UTC", "Africa/Lagos", "Asia/Tokyo"]) {
      asViewerIn(viewer);
      expect(lagosDate("2026-02-28T23:00:00Z")).toBe("1 March");
      expect(lagosDate("2026-02-28T23:00:00+00:00")).toBe("1 March");
      vi.unstubAllGlobals();
    }
  });

  it("writes day and month, as frame 57 does", () => {
    expect(lagosDate("2026-12-14T09:30:00Z")).toBe("14 December");
  });

  it("is null for every shape that is not a date", () => {
    expect(lagosDate(null)).toBeNull();
    expect(lagosDate(undefined)).toBeNull();
    expect(lagosDate("")).toBeNull();
    expect(lagosDate("not a date")).toBeNull();
  });
});
