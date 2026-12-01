import { ApiError, apiErrorCode } from "./client";

/**
 * R9 (S5, live at backend b9142de, 1 Dec): a DEAD consent link - expired,
 * replaced by a newer send, or used - whose every type has been agreed answers
 * 410 `consent_already_given` on BOTH `GET /consents/parent/{token}` and
 * `POST /consents/parent/complete`, with this detail. It names no child and no
 * school. `parentAccountReady` means what it means on the read: true goes to
 * sign-in, false to the code that sets the account up.
 *
 * Its own module, not `parent.ts`: the parent screens' tests replace that
 * module wholesale, and this has to stay real under them.
 */
export interface ConsentAlreadyGivenDetail {
  consentTypes: string[];
  confirmedAt: string | null;
  parentContact: string;
  parentAccountReady: boolean;
}

/** The 410's detail, or null for any other failure. */
export function consentAlreadyGiven(e: unknown): ConsentAlreadyGivenDetail | null {
  if (!(e instanceof ApiError) || e.status !== 410) return null;
  if (apiErrorCode(e.detail) !== "consent_already_given") return null;
  const inner =
    ((e.detail as { detail?: unknown }).detail as Record<string, unknown> | undefined) ?? {};
  return {
    consentTypes: Array.isArray(inner.consentTypes)
      ? inner.consentTypes.filter((t): t is string => typeof t === "string")
      : [],
    confirmedAt: typeof inner.confirmedAt === "string" ? inner.confirmedAt : null,
    parentContact: typeof inner.parentContact === "string" ? inner.parentContact : "",
    parentAccountReady: inner.parentAccountReady === true,
  };
}
