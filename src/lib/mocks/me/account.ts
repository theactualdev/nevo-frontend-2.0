import type { MeSlice } from "./index";

/**
 * Sign-up, sign-in, who-am-I, consent and the guardian link, per scenario.
 * Filled as each screen is built.
 *
 * THE GUARDIAN WAIT (`/me/waiting`), as the backend seeds it at e074d67
 * (`harness/seed.py`): the guardian is `guardian.<scenario>@seed.nevo.example`,
 * named two days ago, or fifteen days ago past fourteen; nobody named has no
 * invitation at all. `GET /me/consent` leaves out every empty key
 * (`response_model_exclude_none`), so nobody named carries no contact and no
 * dates rather than nulls. Each send answers as the server does: the view
 * again, or 409 where there is nothing to send (`guardian_consent.py`).
 * Naming one (`POST /me/guardian-invite`) answers with the view as named; a
 * fixture cannot echo the address typed, so a test that needs it overrides.
 */

const GUARDIAN_DOMAIN = "seed.nevo.example";
const guardianOf = (scenario: string) => `guardian.${scenario}@${GUARDIAN_DOMAIN}`;

/** Named, no answer yet: uploads wait on consent. */
function waiting(scenario: string, invitedAt: string, dormantSince?: string) {
  return {
    required: true,
    state: dormantSince ? "dormant" : "outstanding",
    guardianContact: guardianOf(scenario),
    invitedAt,
    lastSentAt: invitedAt,
    ...(dormantSince ? { dormantSince } : {}),
    blocked: ["upload"],
    actions: ["resend_invite", "change_contact"],
  };
}

const refused = (status: number, code: string) => ({ __status: status, body: { detail: { code } } });

const NAMED_TWO_DAYS_AGO = "2026-12-01T09:00:00Z";
const NAMED_FIFTEEN_DAYS_AGO = "2026-11-18T09:00:00Z";
/** Fourteen days from the first nomination. */
const DORMANT_SINCE = "2026-12-02T09:00:00Z";

const guardianWaiting = waiting("under-18-guardian-waiting", NAMED_TWO_DAYS_AGO);
const pastFourteen = waiting(
  "under-18-guardian-past-fourteen-days",
  NAMED_FIFTEEN_DAYS_AGO,
  DORMANT_SINCE,
);
const midLesson = waiting("guardian-consents-mid-lesson", NAMED_TWO_DAYS_AGO);

export const accountSlice: MeSlice = {
  "under-18-guardian-waiting": {
    "GET /api/v1/me/consent": guardianWaiting,
    "POST /api/v1/me/guardian-invite/resend": guardianWaiting,
    "POST /api/v1/me/guardian-invite": guardianWaiting,
  },
  "under-18-no-guardian-named": {
    "GET /api/v1/me/consent": {
      required: true,
      state: "outstanding",
      blocked: ["upload"],
      actions: ["invite_guardian"],
    },
    "POST /api/v1/me/guardian-invite/resend": refused(409, "guardian_not_nominated"),
    "POST /api/v1/me/guardian-invite": waiting("under-18-no-guardian-named", NAMED_TWO_DAYS_AGO),
  },
  "under-18-guardian-past-fourteen-days": {
    "GET /api/v1/me/consent": pastFourteen,
    "POST /api/v1/me/guardian-invite/resend": pastFourteen,
    "POST /api/v1/me/guardian-invite": pastFourteen,
  },
  "under-18-guardian-consented": {
    "GET /api/v1/me/consent": { required: true, state: "granted", blocked: [], actions: [] },
    "POST /api/v1/me/guardian-invite/resend": refused(409, "consent_already_granted"),
  },
  "guardian-consents-mid-lesson": {
    "GET /api/v1/me/consent": midLesson,
    "POST /api/v1/me/guardian-invite/resend": midLesson,
  },
};
