import { api } from "../client";

/**
 * /me's mastery and progress (`src/nevo/api/me_mastery.py`, e074d67). Both
 * are self-scoped: neither takes a learner id.
 *
 * THE LEVELS ARE THE SERVER'S NAMES (ME-K2): `knowing_and_understanding`,
 * `application`, `analysis_and_evaluation` - not the spec's shorter ones.
 * What a learner reads them as waits on ME-R4, so nothing here names them.
 */

export type MeLevel = "knowing_and_understanding" | "application" | "analysis_and_evaluation";

/** Where a learner is on one level of one concept. */
export type MeLevelState = "reached" | "working" | "not";

/** One concept in `GET /api/v1/me/mastery`. */
export interface MeConcept {
  conceptId: string;
  conceptName: string;
  /** The highest level reached. Absent until the first is. */
  level?: MeLevel;
  /** The next level. Absent once the last is reached. */
  workingTowards?: MeLevel;
  /** One entry per level something was observed at. No entry is not `not`. */
  levels: Partial<Record<MeLevel, MeLevelState>>;
}

/** `GET /api/v1/me/mastery`: free on every tier. */
export interface MeMastery {
  concepts: MeConcept[];
}

/** One level reached, on the paid timeline. */
export interface MeLevelReached {
  conceptId: string;
  conceptName: string;
  level: MeLevel;
  reachedAt: string;
}

/**
 * `GET /api/v1/me/progress`: progress across time. On the free tier a 200
 * with `locked: true` and the tier that unlocks it; otherwise the window
 * (the last 90 days, or everything on the top tier) and what was reached in it.
 */
export interface MeProgress {
  locked: boolean;
  unlocksWith?: string;
  window?: "rolling" | "full";
  since?: string;
  events?: MeLevelReached[];
}

export const meProgressApi = {
  mastery: () => api.get<MeMastery>("/api/v1/me/mastery"),
  progress: () => api.get<MeProgress>("/api/v1/me/progress"),
};
