import { ApiError, api } from "../client";
import type { MeLevel } from "./progress";

/**
 * /me's calibration (`src/nevo/api/me_calibration.py`, ruling D1): the level
 * a learner predicted they would reach in a lesson's check, against the level
 * they did. Self-scoped, like the rest of /me.
 *
 * WHAT THE SERVER JUDGES, NOT US (`src/nevo/me/calibration.py`, 8c6e6e6). The
 * level reached is the highest one a check question was answered right at,
 * among the answers given after the prediction. The gap is a word, never a
 * figure. `reached` is null in two cases: before any question has been
 * answered (`answered` false, no gap), and when questions were answered and
 * no level was reached (`answered` true, and a gap counted from below
 * Knowing, so over by one, two or three depending on the prediction).
 *
 * Only the read is here. Making a prediction is the prompt in the player,
 * which no frame draws yet (ME-D3), and the history has no screen.
 */

export type MeCalibrationGap =
  | "matched"
  | "over_by_one"
  | "over_by_two"
  | "over_by_three"
  | "under_by_one"
  | "under_by_two";

/** `CalibrationResponse`: one prediction, judged. */
export interface MeCalibration {
  lessonId: string;
  predicted: MeLevel;
  predictedAt: string;
  /** The highest level reached since the prediction. Null when none is (see above). */
  reached?: MeLevel | null;
  /** Whether any check question has been answered since the prediction. */
  answered: boolean;
  /** Over means the learner expected more than they reached. Null until answered. */
  gap?: MeCalibrationGap | null;
}

export const meCalibrationApi = {
  /**
   * The latest prediction for a lesson, judged against the answers since, or
   * null when there is none to show. The server answers 404 `no_prediction`
   * for a lesson nothing was predicted for, and `lesson_not_found` for one
   * that is not the learner's; either way there is nothing to show (rule 5).
   */
  async outcome(lessonId: string): Promise<MeCalibration | null> {
    try {
      return await api.get<MeCalibration>(
        `/api/v1/me/checks/${encodeURIComponent(lessonId)}/prediction`,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
};
