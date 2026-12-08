import { api } from "./client";
import type { ConsentType } from "./consents";

/**
 * L40 / T20 (Lydia, 25 Nov; backend e074d67, live 3 Dec): a link that
 * withdraws one consent - 30 days (the consent link's own lifetime), single
 * use, recorded against the consent it belongs to. Lydia, 2 Dec (L133): it
 * goes in the consent email and is on the parent's page.
 *
 * This is the ONLY route the withdraw page uses. The consent link's own
 * rights route (`POST /parent/{token}/rights`) withdraws with no check on
 * who gave the consent (S89, open), so nothing new leans on it.
 */
export type WithdrawLinkState = "usable" | "used" | "expired" | "already_withdrawn";

export interface WithdrawLink {
  consentType: ConsentType;
  studentId: string;
  studentFirstName: string | null;
  /** True when withdrawing this consent stops the child using Nevo. */
  stopsAccess: boolean;
  /** used: see `usedAt`; expired: 30 days on; already_withdrawn: some other way first. */
  state: WithdrawLinkState;
  expiresAt: string;
  usedAt: string | null;
  /** The rights-log entry the withdrawal made, on the POST that used it. */
  requestId: string | null;
}

export const withdrawLinksApi = {
  /** `GET /consents/withdraw-links/{token}` - 404 for a token it doesn't know. */
  read: (token: string) =>
    api.get<WithdrawLink>(`/api/v1/consents/withdraw-links/${encodeURIComponent(token)}`),
  /**
   * `POST /consents/withdraw-links/{token}` - withdraws that one consent.
   * 409 `withdraw_link_used` / `consent_already_withdrawn`, 410
   * `withdraw_link_expired`. No reason is sent: D01c's Withdraw never asks one.
   */
  withdraw: (token: string) =>
    api.post<WithdrawLink>(`/api/v1/consents/withdraw-links/${encodeURIComponent(token)}`, {}),
};
