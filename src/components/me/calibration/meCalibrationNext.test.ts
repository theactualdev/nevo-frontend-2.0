import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, setSession } from "@/lib/auth/session";
import { meFetch, type Fixtures } from "@/lib/mocks/me";
import { meCalibrationNext } from "./meCalibrationNext";

/**
 * M32 (Lydia, 8 Dec, §19): 58 follows the lesson summary by itself, only when
 * the server says a prediction was made and compared. This is that check, for
 * the summary's way on: 58's address exactly when 58 would draw its card, and
 * otherwise nothing, so the summary keeps its own way on. Nothing calls it
 * yet. The summary's button says "Back to lessons", and what it says when 58
 * follows is with Lydia (M42).
 */
const PREDICTION = "GET /api/v1/me/checks/lesson-1/prediction";
const CALIBRATION = "/me/lessons/lesson-1/calibration";

const judged = (over: Record<string, unknown> = {}) => ({
  lessonId: "lesson-1",
  predicted: "application",
  predictedAt: "2027-02-01T09:00:00Z",
  reached: "application",
  answered: true,
  gap: "matched",
  ...over,
});

function serve(fixtures: Fixtures) {
  const stub = meFetch(fixtures);
  vi.stubGlobal("fetch", vi.fn(stub.fetch));
  return stub;
}

beforeEach(() => {
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
});
afterEach(() => {
  clearSession();
  vi.unstubAllGlobals();
});

describe("where the lesson summary's way on goes (M32)", () => {
  it("is 58 when the prediction was compared and a level reached", async () => {
    const stub = serve({ [PREDICTION]: judged() });

    await expect(meCalibrationNext("lesson-1")).resolves.toBe(CALIBRATION);
    expect(stub.calls).toEqual([PREDICTION]);
  });

  it("is 58 when the prediction was compared and no level reached (M25)", async () => {
    serve({
      [PREDICTION]: judged({
        predicted: "knowing_and_understanding",
        reached: null,
        gap: "over_by_one",
      }),
    });

    await expect(meCalibrationNext("lesson-1")).resolves.toBe(CALIBRATION);
  });

  it("is nothing when no prediction was made", async () => {
    serve({ [PREDICTION]: { __status: 404, body: { detail: { code: "no_prediction" } } } });

    await expect(meCalibrationNext("lesson-1")).resolves.toBeNull();
  });

  it("is nothing when no check question has been answered since the prediction", async () => {
    serve({ [PREDICTION]: judged({ reached: null, answered: false, gap: null }) });

    await expect(meCalibrationNext("lesson-1")).resolves.toBeNull();
  });

  it("is nothing for what 58 does not draw", async () => {
    serve({ [PREDICTION]: judged({ reached: null, gap: "matched" }) });

    await expect(meCalibrationNext("lesson-1")).resolves.toBeNull();
  });

  it("is nothing when the read fails, so the summary keeps its own way on", async () => {
    serve({ [PREDICTION]: { __status: 500, body: { detail: "boom" } } });

    await expect(meCalibrationNext("lesson-1")).resolves.toBeNull();
  });

  it("puts the lesson in the address as the pages after a lesson do", async () => {
    serve({ "GET /api/v1/me/checks/a%20b%2Fc/prediction": judged({ lessonId: "a b/c" }) });

    await expect(meCalibrationNext("a b/c")).resolves.toBe("/me/lessons/a%20b%2Fc/calibration");
  });
});
