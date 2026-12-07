import type { MeSlice } from "./index";

/**
 * Home, onboarding, the lesson player and calibration, per scenario. Filled as
 * each screen is built.
 *
 * CALIBRATION AS THE BACKEND SEEDS IT at 8c6e6e6 (`harness/states.py`,
 * `nevo/me/calibration.py`). "calibration-after-lesson" is one lesson,
 * Osmosis, with a prediction of analysis and check answers right at
 * knowledge and application and wrong at analysis: reached application,
 * over by one. The time is fixed, as the billing slice's are, so a run reads
 * the same every time.
 */
export const learningSlice: MeSlice = {
  "calibration-after-lesson": {
    "GET /api/v1/me/checks/*": {
      lessonId: "0b7d1c2e-5a4f-4e8b-9c3d-6f1a2b3c4d5e",
      predicted: "analysis_and_evaluation",
      predictedAt: "2027-02-01T09:00:00.000Z",
      reached: "application",
      answered: true,
      gap: "over_by_one",
    },
  },
};
