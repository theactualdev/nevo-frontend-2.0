import { api } from "../client";

/**
 * /me's library: what a learner has used this month, and why an upload was
 * refused.
 *
 * The refusal bodies are typed here by hand from the backend at e074d67:
 * `src/nevo/api/product_learning.py` `_upload_refusal` and
 * `src/nevo/me/usage.py`. Since ME-K3 and ME-K5 the OpenAPI document
 * declares them as final (`UploadRefusal`), and these match it (11 Dec).
 */

/**
 * One of the learner's own lessons in `GET /api/v1/lessons`, as a /me account
 * reads it (`_individual_lessons`, e074d67): `LessonSummaryResponse` with the
 * school's keys OMITTED, not empty - no assignments, classes, author or
 * review state. Newest first.
 *
 * `status` is the PREPARATION's, not the learner's. The learner's own is
 * `progress` (ME-K18, 0cc6e3a): not started, in progress or finished, with
 * no fraction - so a mark and a line, never a bar.
 */
export interface MeLesson {
  id: string;
  title: string;
  description?: string | null;
  status: "pending" | "processing" | "completed" | "completed_with_review" | "failed";
  sourceType: string;
  segmentCount: number;
  /** Free text from the upload, or null. */
  subject?: string | null;
  /** 0 when nothing was estimated - the schema's default, never a real lesson's. */
  estimatedMinutes?: number;
  /** Lydia's could-not-prepare sentence, on a failed lesson only. */
  failureReason?: string | null;
  incidentId?: string | null;
  createdAt: string;
  /** The learner's own progress on it (`OwnLessonProgress`); null where there is none to send. */
  progress?: MeLessonProgress | null;
}

/** Where a learner is with one of their own lessons (`OwnLessonProgress.status`). */
export type MeLessonStatus = "not_started" | "in_progress" | "completed";

/** `OwnLessonProgress` (ME-K18). */
export interface MeLessonProgress {
  status: MeLessonStatus;
  completedAt?: string | null;
}

const ME_LESSON_STATUSES: readonly MeLessonStatus[] = ["not_started", "in_progress", "completed"];

/**
 * Where the learner is with this lesson, as the server says; null where it
 * sends no progress, or a status this file does not know - drawn as nothing,
 * never as "not started" (rule 5).
 */
export function lessonStatusOf(lesson: Pick<MeLesson, "progress">): MeLessonStatus | null {
  const status = lesson.progress?.status;
  return (ME_LESSON_STATUSES as readonly unknown[]).includes(status) ? (status as MeLessonStatus) : null;
}

/** `GET /api/v1/me/usage`. */
export interface MeUsage {
  tier: string;
  used: number;
  allowance: number;
  remaining: number;
  /** The first moment of the next period, Lagos time; sent as UTC. */
  resetsAt: string;
}

/** The usage an allowance refusal was counted against. */
export interface RefusalUsage {
  used: number;
  allowance: number;
  resetsAt: string;
  tier: string;
}

/** The next tier up, on an `upgrade` offer only. */
export interface RefusalUpgrade {
  tier: string;
  lessonsPerMonth: number;
  priceNaira: number | null;
}

/**
 * `POST /api/v1/uploads` answers 403 with one of these. Two codes, never
 * merged: consent outstanding and allowance used have different ways out.
 * `offer` says which way out; the panel is chosen from code and offer, never
 * from the status alone.
 */
export type UploadRefusal =
  | {
      code: "upload_consent_required";
      offer: "guardian_consent";
      /** Where the page went. Absent when nobody is named yet. */
      guardianContact?: string;
    }
  | {
      code: "upload_allowance_exhausted";
      offer: "upgrade" | "contact" | "payment_confirming";
      usage?: RefusalUsage;
      upgradeTo?: RefusalUpgrade;
      /** The tier of a payment still confirming, on that offer only. */
      paymentConfirming?: { tier: string };
    };

export const UPLOAD_REFUSAL_CODES = [
  "upload_consent_required",
  "upload_allowance_exhausted",
] as const;

/**
 * The refusal in an error's detail, or null. FastAPI nests it -
 * `{ detail: { code, offer, ... } }` - which is how `ApiError.detail` holds it.
 */
export function uploadRefusalOf(detail: unknown): UploadRefusal | null {
  if (!detail || typeof detail !== "object") return null;
  const inner = (detail as { detail?: unknown }).detail;
  if (!inner || typeof inner !== "object") return null;
  const code = (inner as { code?: unknown }).code;
  return (UPLOAD_REFUSAL_CODES as readonly unknown[]).includes(code)
    ? (inner as UploadRefusal)
    : null;
}

export const meLibraryApi = {
  /** `GET /api/v1/me/usage` - this period's lessons, and when they reset. */
  usage: () => api.get<MeUsage>("/api/v1/me/usage"),
  /** `GET /api/v1/lessons` - the lessons this learner uploaded, newest first. */
  lessons: () => api.get<MeLesson[]>("/api/v1/lessons"),
};

/**
 * Ready to open: the lessons the Lessons tab and Home draw. A lesson prepared
 * with review notes (`completed_with_review`) opens the same way - no teacher
 * waits on it on /me. Preparing and failed lessons wait for ME-D11.
 */
export function isOpenableLesson(lesson: Pick<MeLesson, "status">): boolean {
  return lesson.status === "completed" || lesson.status === "completed_with_review";
}

/** Still being prepared: drawn as a card that cannot be opened yet (Lydia, M10). */
export function isPreparingLesson(lesson: Pick<MeLesson, "status">): boolean {
  return lesson.status === "pending" || lesson.status === "processing";
}
