import { api } from "../client";

/**
 * The guardian's two routes (`src/nevo/api/guardian_consent.py`, e074d67).
 *
 * PUBLIC: a link token and no session. The guardian never has an account, and
 * a guardian reading this on the learner's own phone is not the learner.
 */

/** `GET /api/v1/guardian/{token}`. 404 `guardian_link_invalid` for no such link. */
export interface GuardianLink {
  /** Absent when the learner's account is gone. */
  learnerFirstName?: string | null;
  state: "awaiting" | "consented" | "replaced";
  consentTypes: string[];
  noticeVersion: string;
}

/**
 * `POST /api/v1/guardian/{token}/consent`. Both ticks are sent as `true` and
 * only `true`: the server takes nothing else, because a lesson cannot be
 * prepared without the material leaving Nigeria.
 */
export interface GuardianConsentWrite {
  guardianName: string;
  guardianContact: string;
  relationship?: string;
  dataProcessing: true;
  crossBorderTransfer: true;
}

/** 200. 410 `guardian_link_replaced`; 404 `guardian_link_invalid`; 422 a field. */
export interface GuardianConsentResult {
  status: "consented" | "already_consented";
}

const path = (token: string) => `/api/v1/guardian/${encodeURIComponent(token)}`;

export const guardianApi = {
  link: (token: string) => api.get<GuardianLink>(path(token)),
  consent: (token: string, body: GuardianConsentWrite) =>
    api.post<GuardianConsentResult>(`${path(token)}/consent`, body),
};
