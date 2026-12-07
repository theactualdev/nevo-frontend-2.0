import type { UploadStage } from "@/lib/api/uploads";

/**
 * EVERY WORD /ME'S UPLOAD SAYS, AND NONE OF THEM IS RULED YET.
 *
 * The upload has no frame (ME-D1) and no line per stage (ME-C5). The Hub ruled
 * a rule-10 reduced build on 5 Dec: the plumbing goes in, and the words wait
 * for Lydia. So every visible string on the upload is a slot here, and every
 * slot is null until she words it.
 *
 * A NULL SLOT DRAWS NOTHING. No blank button, no placeholder, no "coming soon",
 * and no aria-label standing in for a missing label. And until the words the
 * flow cannot work without are in (`uploadIsRuled`), the entry on Home and
 * Lessons is not drawn and `/me/upload` is a 404, so nobody can reach a
 * half-worded screen. The hold is pinned by tests that render the real slots.
 *
 * NOT TAKEN FROM ELSEWHERE, ON PURPOSE:
 *  - the teacher ladder's stage lines (`ProcessingStages`), which are not
 *    /me's until Lydia says yes;
 *  - the 24 Nov sheet's could-not-prepare sentence. It is approved, but it
 *    says "send it to us", and nothing on /me yet routes that (her 10 Nov
 *    ruling: no "tell us" without a route). It goes in with the route.
 *  - the 50 MB limit, a number, which stays unsaid unless Lydia words it.
 *
 * Frame 57's refusal panels are not slots: their words are approved and live
 * in `LimitPanel`.
 */
export interface MeUploadWords {
  /** The entry on Home and Lessons that opens the upload, and its label (ME-D1). */
  entry: string | null;
  /** The upload screen's heading, which is also its tab title. */
  heading: string | null;
  /** The file control's label (ME-C5). */
  choose: string | null;
  /** The line under the file control naming what it takes. */
  types: string | null;
  /** The optional subject field's label. Null: no field, and no subject sent. */
  subject: string | null;
  /** The button that sends the chosen file. */
  send: string | null;
  /** The one "being prepared" line of the reduced build (ME-D1). */
  preparing: string | null;
  /** A line per preparation stage (ME-C5); a stage with none says `preparing`. */
  stages: Partial<Record<UploadStage, string | null>>;
  /** The line once the lesson is prepared. */
  ready: string | null;
  /** The action that opens the prepared lesson in the player. */
  open: string | null;
  /** The file could not be made into a lesson: refused, unreadable or failed. */
  couldNotPrepare: string | null;
  /** Nevo could not be reached. */
  unreachable: string | null;
  /** Ask about the same upload again, once it exists. */
  askAgain: string | null;
  /** Back to choosing a file, the one already chosen kept. */
  again: string | null;
}

export const ME_UPLOAD_WORDS: MeUploadWords = {
  entry: null,
  heading: null,
  choose: null,
  types: null,
  subject: null,
  send: null,
  preparing: null,
  stages: {},
  ready: null,
  open: null,
  couldNotPrepare: null,
  unreachable: null,
  askAgain: null,
  again: null,
};

/** A slot with something in it. Blank is not a word. */
export function said(word: string | null | undefined): word is string {
  return typeof word === "string" && word.trim() !== "";
}

/**
 * The words the flow cannot work without: a way in, a file chosen and sent,
 * something said while it prepares, and a way into the lesson. Until all of
 * them are in, the entry is not drawn and the route is not there.
 */
export function uploadIsRuled(words: MeUploadWords): boolean {
  return [words.entry, words.choose, words.send, words.preparing, words.open].every(said);
}
