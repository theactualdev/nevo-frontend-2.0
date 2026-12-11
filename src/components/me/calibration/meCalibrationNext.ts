import { meCalibrationApi } from "@/lib/api/me/calibration";
import { learnerHrefs } from "@/lib/lessons/learnerHrefs";
import { meCalibrationDrawn, meCalibrationState } from "./calibrationState";

/**
 * WHERE THE LESSON SUMMARY'S WAY ON GOES (M32, Lydia, 8 Dec, §19): "58
 * follows the lesson summary by itself, only when the server says a
 * prediction was made and compared." That means 58's address exactly when 58
 * would draw its card (`calibrationState`). Otherwise it is null, and the
 * summary keeps its own way on: no prediction, nothing answered since it, a
 * shape 58 does not draw, or a read that fails (rule 5). No timer: the summary
 * is never taken from someone still reading it.
 *
 * NOTHING CALLS THIS UNTIL LYDIA ANSWERS M42. The summary's button says "Back
 * to lessons", which would be untrue if it led here (Lydia, 4 Nov). The
 * summary calls this only once she has worded the button for 58
 * (`ME_HELD_WORDS.toCalibration`, LessonSummaryScreen); until then 58 is
 * reached by no link.
 */
export async function meCalibrationNext(lessonId: string): Promise<string | null> {
  try {
    const read = await meCalibrationApi.outcome(lessonId);
    return meCalibrationDrawn(meCalibrationState(read)) ? meCalibrationHref(lessonId) : null;
  } catch {
    return null;
  }
}

/** 58's address for a lesson: beside the lesson's summary and its answers. */
export function meCalibrationHref(lessonId: string): string {
  return `${learnerHrefs("me").lessons}/${encodeURIComponent(lessonId)}/calibration`;
}
