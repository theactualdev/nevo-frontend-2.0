/**
 * SIX LINES ON SIGN-UP AND THE CODE SCREEN ARE WAITING ON LYDIA, and all six
 * are here, so each of her lines is a one-line swap (the Hub, 8 Dec; the /me
 * asks of 6 Dec, items 4, 6 and 7).
 *
 * A NULL LINE DRAWS NOTHING: no placeholder, nothing in its place, and never
 * one we wrote, because a missing line is a question for Lydia. Where a line
 * belongs to a field, the field is still marked as the house marks one, so
 * what needs changing is found; only the sentence is missing. Both screens
 * stay shut until sign-up opens (`ME_SIGN_UP_OPEN`), so nobody meets a gap
 * before her words are in.
 */
export interface MeDoorLines {
  /** Sign-up: the date of birth left empty (item 4). */
  dateOfBirthEmpty: string | null;
  /**
   * Sign-up: the server refused a date of birth that is not in the past
   * (item 4). Its 422 names it only in words: "must be in the past".
   */
  dateOfBirthNotPast: string | null;
  /**
   * Sign-up: the server refused an age over 120 (item 4). Its 422 names it
   * only in words: "is not plausible".
   */
  dateOfBirthOver120: string | null;
  /**
   * The code screen, paused after five wrong codes in 15 minutes (item 6).
   * `left` is the time to the server's `retryAt` in the shared words ("1
   * minute", "5 minutes"), or null when the server named no end.
   */
  codePaused: ((left: string | null) => string) | null;
  /**
   * The code screen, once "Send a new code" has been pressed (item 6). The
   * server answers the same whether or not a code went (one every 2 minutes,
   * five a day), so the screen cannot know which.
   */
  codeResent: string | null;
  /**
   * The code screen's first line when sign-in sent the learner there to
   * confirm their email (item 7, ME-C3).
   */
  confirmFirst: string | null;
}

/** Waiting on Lydia, every one. */
export const ME_DOOR_LINES: MeDoorLines = {
  dateOfBirthEmpty: null,
  dateOfBirthNotPast: null,
  dateOfBirthOver120: null,
  codePaused: null,
  codeResent: null,
  confirmFirst: null,
};
