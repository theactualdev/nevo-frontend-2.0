"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiErrorCode, apiErrorMessage } from "@/lib/api/client";
import {
  lessonsApi,
  type LessonDetailResponse,
  type LessonModule,
  type LessonReview,
  type MissingKeyPointWrite,
  type MasteryLevel,
  type TransferKind,
} from "@/lib/api/lessons";
import { mediaApi, type VisualCaptionReview } from "@/lib/api/media";
import { getToken } from "@/lib/auth/session";

/**
 * C07k's reads and writes (Lydia's redesign and Teslim's contract, 19 Oct).
 *
 * TWO READS, because the review carries the key points and the sign-offs but
 * not the rewrites themselves: those are on the lesson's segments. Every write
 * returns the whole review, so nothing here counts or decides anything; a
 * rewrite edit also re-reads the lesson, because that is where its new
 * wording lives (backend: "reload the lesson detail to read the persisted
 * body").
 *
 * THE ONE PRESS SIGNS WHAT WAS SHOWN. Each approval sends back the content
 * hash of the read the teacher was looking at. If the lesson moved underneath
 * them the server answers 409 `review_content_changed`; this re-reads both and
 * says so, rather than retrying with the new hash - that would sign material
 * nobody has seen, which is the thing the hash exists to prevent.
 */

export type ReviewWork =
  | "keyPoints"
  | "checks"
  | "parts"
  | "rewrites"
  | `point:${string}`
  | `missing:${string}`
  | `rewrite:${string}:${string}`
  | "media"
  | `retry:${string}`
  | `caption:${string}`
  /** A transfer set's write (S40): `set:{concept}`, or `set:{concept}:{part}`. */
  | `set:${string}`;

export interface LessonReviewFlowState {
  lesson: LessonDetailResponse | null;
  modules: LessonModule[];
  review: LessonReview | null;
  loading: boolean;
  missing: boolean;
  failed: boolean;
  /** The write in flight, so its own control can say so. */
  working: ReviewWork | null;
  /**
   * The write that did not land, and the server's reason when it gave one:
   * its sentence, and its code for a refusal that came without one.
   */
  refused: { work: ReviewWork; message: string | null; code?: string | null } | null;
  /** The lesson changed under an approval, and what is shown is the new one. */
  changed: boolean;
  approveKeyPoints: () => Promise<boolean>;
  /**
   * SCRUM-291's one press: the checks' sign-off, then the guiding questions',
   * each only where the server says it is needed (`parts`, read off the
   * review), and each with the hash of the review the teacher was shown.
   */
  approveChecks: (parts: { checks: boolean; guided: boolean }) => Promise<boolean>;
  /**
   * Every waiting calculation reveal part, in one press (8c4ccef). Its own,
   * not the checks': the parts never hold back Assign.
   */
  approveParts: () => Promise<boolean>;
  /**
   * Asks Nevo for one concept's transfer set (C25, HELD for its frame).
   * Resolves to null when written, or the server's refusal code. A set that
   * already exists re-reads the review, so it shows.
   */
  writeTransfer: (conceptId: string) => Promise<string | null>;
  /**
   * C24: change one check's level. Resolves true when saved; the review it
   * returns replaces this one. The checks sign-off stays (SCRUM-308; S39,
   * backend 90772ae).
   */
  setLevel: (
    check: { questionId: string; segmentId: string; scope?: "checkpoint" | "assessment" },
    level: MasteryLevel,
  ) => Promise<boolean>;
  approveRewrites: () => Promise<boolean>;
  amendPoint: (keyPointId: string, text: string) => Promise<boolean>;
  resolveMissing: (segmentId: string, write: MissingKeyPointWrite) => Promise<boolean>;
  editRewrite: (
    segmentId: string,
    variant: "simplified" | "expanded",
    body: string,
  ) => Promise<boolean>;
  /**
   * Step 1's one press: the flagged items are sent back to be made again,
   * then everything else shown is approved. Remakes go first and a refused one
   * stops the press, so a teacher's flag is never overridden by the approval.
   */
  approveMedia: (approve: string[], remake: string[], captions?: string[]) => Promise<boolean>;
  /**
   * New captions waiting for a teacher, for pictures re-checked under a newer
   * safety policy (66be3b8, 229e9a8). Step 1's press approves them with the
   * pictures (Lydia, 31 Oct, Q10). Empty while unread; see `captionsFailed`.
   */
  captions: VisualCaptionReview[];
  /** The captions could not be read, which is not the same as there being none. */
  captionsFailed: boolean;
  /** Save a teacher's own caption for one section. Saving it approves it. */
  editCaption: (segmentId: string, caption: string) => Promise<boolean>;
  /**
   * The pictures and recordings this teacher flagged and sent back in this
   * visit (design 11; Lydia, 26 Oct: "show remade as remade"). Since 6b5d496
   * the server's `remadeAt` is the record (`wasRemade`); this covers only the
   * moment before the re-read that carries it.
   */
  remade: ReadonlySet<string>;
  /** Try a failed picture or recording again. */
  retryMedia: (mediaId: string) => Promise<boolean>;
  /**
   * C25's "These work as a set" (S40): one approval for the set's four parts.
   * The review it returns replaces this one.
   */
  approveSet: (conceptId: string) => Promise<boolean>;
  /**
   * C25's "Change one" (S40): a new version of one part. Nothing changes when
   * it does not pair (502). The review it returns replaces this one.
   */
  replacePart: (conceptId: string, kind: TransferKind) => Promise<boolean>;
}

export function useLessonReviewFlow(lessonId: string): LessonReviewFlowState {
  const [lesson, setLesson] = useState<LessonDetailResponse | null>(null);
  const [review, setReview] = useState<LessonReview | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState<ReviewWork | null>(null);
  const [refused, setRefused] = useState<LessonReviewFlowState["refused"]>(null);
  const [changed, setChanged] = useState(false);
  const [remade, setRemade] = useState<ReadonlySet<string>>(() => new Set());
  const [captions, setCaptions] = useState<VisualCaptionReview[]>([]);
  const [captionsFailed, setCaptionsFailed] = useState(false);

  const readLesson = useCallback(
    () => lessonsApi.detail(lessonId).then(setLesson),
    [lessonId],
  );

  const readCaptions = useCallback(
    () =>
      mediaApi
        .captions(lessonId)
        .then((rows) => {
          setCaptions(rows);
          setCaptionsFailed(false);
        })
        .catch(() => setCaptionsFailed(true)),
    [lessonId],
  );

  // Apart from the review's own read: a caption read that fails must not
  // take the whole review down with it.
  useEffect(() => {
    if (!getToken()) return;
    void readCaptions();
  }, [readCaptions]);

  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    Promise.all([lessonsApi.detail(lessonId), lessonsApi.review(lessonId)])
      .then(([detail, read]) => {
        if (cancelled) return;
        setLesson(detail);
        setReview(read);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 422)) {
          setMissing(true);
        } else setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  /**
   * A refusal, said where it happened. A moved lesson is re-read and said so;
   * anything else keeps the server's sentence, or its code when it sent none.
   */
  const fail = useCallback(
    async (work: ReviewWork, err: unknown) => {
      const detail = err instanceof ApiError ? err.detail : undefined;
      if (apiErrorCode(detail) === "review_content_changed") {
        await Promise.all([lessonsApi.review(lessonId).then(setReview), readLesson()]).catch(
          () => {},
        );
        setChanged(true);
      } else {
        setRefused({ work, message: apiErrorMessage(detail), code: apiErrorCode(detail) });
      }
    },
    [lessonId, readLesson],
  );

  const act = useCallback(
    async (
      work: ReviewWork,
      call: () => Promise<LessonReview>,
      after?: () => Promise<unknown>,
    ): Promise<boolean> => {
      if (working) return false;
      setWorking(work);
      setRefused(null);
      try {
        const next = await call();
        setReview(next);
        setChanged(false);
        if (after) await after().catch(() => {});
        return true;
      } catch (err: unknown) {
        await fail(work, err);
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working, fail],
  );

  const approveKeyPoints = useCallback(
    () =>
      act("keyPoints", () =>
        lessonsApi.approveAllKeyPoints(lessonId, review?.keyPointsContentHash ?? ""),
      ),
    [act, lessonId, review?.keyPointsContentHash],
  );

  /*
   * TWO SIGN-OFFS, ONE PRESS, IN THE SERVER'S ORDER. The checks first - the
   * server refuses them until the key points are signed, and the step sits
   * after those - then the guiding questions. Both hashes are taken from the
   * review on screen before either call, so neither signs anything newer
   * than what was read. If the first lands and the second is refused, the
   * review it returned is kept: what is on screen is what is true.
   */
  const approveChecks = useCallback(
    async (parts: { checks: boolean; guided: boolean }) => {
      if (working || !review) return false;
      const checksHash = review.checksContentHash ?? "";
      const guidedHash = review.guidedStepsContentHash ?? "";
      setWorking("checks");
      setRefused(null);
      try {
        if (parts.checks) setReview(await lessonsApi.approveAllChecks(lessonId, checksHash));
        if (parts.guided) setReview(await lessonsApi.approveAllGuidedSteps(lessonId, guidedHash));
        setChanged(false);
        return true;
      } catch (err: unknown) {
        await fail("checks", err);
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working, review, lessonId, fail],
  );

  const setLevel = useCallback(
    async (
      check: { questionId: string; segmentId: string; scope?: "checkpoint" | "assessment" },
      level: MasteryLevel,
    ) => {
      const scope = check.scope ?? "checkpoint";
      try {
        setReview(
          await lessonsApi.setCheckLevel(lessonId, check.questionId, {
            scope,
            masteryLevel: level,
            // An end-of-lesson question has no section, and must say none.
            ...(scope === "checkpoint" ? { segmentId: check.segmentId } : {}),
          }),
        );
        return true;
      } catch {
        return false;
      }
    },
    [lessonId],
  );

  const approveParts = useCallback(async () => {
    if (working || !review) return false;
    setWorking("parts");
    setRefused(null);
    try {
      setReview(
        await lessonsApi.approveAllCalculationParts(
          lessonId,
          review.calculationPartsContentHash ?? "",
        ),
      );
      setChanged(false);
      return true;
    } catch (err: unknown) {
      await fail("parts", err);
      return false;
    } finally {
      setWorking(null);
    }
  }, [working, review, lessonId, fail]);

  const writeTransfer = useCallback(
    async (conceptId: string): Promise<string | null> => {
      try {
        const res = await lessonsApi.generateTransferItems(lessonId, conceptId);
        setReview(res.review);
        return null;
      } catch (err: unknown) {
        const code = err instanceof ApiError ? apiErrorCode(err.detail) : null;
        if (code === "transfer_items_exist") {
          await lessonsApi.review(lessonId).then(setReview).catch(() => {});
        }
        return code ?? "unknown";
      }
    },
    [lessonId],
  );

  const approveRewrites = useCallback(
    () =>
      // The segments carry each rewrite's review stamp, so they are re-read
      // with the sign-off rather than left saying "pending".
      act(
        "rewrites",
        () => lessonsApi.approveAllRewrites(lessonId, review?.rewritesContentHash ?? ""),
        readLesson,
      ),
    [act, lessonId, review?.rewritesContentHash, readLesson],
  );

  const amendPoint = useCallback(
    (keyPointId: string, text: string) =>
      act(`point:${keyPointId}`, () => lessonsApi.amendKeyPoint(lessonId, keyPointId, text)),
    [act, lessonId],
  );

  const resolveMissing = useCallback(
    (segmentId: string, write: MissingKeyPointWrite) =>
      act(`missing:${segmentId}`, () =>
        lessonsApi.resolveMissingKeyPoint(lessonId, segmentId, write),
      ),
    [act, lessonId],
  );

  const editRewrite = useCallback(
    (segmentId: string, variant: "simplified" | "expanded", body: string) =>
      act(
        `rewrite:${segmentId}:${variant}`,
        () => lessonsApi.editRewrite(lessonId, segmentId, variant, body),
        readLesson,
      ),
    [act, lessonId, readLesson],
  );

  /*
   * Approving media writes the picture or recording onto its section, and a
   * remake or an approval changes what the key-point snapshot holds, so both
   * reads come back after either.
   */
  const rereadAll = useCallback(
    () => Promise.all([lessonsApi.review(lessonId).then(setReview), readLesson()]),
    [lessonId, readLesson],
  );

  const approveMedia = useCallback(
    async (approve: string[], remake: string[], captionIds: string[] = []) => {
      if (working) return false;
      setWorking("media");
      setRefused(null);
      try {
        for (const id of remake) {
          await mediaApi.retry(lessonId, id);
          setRemade((s) => new Set(s).add(id));
        }
        if (approve.length > 0) await mediaApi.approve(lessonId, approve);
        // The pictures and their captions in one press (Lydia, 31 Oct, Q10).
        if (captionIds.length > 0) await mediaApi.approveCaptions(lessonId, captionIds);
        await Promise.all([rereadAll(), readCaptions()]).catch(() => {});
        return true;
      } catch (err: unknown) {
        const detail = err instanceof ApiError ? err.detail : undefined;
        setRefused({ work: "media", message: apiErrorMessage(detail), code: apiErrorCode(detail) });
        // Something may have landed before the refusal; show what is true now.
        await Promise.all([rereadAll(), readCaptions()]).catch(() => {});
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working, lessonId, rereadAll, readCaptions],
  );

  const editCaption = useCallback(
    async (segmentId: string, caption: string) => {
      if (working) return false;
      setWorking(`caption:${segmentId}`);
      setRefused(null);
      try {
        await mediaApi.editCaption(lessonId, segmentId, caption);
        await readCaptions();
        return true;
      } catch (err: unknown) {
        const detail = err instanceof ApiError ? err.detail : undefined;
        setRefused({
          work: `caption:${segmentId}`,
          message: apiErrorMessage(detail),
          code: apiErrorCode(detail),
        });
        if (apiErrorCode(detail) === "visual_caption_review_changed") await readCaptions();
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working, lessonId, readCaptions],
  );

  /** One transfer-set write: the review it returns replaces this one. */
  const setWrite = useCallback(
    async (work: ReviewWork, write: () => Promise<{ review: LessonReview }>) => {
      if (working) return false;
      setWorking(work);
      setRefused(null);
      try {
        setReview((await write()).review);
        return true;
      } catch (err: unknown) {
        const detail = err instanceof ApiError ? err.detail : undefined;
        setRefused({ work, message: apiErrorMessage(detail), code: apiErrorCode(detail) });
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working],
  );

  const approveSet = useCallback(
    (conceptId: string) =>
      setWrite(`set:${conceptId}`, () => lessonsApi.approveTransferSet(lessonId, conceptId)),
    [setWrite, lessonId],
  );

  const replacePart = useCallback(
    (conceptId: string, kind: TransferKind) =>
      setWrite(`set:${conceptId}:${kind}`, () =>
        lessonsApi.replaceTransferPart(lessonId, conceptId, kind),
      ),
    [setWrite, lessonId],
  );

  const retryMedia = useCallback(
    async (mediaId: string) => {
      if (working) return false;
      setWorking(`retry:${mediaId}`);
      setRefused(null);
      try {
        await mediaApi.retry(lessonId, mediaId);
        await rereadAll().catch(() => {});
        return true;
      } catch (err: unknown) {
        const detail = err instanceof ApiError ? err.detail : undefined;
        setRefused({ work: `retry:${mediaId}`, message: apiErrorMessage(detail) });
        return false;
      } finally {
        setWorking(null);
      }
    },
    [working, lessonId, rereadAll],
  );

  return {
    lesson,
    modules: [...(lesson?.modules ?? [])].sort((a, b) => a.sequenceOrder - b.sequenceOrder),
    review,
    loading: Boolean(getToken()) && !(lesson && review) && !missing && !failed,
    missing,
    failed,
    working,
    refused,
    changed,
    approveKeyPoints,
    approveChecks,
    approveParts,
    writeTransfer,
    setLevel,
    approveRewrites,
    amendPoint,
    resolveMissing,
    editRewrite,
    approveMedia,
    captions,
    captionsFailed,
    editCaption,
    remade,
    retryMedia,
    approveSet,
    replacePart,
  };
}
