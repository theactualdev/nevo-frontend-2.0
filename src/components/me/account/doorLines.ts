/**
 * LYDIA'S SIX LINES ON SIGN-UP AND THE CODE SCREEN (8 Dec, her rulings §10),
 * verbatim. They were the last words sign-up waited on, and it opened with
 * them (`ME_SIGN_UP_OPEN`).
 *
 * A NULL LINE DRAWS NOTHING: no placeholder, and never one we wrote, so a
 * line retired here comes out in one place. Where a line belongs to a field,
 * the field is still marked as the house marks one, so what needs changing is
 * found; only the sentence is missing.
 */
export interface MeDoorLines {
  /** Sign-up: the date of birth left empty. */
  dateOfBirthEmpty: string | null;
  /**
   * Sign-up: the server refused a date of birth that is not in the past - its
   * 422's `date_of_birth_in_future` type (ME-K23, 0cc6e3a). Keyed on the type,
   * never the words.
   */
  dateOfBirthNotPast: string | null;
  /**
   * Sign-up: the server refused an age over 120 - its 422's
   * `date_of_birth_implausible` type (ME-K23, 0cc6e3a). Keyed on the type,
   * never the words.
   */
  dateOfBirthOver120: string | null;
  /**
   * The code screen, paused after five wrong codes in 15 minutes. `time` is
   * what is left to the server's `retryAt`, in the shared words ("1 minute",
   * "5 minutes"). When the server names no end there is no time to give, so
   * nothing is said, as on sign-in.
   */
  codePaused: ((time: string) => string) | null;
  /**
   * The code screen, once "Send a new code" has been pressed. The server
   * answers the same whether or not a code went (one every 2 minutes, five a
   * day), so the line promises nothing and says what to do instead (§10).
   */
  codeResent: string | null;
  /**
   * The code screen's first line when sign-in sent the learner there to
   * confirm their email (ME-C3). Sign-in asks for a new code on the way.
   */
  confirmFirst: string | null;
}

/** Lydia's, 8 Dec (§10). */
export const ME_DOOR_LINES: MeDoorLines = {
  dateOfBirthEmpty: "Enter your date of birth.",
  dateOfBirthNotPast: "Enter a date in the past.",
  dateOfBirthOver120: "That date gives an age over 120. Check the year.",
  codePaused: (time) => `Too many wrong codes. Try again in ${time}.`,
  codeResent: "Check your email. If nothing arrives, wait a moment and press it again.",
  confirmFirst: "Confirm your email to continue. We have sent you a new code.",
};
