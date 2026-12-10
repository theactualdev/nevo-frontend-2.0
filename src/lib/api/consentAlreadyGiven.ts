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

/**
 * S90 (live e820f78, 9 Dec): a DEAD link whose parent agreed and later
 * withdrew answers 410 `consent_withdrawn` on the same read and complete,
 * with when it was withdrawn and whether the parent has an account. A fresh
 * link would be refused (`parent_already_refused`), so nothing may promise
 * one. Like R9's, it names no child and no school.
 */
export interface ConsentWithdrawnDetail {
  decidedAt: string | null;
  parentAccountReady: boolean;
}

/** The withdrawn link's 410 detail, or null for any other failure. */
export function consentWithdrawn(e: unknown): ConsentWithdrawnDetail | null {
  if (!(e instanceof ApiError) || e.status !== 410) return null;
  if (apiErrorCode(e.detail) !== "consent_withdrawn") return null;
  const inner =
    ((e.detail as { detail?: unknown }).detail as Record<string, unknown> | undefined) ?? {};
  return {
    decidedAt: typeof inner.decidedAt === "string" ? inner.decidedAt : null,
    parentAccountReady: inner.parentAccountReady === true,
  };
}

/**
 * L144 (Lydia, 8 Dec, her §26): her L111 words from the data page, back on a
 * withdrawn link's dead end - ONLY for a parent who has an account, which is
 * where it can be restored. The data page's second sentence ("Your school
 * cannot do it for you.") is not part of her answer, and would sit badly
 * after "Contact your child's school."
 */
export const RESTORE_FROM_ACCOUNT =
  "If you change your mind, you can restore this yourself from your account.";
