import { beforeEach, describe, expect, it, vi } from "vitest";

const { review } = vi.hoisted(() => ({ review: vi.fn() }));
vi.mock("@/lib/api/lessons", () => ({ lessonsApi: { review } }));

import { assignRefusal, awaitingSignOff, LAST_STEP_LEFT, notReviewedTail } from "./signOff";

/**
 * Assign waits for the lesson-wide sign-off (Lydia, 25 Oct). Only the server's
 * own "no" holds a lesson; a review that could not be read holds nothing.
 */
describe("awaitingSignOff", () => {
  beforeEach(() => {
    review.mockReset();
  });

  it("holds only the lessons the server says are not signed off", async () => {
    review.mockImplementation(async (id: string) => ({
      reviewComplete: id === "done",
    }));

    expect(await awaitingSignOff(["done", "waiting"])).toEqual(new Set(["waiting"]));
  });

  it("holds nothing it could not find out about", async () => {
    review.mockImplementation(async (id: string) => {
      if (id === "offline") throw new Error("offline");
      // A deployment that sends no sign-off at all.
      return {};
    });

    expect(await awaitingSignOff(["offline", "older"])).toEqual(new Set());
  });
});

describe("notReviewedTail", () => {
  it("agrees with how many it names", () => {
    expect(notReviewedTail(1)).toBe(
      " isn’t reviewed yet, so it can’t be assigned. Review it first, or untick it.",
    );
    expect(notReviewedTail(2)).toBe(
      " aren’t reviewed yet, so they can’t be assigned. Review them first, or untick them.",
    );
  });
});

/*
 * C06b's assign-refused notice (7 Nov): "The {step} are still waiting for you"
 * and "That is the last step left ...". The server's `outstandingReviewSteps`
 * is every step still holding the lesson, so the notice is true - and drawn -
 * only where that list has ONE entry, and it is a step the frame draws.
 */
describe("C06b's notice", () => {
  it("is the frame's for each step it draws, alone", () => {
    expect(assignRefusal("l-1", ["media"]).notice).toEqual({
      heading: "The pictures are still waiting for you",
      line: LAST_STEP_LEFT,
    });
    expect(assignRefusal("l-1", ["checks"]).notice?.heading).toBe("The checks are still waiting for you");
    expect(assignRefusal("l-1", ["rewrites"]).notice?.heading).toBe("The rewrites are still waiting for you");
    expect(LAST_STEP_LEFT).toBe(
      "That is the last step left before this can go to a class. Nothing reaches your students until you have been through it.",
    );
  });

  it("is not drawn where more than one step is left - it would not be the last", () => {
    expect(assignRefusal("l-1", ["checks", "rewrites"]).notice).toBeNull();
  });

  it("counts a step it cannot name: the checks and a safety hold are two steps left", () => {
    expect(assignRefusal("l-1", ["checks", "safety_hold"]).notice).toBeNull();
  });

  it("is not drawn for a step the frame does not draw", () => {
    expect(assignRefusal("l-1", ["key_points"]).notice).toBeNull();
    expect(assignRefusal("l-1", []).notice).toBeNull();
    expect(assignRefusal("l-1", null).notice).toBeNull();
  });

  it("counts the same step named twice once", () => {
    expect(assignRefusal("l-1", ["checks", "checks"]).notice?.heading).toBe("The checks are still waiting for you");
  });
});
