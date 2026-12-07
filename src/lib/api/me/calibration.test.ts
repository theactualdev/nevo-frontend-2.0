import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, setSession } from "@/lib/auth/session";
import { meFetch, type Fixtures } from "@/lib/mocks/me";
import { meCalibrationApi } from "./calibration";

/**
 * /me's calibration read (`src/nevo/api/me_calibration.py`, ruling D1): the
 * latest prediction a learner made for a lesson, judged against the check
 * answers since. There being none is an answer, not a failure. The server
 * says 404 `no_prediction`, or `lesson_not_found` for a lesson that is not
 * the learner's, and either is nothing to show.
 */
const PREDICTION = "GET /api/v1/me/checks/lesson-1/prediction";

const judged = {
  lessonId: "lesson-1",
  predicted: "analysis_and_evaluation",
  predictedAt: "2027-02-01T09:00:00Z",
  reached: "application",
  answered: true,
  gap: "over_by_one",
};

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

describe("a lesson's calibration", () => {
  it("is the lesson's prediction, as the server judged it", async () => {
    const stub = serve({ [PREDICTION]: judged });

    await expect(meCalibrationApi.outcome("lesson-1")).resolves.toEqual(judged);
    expect(stub.calls).toEqual([PREDICTION]);
  });

  it.each(["no_prediction", "lesson_not_found"])(
    "is nothing when the server answers 404 %s",
    async (code) => {
      serve({ [PREDICTION]: { __status: 404, body: { detail: { code } } } });

      await expect(meCalibrationApi.outcome("lesson-1")).resolves.toBeNull();
    },
  );

  it("lets any other failure through, for the screen to show nothing", async () => {
    serve({ [PREDICTION]: { __status: 500, body: { detail: "boom" } } });

    await expect(meCalibrationApi.outcome("lesson-1")).rejects.toThrow();
  });
});
