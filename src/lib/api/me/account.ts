import { api } from "../client";
import type { LoginResponse } from "../auth";
import { setSession } from "@/lib/auth/session";

/**
 * /ME'S ACCOUNT CALLS: signing up, the emailed code, which kind of account is
 * signed in, and the guardian wait (plan section B rows 2, 3 and 7; backend
 * e074d67, `nevo/api/individual_auth.py` and `nevo/api/guardian_consent.py`).
 *
 * Signing in and asking for a password reset are the school's own calls, and
 * stay in `lib/api/auth.ts`: `authApi.loginPassword` and
 * `authApi.requestPasswordReset` answer a /me account the same way.
 *
 * REFUSALS ARE READ BY `detail.code`, never by the status alone (spec, section
 * 2). They are typed here from the backend's own code, and since ME-K3 and
 * ME-K5 each is declared in the OpenAPI document too (matched, 11 Dec):
 *
 *  - `too_many_attempts` (429) on the code, sign-in and both guardian sends,
 *    always with `retryAt`. See `components/me/account/useServerPause`.
 *  - `verification_code_invalid` (400): one message for a wrong code and an
 *    expired one - the server does not say which.
 *  - `email_unverified` (403) from `authApi.loginPassword`: the password was
 *    right and the address never proven.
 *  - `guardian_contact_is_learner` (422), `consent_not_required` and
 *    `consent_already_granted` (409) from naming a guardian;
 *    `guardian_not_nominated` (409) from sending again with nobody named.
 *
 * A 404 with no code from register, the code or its resend means /me sign-up
 * is switched off on the server (`me_registration_enabled`), not a missing
 * page.
 */

/** `RegisterRequest`. `acceptTerms` is `const: true`: unticked, nothing is sent. */
export interface MeRegistration {
  firstName: string;
  email: string;
  password: string;
  /** `YYYY-MM-DD`, as typed. The server alone decides what an age means. */
  dateOfBirth: string;
  acceptTerms: true;
}

/** `ConsentState`, on `WhoAmI`: the headline; `GET /me/consent` has the rest. */
export interface MeConsentHeadline {
  /** False for an adult. */
  required: boolean;
  state: MeConsentStateName;
}

export type MeConsentStateName =
  | "not_required"
  | "outstanding"
  | "granted"
  | "dormant";

/** `GET /auth/me`: who is signed in, and which kind of account it is. */
const WHO_AM_I = "/api/v1/auth/me";

/**
 * `WhoAmI` (`GET /auth/me`). A /me account omits the school's keys rather than
 * sending them empty, so `schoolId` is ABSENT on /me, never null.
 */
export interface MeWhoAmI {
  userId: string;
  accountType: "school" | "individual";
  role: string;
  emailVerified: boolean;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  schoolId?: string | null;
  consent?: MeConsentHeadline | null;
}

/**
 * `ConsentResponse` (`GET /me/consent` and both guardian sends).
 *
 * The waiting screen draws its buttons from `actions` and what is held back
 * from `blocked` - never from `state` (plan, admin lane 8): `actions` is
 * `["resend_invite", "change_contact"]` once a guardian is named, and
 * `["invite_guardian"]` while nobody is.
 */
export interface MeConsent {
  required: boolean;
  state: MeConsentStateName;
  guardianContact?: string | null;
  invitedAt?: string | null;
  lastSentAt?: string | null;
  /** Set once fourteen days have passed unanswered. */
  dormantSince?: string | null;
  blocked: string[];
  actions: string[];
}

export const meAccountApi = {
  /**
   * Create the account. Always 202 - the same for an address that already
   * has an account, so the screen can never say which - and the code goes by
   * email. A guardian's address is NEVER sent here: it is held by the app and
   * sent with `inviteGuardian` once the code is in (spec, section 4).
   */
  register: (body: MeRegistration) =>
    api.post<unknown>("/api/v1/auth/register", body).then(() => undefined),

  /**
   * The six digits from the email. 200 is a session - `SessionResponse`, the
   * login shape - which the door stores; this call stores nothing.
   */
  verifyEmail: (body: { email: string; code: string }) =>
    api.post<LoginResponse>("/api/v1/auth/verify-email", body),

  /**
   * Send a fresh code. Always 202, and since e820f78 the 202 carries
   * `resendAfterSeconds`, the same for every address (ME-K9). It is not read:
   * Lydia's M6 (8 Dec) keeps "Send a new code" with no countdown, ruled
   * knowing the limit (one every 2 minutes, five a day).
   */
  resendCode: (email: string) =>
    api
      .post<unknown>("/api/v1/auth/verify-email/resend", { email })
      .then(() => undefined),

  /**
   * Which kind of account this session is, and whether the address is proven.
   * Given a token, asked as that token rather than the stored session's: a
   * door asks before it stores (`storeMeSession`).
   */
  whoAmI: (token?: string) =>
    token
      ? api.get<MeWhoAmI>(WHO_AM_I, {
          headers: { Authorization: `Bearer ${token}` },
        })
      : api.get<MeWhoAmI>(WHO_AM_I),

  /** Where the guardian's consent stands, and what the learner can do about it. */
  consent: () => api.get<MeConsent>("/api/v1/me/consent"),

  /**
   * Name a guardian, or change the one named: 201. A change kills the old
   * link at once.
   */
  inviteGuardian: (contact: string) =>
    api.post<MeConsent>("/api/v1/me/guardian-invite", { contact }),

  resendGuardianInvite: () => resendGuardianInvite(),
};

/**
 * Send the guardian's link again. Exported on its own because the upload's
 * consent panel (teacher lane) calls it as well as the waiting screen.
 */
export function resendGuardianInvite(): Promise<MeConsent> {
  return api.post<MeConsent>("/api/v1/me/guardian-invite/resend");
}

/**
 * STORING A /ME SESSION (plan, shared piece 2; the guard is the /me seam's).
 * A /me learner's role is "student", exactly as a school child's is, so the
 * door that gets a token - the code screen, or sign-in - asks `GET /auth/me`
 * which kind of account it is, as that token, and then stores the session
 * once, with its account type. Only then can the guard keep it on /me.
 *
 * ASKED BEFORE IT IS STORED (Hub, 5 Dec). Stored first, the session was a
 * school student's until the answer came, and the root providers read that
 * one's settings and notifications, routes that answer a /me account 403
 * (`AccessibilityContext`, `NotificationContext`).
 *
 * Returns who signed in, so the door can branch on `consent` (and turn a
 * school account away). If the question fails the token is still stored, with
 * no account type: the guard reads that as a school session, which /me's own
 * pages refuse - so the door asks again rather than going on.
 */
export async function storeMeSession(login: LoginResponse): Promise<MeWhoAmI> {
  const session = {
    token: login.accessToken,
    expiresAt: login.expiresAt,
    userId: login.userId,
    role: login.role,
  };
  const who = await meAccountApi
    .whoAmI(session.token)
    .catch((cause: unknown) => {
      setSession(session);
      throw cause;
    });
  setSession({ ...session, accountType: who.accountType });
  return who;
}
