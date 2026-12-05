import { api } from "../client";

/**
 * /ME'S FORMS THAT TALK TO A PERSON: the enquiry (plan row 23; backend
 * e074d67, `nevo/api/me_calibration.py`). It makes no account, touches no
 * tier, and needs no session - the server records it and emails the team.
 *
 * Every send is answered 202 `{status: "accepted"}`, a repeat from the same
 * address included: the server drops repeats inside its window rather than
 * refusing them, so the form never learns whether this one was new.
 */

/** Who is asking. Frame 60 draws no choice; see `MeEnquiry` (ME-K11). */
export type MeEnquiryWho =
  | "learner"
  | "lesson_teacher"
  | "tutorial_centre"
  | "school"
  | "other";

/**
 * `EnquiryRequest`. `email` is checked by the server (`EmailStr`, a 422 when
 * it is not an address); `name` is 1 to 255 characters when sent, `note` at
 * most 2,000. Leave out what is blank - an empty name is a 422.
 */
export interface MeEnquiry {
  email: string;
  who: MeEnquiryWho;
  name?: string;
  note?: string;
}

/** The longest name and note the server takes, for the fields' `maxLength`. */
export const ME_ENQUIRY_NAME_MAX = 255;
export const ME_ENQUIRY_NOTE_MAX = 2000;

export const meFormsApi = {
  /** Send it to the team: 202 whatever the server does with it. */
  enquire: (enquiry: MeEnquiry) =>
    api.post<{ status: "accepted" }>("/api/v1/me/enquiry", enquiry),
};
