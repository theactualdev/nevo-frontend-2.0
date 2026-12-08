import { api } from "../client";

/**
 * /ME'S FORMS THAT TALK TO A PERSON: the enquiry (plan row 23) and the
 * waitlist (row 24; backend `nevo/api/me_calibration.py`, read at 67f0a00).
 * Neither makes an account, touches a tier, or needs a session.
 *
 * Every send is answered 202 `{status: "accepted"}`, a repeat from the same
 * address included, so the form never learns whether this one was new. The
 * server keeps the two differently:
 *  - the enquiry is recorded and emails the team. A repeat from the same
 *    address inside the server's window (`REPEAT_WINDOW`) is dropped rather
 *    than refused;
 *  - the waitlist keeps one row per address and emails nobody (backend
 *    9b46d9f, live from 936600b on 7 Dec). An address already on it is
 *    accepted and not added twice.
 */

/** Who is asking. Frame 60 draws no choice; see `enquiryBody` in `FormSlot` (ME-K11). */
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

/**
 * `WaitlistRequest`: the address (`EmailStr`, a 422 when it is not one) and,
 * when there is one, what they are studying - at most 2,000. Leave the note
 * out when it is blank.
 */
export interface MeWaitlistEntry {
  email: string;
  note?: string;
}

/** The longest note the server takes, for the field's `maxLength`. */
export const ME_WAITLIST_NOTE_MAX = 2000;

/**
 * THE WAITLIST'S OFF SWITCH (plan row 24). Once /me opens to individual
 * learners the waitlist stops being reachable - its own words tell a reader
 * Nevo is not open to them yet. Set this false at launch and /waitlist
 * redirects to /me (design waitlist/README.md, "It comes down at launch");
 * nothing links to it.
 *
 * Here, not beside the form: the page is a server component, and an export of
 * a "use client" module reaches it as a reference, never as the value.
 */
export const ME_WAITLIST_REACHABLE = true;

export const meFormsApi = {
  /** Send it to the team: 202 whatever the server does with it. */
  enquire: (enquiry: MeEnquiry) =>
    api.post<{ status: "accepted" }>("/api/v1/me/enquiry", enquiry),
  /** Put an address on the list: 202 whatever the server does with it. */
  joinWaitlist: (entry: MeWaitlistEntry) =>
    api.post<{ status: "accepted" }>("/api/v1/me/waitlist", entry),
};
