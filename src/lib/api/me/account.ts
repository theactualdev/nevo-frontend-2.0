import { api } from "@/lib/api/client";

/**
 * Who a /me account is, as the server holds it.
 *
 * Every signed-in /me page asks this before it draws anything. The route
 * guard read a cookie this browser wrote, which says what the session was
 * when it was stored, not what the account is now.
 */

/**
 * A guardian's consent for a learner under 18 (`ConsentState.state`, e074d67).
 * `not_required` for an adult; `dormant` is the account after fourteen days
 * with no consent.
 */
export type GuardianConsentState = "not_required" | "outstanding" | "granted" | "dormant";

/** `ConsentState`. */
export interface GuardianConsent {
  required: boolean;
  state: GuardianConsentState;
}

/** `GET /api/v1/auth/me` (`WhoAmI`). */
export interface WhoAmI {
  userId: string;
  accountType: "school" | "individual";
  role: string;
  emailVerified: boolean;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  schoolId?: string | null;
  /** Null or absent for a school account. */
  consent?: GuardianConsent | null;
}

export const meAccountApi = {
  /** `GET /api/v1/auth/me`: who the stored session's account is. */
  whoAmI: () => api.get<WhoAmI>("/api/v1/auth/me"),
};
