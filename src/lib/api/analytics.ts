import { api } from "./client";

/**
 * School-wide analytics (D20 Cohort Analytics · SCRUM-65).
 *
 * AGGREGATE ONLY. Nothing on these routes names a student, and nothing here
 * may be joined back to one on an admin surface - the cohort screen's whole
 * claim to sit inside admin scope is that it shows the shape of a school, not
 * a child.
 *
 * These were previously typed as `unknown` under an "internal-only surface"
 * note. They are the admin proprietor's own reporting data, so they are typed
 * properly here and the note is retired.
 */

/** One period in the outcomes series - a week or a month, backend's choice. */
export interface OutcomePeriod {
  /** ISO date for the START of the period. */
  period: string;
  sessions: number;
  completedSessions: number;
  /** 0..1. */
  completionRate: number;
  averageAdaptations: number;
}

export interface SchoolOutcomes {
  schoolId: string;
  outcomes: OutcomePeriod[];
}

export interface SchoolHealth {
  schoolId: string;
  studentCount: number;
  activeStudentsLast30Days: number;
  completedLessonSessions: number;
  /** 0..1. */
  participationRate: number;
}

/**
 * School-wide concept mastery, dual-track.
 *
 * The same two tracks as the learner profile, one row per concept across every
 * learner: how well the school understands the idea, and the reading level the
 * material demands. A gap between them points at the text rather than the
 * concept, which is the most actionable thing on this screen.
 */
export interface SchoolConceptMastery {
  conceptId: string;
  conceptName: string | null;
  studentCount: number;
  masteryProbabilityConcept: number;
  masteryProbabilityReading: number;
}

/**
 * Counters describing how much adapting Nevo has actually done.
 *
 * NOT the four transformation INDICES D15b draws - see `ReportsView`. These are
 * volumes, and they are labelled as volumes.
 */
export interface TransformationMetrics {
  scope: string;
  studentCount: number;
  lessonsTransformed: number;
  transformationRuns: number;
  lessonSessions: number;
  adaptationsApplied: number;
  adaptationsPerSession: number;
}

/**
 * One school-wide figure, against the four weeks before it.
 *
 * `trend` IS THE SERVER'S JUDGEMENT, NOT A DIRECTION: "up" means better. For
 * time to finish a lesson, fewer minutes is "up". So a client says better or
 * behind, and never works out higher or lower for itself.
 */
export interface CohortIndicator {
  value: number;
  /** The same figure for the four weeks before; null when there were none. */
  previous: number | null;
  trend: "up" | "down" | "steady" | "unknown";
  learnerCount: number;
}

/** Labelled counts - for the school, how often a lesson's format changed. */
export interface CohortSeries {
  labels: string[];
  values: number[];
}

export interface CohortFlexibility {
  dimensions: CohortSeries[];
  learnerCount: number;
}

/** A figure Nevo cannot compute, and what it would take - never a number. */
export interface UnavailableIndicator {
  available?: false;
  reason: string;
  needed: string;
}

/**
 * `GET /api/metrics/transformation/school/{school_id}` (SCRUM-163).
 *
 * NAMED FOR WHAT IT MEASURES. D26 calls these Self-Regulation Index, Active
 * Learning Efficiency and Conceptual Flexibility; backend computes the share
 * of started lessons finished, the minutes a finished lesson took, and counts
 * of format changes, and says in its own code that each figure "is named for
 * what it measures rather than for the construct". The fields keep backend's
 * names; the screen does not.
 *
 * Below `reportingFloor` learners the figures are null and `suppressed` is
 * true, with `message` saying why: an average over a handful of children is
 * those children.
 */
export interface CohortTransformation {
  scope: "class" | "school" | "year_group";
  /** Null for a year group: there is no year-groups table, only a label. */
  scopeId: string | null;
  /** The year group the figures are for, as matched (T17); year group only. */
  yearGroup?: string | null;
  /**
   * What to print where a figure is withheld - "Too few to report" - set
   * only when something is (Teslim T17; Lydia: never a blank or a zero).
   */
  withheldLabel?: string | null;
  selfRegulation: CohortIndicator | null;
  calibration: UnavailableIndicator;
  flexibility: CohortFlexibility | null;
  efficiency: CohortIndicator | null;
  learnerCount: number;
  reportingFloor: number;
  suppressed: boolean;
  message?: string | null;
}

/** One concept the year-group counts can be read on (`GET /reports/concepts`). */
export interface ReportConcept {
  conceptId: string;
  conceptName: string;
}

/** The concepts a child in a year group has data on, by name: D09d's picker. */
export interface ReportConcepts {
  concepts: ReportConcept[];
}

/**
 * One year group's counts on a concept (S122). A child counts at EVERY level
 * they have reached (Lydia, 8 Dec §3); `notYet` is the children with data and
 * no level reached (§5); `reading` the children for whom reading is likely in
 * the way (§4). Whole numbers of children, never a share.
 */
export interface YearGroupLevelCounts {
  knowingAndUnderstanding: number;
  application: number;
  analysisAndEvaluation: number;
  notYet: number;
  reading: number;
}

/**
 * A row of D09d. Withheld (`suppressed`) when fewer than five children in the
 * year group have data on the concept: then there are no counts at all, so
 * nothing can be worked back out (S37), and `withheldLabel` - "Too few to
 * report" (§6) - is what the row says. Once a row shows, every count shows.
 */
export interface YearGroupCountsRow {
  yearGroup: string;
  suppressed: boolean;
  counts?: YearGroupLevelCounts | null;
  withheldLabel?: string | null;
}

/**
 * `GET /reports/concepts/{id}/year-groups`: a row per year group on the
 * school's active classes, in natural order (JSS 2 before JSS 10). `rows` is
 * empty when no child in any of them has data on the concept - the screen's
 * empty state, not a column of withheld rows.
 */
export interface ConceptYearGroups {
  conceptId: string;
  conceptName: string;
  rows: YearGroupCountsRow[];
}

export const analyticsApi = {
  /** Headline counts for the school. Also the source of `schoolId`. */
  getSchoolHealth: () => api.get<SchoolHealth>("/api/analytics/schools"),

  /** The period series behind the trend charts. */
  getOutcomes: (params?: { schoolId?: string }) =>
    api.get<SchoolOutcomes>("/api/analytics/outcomes", { params }),

  /** Dual-track mastery for the whole school. */
  getSchoolMastery: (schoolId: string) =>
    api.get<SchoolConceptMastery[]>(`/api/mastery/school/${schoolId}`),

  /**
   * How much transforming has happened. `scope` narrows it; omitted means the
   * whole school.
   */
  getTransformationMetrics: (params?: { scope?: string; cohortId?: string }) =>
    api.get<TransformationMetrics>("/api/transformation-metrics", { params }),

  /** The school's figures over the last four weeks. See `CohortTransformation`. */
  getSchoolTransformation: (schoolId: string) =>
    api.get<CohortTransformation>(`/api/metrics/transformation/school/${schoolId}`),

  /**
   * One year group's figures, over every learner in its classes (T17, live 21
   * Nov). The year group is the label on the school's classes, matched by the
   * server ignoring case and spaces.
   */
  getYearGroupTransformation: (yearGroup: string) =>
    api.get<CohortTransformation>(
      `/api/metrics/transformation/year-group/${encodeURIComponent(yearGroup)}`,
    ),

  /** D09d's picker: the concepts the year-group counts can be read on (S122). */
  getReportConcepts: () => api.get<ReportConcepts>("/api/v1/reports/concepts"),

  /** D09d: every year group's counts on one concept (S122). Staff only. */
  getConceptYearGroups: (conceptId: string) =>
    api.get<ConceptYearGroups>(
      `/api/v1/reports/concepts/${encodeURIComponent(conceptId)}/year-groups`,
    ),
};
