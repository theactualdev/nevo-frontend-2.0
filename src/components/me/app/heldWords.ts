/**
 * /ME'S WORDS STILL WITH LYDIA: her open M rows, asked 9 to 11 Dec. Each
 * answer is a one-line fill here, and nothing else changes when it comes.
 *
 * A NULL SLOT CHANGES NOTHING. Every screen named below stays exactly as it
 * is today until its slot is filled: no placeholder, no stand-in, and no
 * phrase of ours (rule 10; Lydia, 4 Nov: missing is better than untrue). The
 * suggestion beside each is what her doc offers her, not a word she has
 * chosen, so it is never written in here before she says so.
 *
 * Her other open rows have their one line elsewhere: M37 is
 * `ME_WAITING_NAME_BUTTON` (MeWaiting.tsx) and M44 is the celebration switch
 * (FormSlotDoor.tsx). M47 is the server's email, and M50 is a ruling about
 * the engine, not words. M45 needs no answer: the words it offered are 17e's
 * rejected Candidate A in both frames, and /me already shows the kept
 * design's.
 */
export interface MeHeldWords {
  /**
   * M40. The line beneath a lesson with two or more passages checked before
   * release, where one has "One part of this lesson was checked before
   * release." Suggested: "Some parts of this lesson were checked before
   * release."
   */
  checkedParts: string | null;
  /**
   * M41. The line where a part held for safety review was, for any refusal
   * but self-harm, at the top of the section after it (Teslim's ME-K27 says
   * where). Suggested: her M27 (c) as she wrote it, true in that place: "This
   * part is held for safety review. The rest of the lesson is below."
   */
  heldPart: string | null;
  /**
   * M42. The lesson summary's button when 58 follows it, which then leads to
   * 58 rather than the lessons. Suggested: "Next", the player's own word.
   */
  toCalibration: string | null;
  /**
   * M43. What a screen reader hears after a level chip's name on Progress,
   * heard only and never drawn. Suggested: "reached" and "being worked on",
   * read as "Knowing, reached".
   */
  levelReached: string | null;
  levelWorking: string | null;
  /**
   * M46. Whether /me's slower pause card (17j) goes without the school's
   * "Take your time.", as /me's own frame draws it: the dot and Keep going.
   * Suggested: yes, wordless.
   */
  slowerWordless: boolean;
  /**
   * M48 (a). The line under the paid screen's heading for a month queued
   * behind the one running. Suggested: "Nothing renews on its own."
   */
  paidQueued: string | null;
  /**
   * M48 (b). Checkout's foot while a paid month is running. Suggested: "Your
   * new month starts when your current one ends, and nothing renews on its
   * own."
   */
  checkoutQueued: string | null;
  /**
   * M49. The line under Lessons' heading when there are no lessons yet, over
   * 29's figure. Suggested: Home's /me line, "Upload something to study and
   * your first lesson appears here."
   */
  lessonsNone: string | null;
}

export const ME_HELD_WORDS: MeHeldWords = {
  checkedParts: null,
  heldPart: null,
  toCalibration: null,
  levelReached: null,
  levelWorking: null,
  slowerWordless: false,
  paidQueued: null,
  checkoutQueued: null,
  lessonsNone: null,
};
