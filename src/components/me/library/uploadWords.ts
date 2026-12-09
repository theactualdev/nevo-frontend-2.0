import { ME_SUPPORT } from "@/lib/api/me/support";
import type { UploadStage } from "@/lib/api/uploads";

/**
 * EVERY WORD /ME'S UPLOAD SAYS: LYDIA'S, 8 DEC (M10, her rulings section 15).
 *
 * The upload has no frame yet (ME-D1); Lydia accepted the fallback for
 * Thursday - one centred column with the file control, the optional subject
 * and a single "being prepared" line, then straight into the lesson - and
 * worded it. Every visible string is a slot here, filled with her words.
 *
 * A NULL SLOT DRAWS NOTHING. No blank button, no placeholder, no "coming soon",
 * and no aria-label standing in for a missing label. And while the words the
 * flow cannot work without are missing (`uploadIsRuled`), the entry on Home
 * and Lessons is not drawn and `/me/upload` is a 404, so nobody can reach a
 * half-worded screen.
 *
 * STILL NULL, AND WHY:
 *  - `types`: no line naming what the control takes; the picker offers only
 *    what the server reads, so nothing needs saying.
 *  - `preparing`: every stage the server sends has its own line, so there is
 *    no catch-all. A stage name this file does not know says nothing.
 *  - `couldNotPrepare`, while the support switch is off. The approved
 *    sentence ends "send it to us and we will look at it", so it is drawn
 *    only while somebody reads support@nevolearning.com (`ME_SUPPORT`, the
 *    /me lane's one switch for all five get-in-touch places; Lydia, M31,
 *    her section 21), with the address under it - and comes out whole if not.
 *  - `unreachable`: not worded. The two actions say what can be done.
 *
 * "Ready to assign" is the teacher's word and never reaches a /me learner
 * (Lydia, M10): its stage says "Your lesson is ready." The 50 MB limit is a
 * number, and stays unsaid.
 *
 * `entry` is the label on Home and Lessons: "Add a lesson", Lydia's own
 * heading word for the screen it opens, confirmed by the Hub (8 Dec, 23:23Z).
 * It is the only way into upload, which has no frame (ME-D1), so frame 19
 * draws no entry.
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
  /** The line for a stage with none of its own. */
  preparing: string | null;
  /** A line per preparation stage (ME-C5); the file on its way says `receiving_file`'s. */
  stages: Partial<Record<UploadStage, string | null>>;
  /** The line once the lesson is prepared, while the player opens. */
  ready: string | null;
  /** Coming back to an upload still being prepared, in place of its stage line. */
  resumed: string | null;
  /** A lesson still being prepared, on its card on Home and Lessons. */
  card: string | null;
  /** The file could not be made into a lesson: refused, unreadable or failed. */
  couldNotPrepare: string | null;
  /** Nevo could not be reached. */
  unreachable: string | null;
  /** After a failure: the same file, or the same upload, again. */
  askAgain: string | null;
  /** After a failure: back to choosing, with nothing chosen. */
  again: string | null;
}

/**
 * The approved could-not-prepare sentence, whole (ME-C5, Teslim's /me spec,
 * and the server's own `failureReason` for a /me learner). Drawn only with
 * the support switch on, the address beneath it.
 */
export const COULD_NOT_PREPARE =
  "Nevo could not prepare this one. Try uploading it again, and if it still does not work, send it to us and we will look at it.";

export const ME_UPLOAD_WORDS: MeUploadWords = {
  entry: "Add a lesson",
  heading: "Add a lesson",
  choose: "Choose a file",
  types: null,
  subject: "Subject (optional)",
  send: "Prepare this lesson",
  preparing: null,
  stages: {
    receiving_file: "Receiving your file.",
    reading_document: "Reading your lesson.",
    finding_sections: "Working out the parts.",
    preparing_adaptations: "Getting it ready for you.",
    ready_to_assign: "Your lesson is ready.",
  },
  ready: "Your lesson is ready.",
  resumed: "Still being prepared. You can leave this page.",
  card: "Being prepared",
  couldNotPrepare: ME_SUPPORT ? COULD_NOT_PREPARE : null,
  unreachable: null,
  askAgain: "Try this file again",
  again: "Choose another file",
};

/** The five stages the server reports, in order (`UploadStage` at 67f0a00). */
export const ME_UPLOAD_STAGES = [
  "receiving_file",
  "reading_document",
  "finding_sections",
  "preparing_adaptations",
  "ready_to_assign",
] as const satisfies readonly UploadStage[];

/** A slot with something in it. Blank is not a word. */
export function said(word: string | null | undefined): word is string {
  return typeof word === "string" && word.trim() !== "";
}

/**
 * The words the flow cannot work without: a way in, a file chosen and sent,
 * a line for every stage it passes through, and the line it opens the lesson
 * on. Until all of them are in, the entry is not drawn and the route is not
 * there.
 */
export function uploadIsRuled(words: MeUploadWords): boolean {
  return (
    [words.entry, words.choose, words.send, words.ready].every(said) &&
    ME_UPLOAD_STAGES.every((stage) => said(words.stages[stage]))
  );
}
