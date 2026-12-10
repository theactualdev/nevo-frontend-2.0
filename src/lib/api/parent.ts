import { api } from "./client";
import type {
  ConsentStatus,
  ConsentType,
  ParentContactMethod,
} from "./consents";

/**
 * Re-exported, not re-declared. It lived here and was declared in
 * `consents.ts` too; the two drifted, and the copy here is the one that went
 * on asserting a two-member enum after the contract had dropped to one.
 */
export type { ParentContactMethod } from "./consents";
import type { LoginResponse } from "./auth";

/**
 * The parent action pages (D01b consent, D01c data management; SCRUM-80).
 *
 * PUBLIC and TOKENISED. A parent never signs in: the link arrives in the
 * notice email that fires when their child completes signup, and the token
 * identifies one parent/child pair. That is deliberate - requiring an account
 * to exercise a data right would put a login between a parent and a statutory
 * entitlement.
 *
 * WHY THIS EXISTS AT ALL. Section 31 of the NDPA 2023 requires that a parent
 * has a direct route to review, object and withdraw. SCRUM-80 records legal
 * review confirming it must be in place before launch, so this is a condition
 * of shipping rather than a feature.
 *
 * The school collects consent through its own process and warrants it in the
 * Data Sharing Agreement; Nevo sends an informational notice and provides
 * these pages. Design ruled on 7 Sep that the notice never blocks a child.
 */

/**
 * The rights, from the deployed `ParentRightType` enum. `restore_consent` is
 * the signed-in parent's own way back after a withdrawal (`.../restore`); the
 * emailed link deliberately can't do it.
 *
 * These used to be undiscoverable - `requestType` was a bare `string` and the
 * only way to learn the values was to send a bad one and read the rejection.
 * The schema enumerates them now, so this union is checkable rather than
 * remembered.
 */
export type ParentRightType = "request_data" | "object" | "withdraw_consent" | "restore_consent";

/**
 * What a parent must be told before they can consent informedly
 * (`ParentConsentInvitationResponse`). Every field is required by the schema;
 * the nullable ones are nullable in themselves, not optional.
 */
export interface ParentInvitation {
  invitationId: string;
  /** The child's first name. D01c is written throughout in this name. */
  studentFirstName: string;
  schoolName: string;
  /**
   * BOTH ARE NULL FOR MOST SCHOOLS TODAY. They come from the school's billing
   * contact, which is the only structured school contact stored, and most
   * schools have not filled it in. Anything that offers "contact your school"
   * needs a fallback rather than a blank or a dead link.
   */
  schoolPhone: string | null;
  schoolEmail: string | null;
  parentName: string;
  /**
   * THE CONTACT THE SCHOOL ENTERED, and the only one a code may be sent to on
   * this path. Backend, 11 Sep: "with a token present, the contact must be the
   * one the school entered - a link holder can't redirect a code to an address
   * they chose." So this is a security boundary, not a convenience.
   *
   * Both landed 11 Sep after being raised as missing. `parentContactMethod`
   * used to decide whether the screen said "Check your email" or "Check your
   * phone"; SCRUM-162 settled that there is only ever one answer, so nothing
   * branches on it now. It is kept because it is what a consent record STATES
   * about how the parent was reached - a fact, not a switch.
   */
  parentContact: string;
  parentContactMethod: ParentContactMethod;
  status: ConsentStatus;
  /**
   * What THIS invitation asks for, and what is now sent as `grantedTypes`.
   *
   * `ConsentType` has FOUR members since 21 Sep, but the invitation path only
   * ever requests `data_processing` today - camera, offline storage and
   * cross-border transfer are modelled and never asked for. So D01b's single
   * "Yes" grants exactly what is in here, which is currently one thing.
   *
   * That "currently" is load-bearing. The contract now says each type is
   * "asked and answered on its own", and this screen has one button - so the
   * day an invitation arrives carrying two, the single Yes starts recording a
   * consent nobody was separately asked for. Raised at the call site.
   */
  consentTypes: ConsentType[];
  expiresAt: string;
  /** When the parent decided, null while they have not. */
  decidedAt: string | null;
  /**
   * S62 (live b9142de, 1 Dec): set while the parent's "not now" stands -
   * `status` is still `pending` - and null once they agree or if they never
   * declined. A decline no longer uses the link up. Absent from a server
   * before S62.
   */
  declinedAt?: string | null;
  /**
   * This guardian can sign in today: the account is active and not
   * deactivated (S36, live 30 Nov at backend 90772ae). Until then it was true
   * for every parent who consented, since consent links an INVITED account
   * with no way in. Ready -> D01h and sign-in; not ready -> D01e's setup offer.
   */
  parentAccountReady?: boolean;
  /**
   * Where the child's date-of-birth check stands, or null when none was
   * raised (most children). `mismatch` is the one that holds the child.
   */
  ageCheck?: "matched" | "mismatch" | "resolved" | "awaiting_parent" | null;
  /** Why it holds - `enrolled_age_band_unavailable` is a roster gap. */
  ageCheckHoldReasons?: string[];
  /**
   * Whether THIS link's guardian may withdraw the consent (S89, live a5b5804,
   * 9 Dec). False when another guardian gave it: only they can take it back,
   * and the rights route refuses with 403 consent_belongs_to_another_guardian.
   * Withdraw is left out when false. Absent from a server before S89.
   */
  canWithdraw?: boolean;
}

/**
 * 200 of POST /api/v1/consents/parent/complete — the moment consent is given.
 *
 * `confirmedTypes` is what was ACTUALLY recorded, which need not be every type
 * the invitation asked for. Snake_case here and camelCase on the invitation
 * read: the two endpoints disagree and the wire is the wire.
 */
export interface ParentConsentCompletion {
  invitationId: string;
  parentLinkId: string;
  parentId: string;
  studentId: string;
  confirmedTypes: ConsentType[];
  completedAt: string;
  /**
   * Where a copy of the decision was actually sent, or null if none was.
   *
   * The frame ends with "a copy has been sent to your phone". For a while
   * nothing sent one, so the line was withheld rather than promise a receipt
   * that did not exist. Completion queues one now, and this field is what makes
   * the line safe to render: it says whether there IS a copy, and by which
   * route, so the screen never guesses.
   */
  receiptSentTo: ParentContactMethod | null;
  /**
   * Whether giving consent created the parent's account (9 Oct handoff, item
   * 14). It does, and says so; sign-in is switched on only once the parent
   * verifies a code or sets a password (`parentAccountReady`). An older answer
   * carries neither, and then the screen claims no account.
   */
  parentAccountCreated?: boolean;
  parentAccountReady?: boolean;
  /**
   * Where the date-of-birth check stands once consent is recorded
   * (`matched | mismatch | resolved | awaiting_parent`). Only `matched` and
   * `resolved` leave the child free to start; anything else may hold them.
   */
  ageCheck?: "matched" | "mismatch" | "resolved" | "awaiting_parent";
}


/**
 * The `code` out of `{detail: {code, message}}`, or null if the body is not
 * that shape.
 *
 * A named function rather than inline narrowing because two different 409s
 * come back from account creation and they mean opposite things to a parent:
 * one says "you already did this", the other says "we cannot do this for a
 * phone number". Collapsing them into a single "conflict" would tell an
 * SMS-only parent to go and find a password they never set.
 *
 * `ApiError.detail` is the whole parsed body, so the code sits one level in.
 * Same shape `tosseErrorMessage` narrows.
 */
export { apiErrorCode } from "./client";

/**
 * 202 of POST /api/v1/auth/parent/request-code.
 *
 * ALWAYS 202, whether or not the contact is one Nevo knows, and that is the
 * point. Backend's own words: "A 'we could not find an account' reply on a
 * surface tied to named children is a way to find out which families use Nevo,
 * one address at a time." A throttled send answers identically too, so a
 * caller cannot probe the rate limit either.
 *
 * So there is NOTHING here for a screen to branch on. Do not write a
 * "we don't recognise that" state; there is no signal that could drive one.
 */
export interface ParentCodeSent {
  sent?: boolean;
  /** ISO 8601. The code's ten-minute window. */
  expiresAt: string;
}

/** One consent a signed-in parent holds for one child (`ConsentHeld`). */
export interface ConsentHeld {
  consentType: ConsentType;
  status: ConsentStatus;
  decidedAt: string | null;
  /** Whether withdrawing this one suspends the child's account. */
  stopsAccess: boolean;
  /**
   * S44 (live at backend b9142de, 1 Dec): true only for a WITHDRAWN consent
   * whose child has no data purge scheduled, run or anonymised; false
   * otherwise. With `canWithdraw` it decides "give permission again" - both
   * true, or no restore (the restore route answers 409
   * `consent_not_restorable` past that point). Withdrawn and false is "past
   * the point of restoring" (Lydia, 1 Dec, L111). Only this signed-in read
   * carries it; the consent link's read does not.
   */
  restorable?: boolean;
  /**
   * Whether THIS parent may withdraw it (SCRUM-306): the guardian who gave it,
   * or the linked adult the school recorded as holder of a paper form. A
   * guardian added afterwards sees it and can't withdraw it.
   */
  canWithdraw: boolean;
}

/** `GET /api/v1/parents/me/consents`: what a signed-in parent agreed to, per child. */
export interface ChildConsents {
  studentId: string;
  studentFirstName: string | null;
  consents: ConsentHeld[];
}

/** What a signed-in parent's right came back as (`RightOutcome`). */
export interface RightOutcome {
  requestId: string;
  requestType: ParentRightType;
  studentId: string;
  effect: string;
  withdrawnTypes?: ConsentType[];
  restoredTypes?: ConsentType[];
  recordedAt: string;
}

/** One child a signed-in parent is linked to. */
export interface ParentChild {
  studentId: string;
  firstName: string | null;
  lastName: string | null;
  status: string;
  schoolId: string;
  schoolName: string;
  /**
   * S12 (backend 5976fba, live 3 Dec): the child's classes by name, the same
   * for every guardian (Lydia's L130: what gates a guardian is consent, not the
   * order they arrived in). Absent from a server before S12.
   */
  classNames?: string[];
  /**
   * S12: true when the child's account is active and data-processing consent
   * is confirmed - D01g's "Lessons · Open". Defaults to false in the spec.
   */
  lessonsOpen?: boolean;
}

/**
 * What kind of week the window was (`WindowState`). Backend: "An empty week
 * means three different things and the front end draws three different
 * screens. Deciding which is ours."
 */
export type ProgressWindowState = "in_term" | "in_break" | "terms_not_set";

/** Monday to Sunday, in Lagos. `inProgress` is the week still under way. */
export interface ProgressWindow {
  startsOn: string;
  endsOn: string;
  state: ProgressWindowState;
  inProgress: boolean;
  /**
   * `since_setup` when the school never set its term dates (14 Oct): the
   * figures then cover everything since the school set up Nevo, not a week.
   * Absent on an older answer, which was always a week.
   */
  kind?: "week" | "since_setup";
}

/**
 * One subject's week for one child. "Counts and concept names. There is
 * deliberately no field for a score, an index, a percentile or a rating, and
 * none for any figure about another child."
 */
export interface SubjectProgress {
  subjectId: string;
  subjectName: string;
  /** `not_started`: the class holds the subject and no lesson has arrived. */
  state: "active" | "not_started";
  covered: string[];
  masteredThisWindow: string[];
  /** Typed because it is sent; D02 draws no line for it yet. */
  stillWorkingOn: string[];
  /** Mastered before this window: the "up from 4 last week". */
  masteredBeforeWindow: number;
  /** Every topic mastered so far, the server's own total (14 Oct). */
  masteredSoFar?: number;
  /** When this child last had a lesson in this subject; null if never (14 Oct). */
  lastLessonAt?: string | null;
}

/** D02's portal home for one child (`GET .../subject-progress`). */
export interface ChildSubjectProgress {
  studentId: string;
  window: ProgressWindow;
  subjects: SubjectProgress[];
}

/** 202 of POST /api/v1/parent/{token}/rights. */
export interface ParentRightReceipt {
  requestId: string;
  requestType: ParentRightType;
  status: string;
  /**
   * Whether the reason was actually stored. The endpoint used to accept and
   * silently drop extra fields, so this flag is the contract's own answer to
   * "did my words go anywhere" - surface a hedge if it comes back false with a
   * reason attached, rather than promising it was recorded.
   */
  reasonRecorded: boolean;
}

/**
 * `GET /parents/me/children/{id}/learning-evidence`. A concept is
 * "strengthened" when the server's own marking of the child's practice
 * crossed its mastery line - a fact about this child against themself, with
 * no number exposed. `scheduledReturns` and `outOfSchoolLearning` are read
 * but not drawn yet (D02b doesn't use them).
 */
export interface ParentLearningEvidence {
  studentId: string;
  strengthenedConcepts: {
    conceptId: string;
    conceptName: string;
    recordedAt: string;
    source?: "server_marked_practice";
  }[];
  scheduledReturns: { conceptId: string; conceptName: string; dueAt: string }[];
  outOfSchoolLearning: {
    conceptId: string;
    conceptName: string;
    activityKind: string;
    recordedAt: string;
    source?: "learner_report";
  }[];
  /**
   * S57 (live b9142de, 1 Dec): this guardian's PREVIOUS visit, null the first
   * time. Each read records a visit unless it asks `markViewed=false`.
   */
  lastViewedAt?: string | null;
}

export const parentApi = {
  /**
   * Resolve the token to the child, the school and the current decision.
   *
   * 404 for unknown, revoked or expired. An ALREADY-DECIDED link still
   * resolves, which is the point: a parent who withdrew gets
   * `status: "withdrawn"` and a `decidedAt` instead of being offered the
   * withdrawal actions a second time.
   */
  getInvitation: (token: string) =>
    api.get<ParentInvitation>(
      `/api/v1/consents/parent/${encodeURIComponent(token)}`,
    ),

  /**
   * Give consent (D01b). The token is the whole request — there is nothing to
   * choose, because design ruled one blanket consent and one tap, and the
   * invitation already carries which `consentTypes` it covers.
   *
   * This is the call that creates the parent account and flips the school's
   * roster row to Confirmed, so it is the single consequential action on that
   * screen. Unauthenticated, like everything else a parent touches.
   */
  /**
   * BREAKING CHANGE, 21 Sep: `grantedTypes` is now REQUIRED.
   *
   * `CompleteParentConsentRequest` requires `{token, grantedTypes}`, and this
   * sent `{token}` alone — so every parent tapping "Yes" was getting a 422 and
   * no consent was being recorded anywhere. Caught by `npm run contract`, not
   * by a person, which is the argument for that gate.
   *
   * What is sent is the invitation's OWN `consentTypes` — the types the school
   * asked about — so nothing about what a parent grants changes. Backend used
   * to infer exactly this list from the token; it now wants it stated.
   *
   * RAISED, NOT RESOLVED: the new `ConsentType` description says *"Each is
   * asked and answered on its own. A parent agreeing to their child using Nevo
   * has not thereby agreed to anything else"* — which contradicts design's
   * 7 Sep one-blanket-consent-one-tap ruling that `ParentConsent` is built on.
   * It does not bite today because the invitation path only ever requests
   * `data_processing`, so one tap grants one thing. It WILL bite the first
   * time an invitation carries two. See the raise in `ParentConsent.tsx`.
   */
  /*
   * THE CHILD'S DATE OF BIRTH (D01b, design 1397ec4; Lydia 4 Nov): asked
   * before consent and checked by the server against the school's record. An
   * ISO "YYYY-MM-DD", optional in the contract and sent whenever given. A
   * missing date never holds a child (Teslim ef7745c); what the check found
   * comes back as `ageCheck`.
   */
  completeConsent: (
    token: string,
    grantedTypes: ConsentType[],
    childDateOfBirth?: string,
    /**
     * The parent's own name, as they typed it (L115, Lydia 1 Dec): optional,
     * kept on the consent record as `parent_name_on_form` - the name of who
     * consented, in their spelling rather than the school's.
     */
    parentName?: string,
  ) =>
    api.post<ParentConsentCompletion>("/api/v1/consents/parent/complete", {
      token,
      grantedTypes,
      ...(childDateOfBirth ? { childDateOfBirth } : {}),
      ...(parentName ? { parentName } : {}),
    }),

  /**
   * Turn the parent record consent already created into an account they can
   * sign in with (D01b's "Set up my parent account").
   *
   * The TOKEN is the authorisation - it went to that parent, for that child -
   * so this is unauthenticated like everything else a parent touches, and the
   * response carries a session so they are signed in without a second step.
   *
   * 404 for an unknown, expired or already-used link. 409 if the account is
   * already active: a live credential is not reset from a link that might be
   * sitting in an old message. 409 `parent_contact_not_email` for a parent
   * whose consent went by SMS, because password login is email-only - see
   * `ParentConsent` for how that is surfaced.
   */
  /**
   * Send a sign-in code to the contact the school holds.
   *
   * REPLACES `createAccount`, which posted a password to
   * `POST /consents/parent/{token}/account`. That endpoint and
   * `POST /auth/login/parent` were both removed on 11 Sep - "gone, not
   * deprecated. Nothing on the parent path takes a password." This is the
   * replacement, and it is the better shape: a password login was email-only,
   * which stranded every SMS-first family. A code goes wherever the school's
   * contact points.
   *
   * `token` is optional on the contract but always sent from the consent flow:
   * it binds the code to the invitation, so a link holder cannot have the code
   * delivered somewhere of their choosing.
   */
  requestCode: (contact: string, token?: string) =>
    api.post<ParentCodeSent>("/api/v1/auth/parent/request-code", {
      contact,
      ...(token ? { token } : {}),
    }),

  /**
   * Exchange a code for a session - "the same shape every other login
   * returns", so `LoginResponse` is reused rather than restated.
   *
   * ONE FAILURE CODE, `code_invalid`, covering both wrong and expired. That is
   * deliberate and must not be split in the UI: telling a caller their guess
   * was structurally right but late narrows the search, and "expired" confirms
   * a code was issued at all, which confirms the contact is known.
   */
  verifyCode: (contact: string, code: string) =>
    api.post<LoginResponse>("/api/v1/auth/parent/verify-code", {
      contact,
      code,
    }),

  /** The signed-in parent's own children. 403 for any non-parent role. */
  myChildren: () => api.get<ParentChild[]>("/api/v1/parents/me/children"),

  /** D01c for a signed-in parent (L6, 14 Oct): the same three rights, per child. */
  myConsents: () => api.get<ChildConsents[]>("/api/v1/parents/me/consents"),
  myWithdraw: (studentId: string, reason?: string) =>
    api.post<RightOutcome>("/api/v1/parents/me/consents/withdraw", reason ? { studentId, reason } : { studentId }),
  /**
   * Give back a consent this parent withdrew (`POST .../consents/restore`).
   * The way back is the parent's own, like the way out: the school cannot do
   * it (SCRUM-321, Lydia's D01c comment, 7 Nov). Refused with 403 for a
   * guardian who isn't the one who gave it, as withdrawal is.
   */
  myRestore: (studentId: string) =>
    api.post<RightOutcome>("/api/v1/parents/me/consents/restore", { studentId }),
  myObjection: (studentId: string, reason?: string) =>
    api.post<RightOutcome>("/api/v1/parents/me/objections", reason ? { studentId, reason } : { studentId }),
  myDataRequest: (studentId: string) =>
    api.post<RightOutcome>("/api/v1/parents/me/data-requests", { studentId }),

  /**
   * D02's portal home: this week, by subject, for one child.
   *
   * REPLACES `childGrowth` (`.../growth`), which drew D15d - four named
   * dimensions with a trend on each, per named child. Design struck D15d on
   * 20 Sep: "a score about a named child, the thing the architecture exists to
   * prevent." It was still the signed-in parent's home.
   */
  subjectProgress: (studentId: string) =>
    api.get<ChildSubjectProgress>(
      `/api/v1/parents/me/children/${encodeURIComponent(studentId)}/subject-progress`,
    ),

  /**
   * D02b's read (live since the levels migration, 5 Nov): what this child has
   * strengthened, by the server's own marking - all-time, the latest 100. No
   * window, no subject per concept and no number on any of it.
   */
  learningEvidence: (studentId: string, opts: { markViewed?: boolean } = {}) =>
    api.get<ParentLearningEvidence>(
      `/api/v1/parents/me/children/${encodeURIComponent(studentId)}/learning-evidence`,
      {
        // S57: a look that isn't the parent's visit - the home deciding
        // whether to offer the way in - must not move "since you last looked".
        // A param, not in the path, so the contract check reads the route
        // literally; undefined is left off the query.
        params: { markViewed: opts.markViewed === false ? false : undefined },
      },
    ),

  /**
   * Exercise one right on behalf of the child named by the token.
   *
   * `reason` is persisted now (up to 2000 chars) and the response confirms it
   * with `reasonRecorded`. It previously did not exist: the endpoint accepted
   * any extra field and dropped it, so the page deliberately offered no
   * textarea rather than posting a parent's concern into silence.
   */
  exerciseRight: (
    token: string,
    requestType: ParentRightType,
    reason?: string,
  ) =>
    api.post<ParentRightReceipt>(
      `/api/v1/parent/${encodeURIComponent(token)}/rights`,
      reason?.trim() ? { requestType, reason: reason.trim() } : { requestType },
    ),
};
