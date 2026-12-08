import type { MeCalibration, MeCalibrationGap } from "@/lib/api/me/calibration";
import type { MeLevel } from "@/lib/api/me/progress";

/**
 * WHAT 58 DRAWS FOR A READ, decided once. The screen draws from it, and so
 * will the check the lesson summary's way on reads (`meCalibrationNext`,
 * M32), so 58 is never led to when it would draw nothing.
 *
 *  - Shown: a level reached, against the one expected, as one of the frame's
 *    three outcomes.
 *  - Unreached: a question answered and no level reached (M25, Lydia, 8 Dec,
 *    §19). The server sends `reached` null and a gap counted from below
 *    Knowing, so it is always over.
 *  - Unshown, with nothing of 58 drawn (rule 5): no prediction, nothing
 *    answered since it, a read that failed, or a shape no frame draws.
 *
 * Plain, with no React, so a server or client caller can use it.
 */

/** 58's three outcomes. Over: the learner expected more than they reached. */
export type MeCalibrationOutcome = "matched" | "expectedMore" | "expectedLess";

export type MeCalibrationState =
  | { kind: "reading" }
  | { kind: "shown"; expected: MeLevel; reached: MeLevel; outcome: MeCalibrationOutcome }
  | { kind: "unreached"; expected: MeLevel }
  | { kind: "unshown"; why: "none" | "unanswered" | "undrawn" | "unread" };

/** The server's gap as one of 58's outcomes. */
function outcomeOf(gap: MeCalibrationGap): MeCalibrationOutcome {
  if (gap === "matched") return "matched";
  return gap.startsWith("over_") ? "expectedMore" : "expectedLess";
}

/** 58's state for a settled read. Null is the server's "no prediction". */
export function meCalibrationState(read: MeCalibration | null): MeCalibrationState {
  if (read === null) return { kind: "unshown", why: "none" };
  if (!read.answered) return { kind: "unshown", why: "unanswered" };
  if (!read.gap) return { kind: "unshown", why: "undrawn" };
  const outcome = outcomeOf(read.gap);
  if (!read.reached) {
    return outcome === "expectedMore"
      ? { kind: "unreached", expected: read.predicted }
      : { kind: "unshown", why: "undrawn" };
  }
  return { kind: "shown", expected: read.predicted, reached: read.reached, outcome };
}

/** Whether 58 draws its card: the prediction was made and compared. */
export function meCalibrationDrawn(state: MeCalibrationState): boolean {
  return state.kind === "shown" || state.kind === "unreached";
}
