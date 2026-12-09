"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { uploadsApi, type UploadStage } from "@/lib/api/uploads";
import { uploadRefusalOf, type UploadRefusal } from "@/lib/api/me/library";
import { useStagedUpload } from "@/hooks/useStagedUpload";
import { useStillHere } from "@/hooks/useStillHere";

/**
 * /ME'S UPLOAD, THE MECHANICS ONLY: send one file, follow its preparation,
 * and hand back the lesson to open. It draws nothing. The screen around it
 * waits on ME-D1 (no frame) and ME-C5 (no line per stage), so every state
 * here is one a skin will draw, named for what happened and never for what
 * to say.
 *
 * The contract is Teslim's /me spec, section 8, against the backend at
 * e074d67 (`product_learning.py`: `_ingest_one_file`, `_queue_upload`,
 * `confirm_upload`, and the unsettled list):
 *
 *  - `POST /uploads` with the file, `scope=lesson` and an optional subject:
 *    201 `{uploadId, status, stage, reused?}`. The same file again answers
 *    with the earlier upload and `reused: true`, and costs nothing.
 *  - Then `GET /uploads/{id}` every few seconds while it is pending or
 *    processing - `useStagedUpload`'s poll, reused rather than copied: three
 *    failed reads in a row before it gives up, and no cap on a slow parse.
 *  - `ready`: `POST /uploads/{id}/confirm` at once, since a learner has no
 *    review step, and open the `lessonId` it answers with. `confirmed`
 *    (another tab got there first): open `structure.lessonId`.
 *  - After a reload: `GET /uploads?unsettledOnly=true`, and follow the newest.
 *
 * THE REFUSALS ARE ANSWERS, NOT FAULTS:
 *  - 413 (over 50 MB) and 400 (unreadable, or no readable text) are refused
 *    before anything is counted. Both, and a preparation that failed, are
 *    `could-not-prepare`: the sheet's one sentence covers all three, and a
 *    failed parse already carries it in `failureReason`.
 *  - 403 with `upload_consent_required` or `upload_allowance_exhausted` is
 *    `refused`, with the server's body for frame 57's panel
 *    (`limitPanelFor`). Branched on `detail.code`, never on the status.
 *  - Any other 4xx is a refusal this screen has no way out of drawn, so it is
 *    `unshown` - never dressed as a connection failure, which would send the
 *    learner to try again at something that will refuse again.
 *  - A 5xx or a call that never landed is `unreachable`. `canResume` says
 *    whether there is an upload to ask about again: before one exists the
 *    right advice is to send the same file, after it the wrong one.
 *
 * `cancelled` is never reached: nothing on the server sets an upload's status
 * to it (Teslim, 9 Dec, ME-K12 part 2), so no state is drawn for it. The
 * contract's `UploadStatus` still lists it, so it is mapped to `unshown`
 * rather than left to fall through, where it would draw `preparing` for an
 * upload that is not being prepared.
 */

export type MeUploadState =
  | { kind: "idle" }
  | { kind: "sending" }
  | {
      kind: "preparing";
      uploadId: string;
      /** The server's stage name, raw. Its learner-facing line is ME-C5's. */
      stage: UploadStage | null;
      /** The server handed back an earlier upload of the same file. */
      reused: boolean;
      /** Picked back up after the learner left and came back (Lydia's M10 line). */
      resumed: boolean;
    }
  /** Ready, and being confirmed. */
  | { kind: "opening"; uploadId: string }
  /** Confirmed: the lesson to open in the player (`/me/lessons/<id>`). */
  | { kind: "prepared"; lessonId: string }
  | { kind: "could-not-prepare" }
  | { kind: "refused"; refusal: UploadRefusal }
  | { kind: "unreachable"; canResume: boolean }
  | { kind: "unshown"; why: "cancelled" | "unknown-refusal" | "no-lesson" };

export interface MeUpload {
  state: MeUploadState;
  /** Send a file. Ignored while one is already on its way or being prepared. */
  send: (file: File, subject?: string) => void;
  /** After `unreachable` with `canResume`: ask about the same upload again. */
  resume: () => void;
  /** Back to choosing a file. */
  reset: () => void;
}

/**
 * Where this hook is. `following` hands over to the poll, and what the poll
 * reads decides the state; every other phase is the state itself.
 */
type Phase =
  | Exclude<MeUploadState, { kind: "preparing" } | { kind: "opening" }>
  | {
      kind: "following";
      uploadId: string;
      stage: UploadStage | null;
      reused: boolean;
      resumed: boolean;
    }
  /** The confirm failed: the upload is ready and still ours to confirm. */
  | { kind: "confirm-lost"; uploadId: string; reused: boolean };

/** States in which a second file is not taken. */
const BUSY: ReadonlySet<MeUploadState["kind"]> = new Set(["sending", "preparing", "opening"]);

export function useMeUpload(): MeUpload {
  const { uploadId, status, stage, structure, failureKind, adopt, resume: askAgain, reset: stopPoll } =
    useStagedUpload();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const here = useStillHere();
  /** The upload a confirm has been sent for, so it is sent once. */
  const confirmed = useRef<string | null>(null);

  // What the poll says, for the upload this hook is following - and only that
  // one: the poll's fields belong to whatever it last adopted.
  const polled = phase.kind === "following" && uploadId === phase.uploadId;
  const state: MeUploadState = (() => {
    if (phase.kind === "confirm-lost") return { kind: "unreachable", canResume: true };
    if (phase.kind !== "following") return phase;
    if (!polled) return { ...phase, kind: "preparing" };
    if (failureKind === "request") return { kind: "unreachable", canResume: true };
    if (status === "failed") return { kind: "could-not-prepare" };
    if (status === "cancelled") return { kind: "unshown", why: "cancelled" };
    if (status === "confirmed") {
      return structure?.lessonId
        ? { kind: "prepared", lessonId: structure.lessonId }
        : { kind: "unshown", why: "no-lesson" };
    }
    if (status === "ready") return { kind: "opening", uploadId: phase.uploadId };
    return {
      kind: "preparing",
      uploadId: phase.uploadId,
      stage: stage ?? phase.stage,
      reused: phase.reused,
      resumed: phase.resumed,
    };
  })();

  /** The state's kind, for the callbacks; set at once by `send`, so a double press sends once. */
  const now = useRef<MeUploadState["kind"]>("idle");
  useEffect(() => {
    now.current = state.kind;
  }, [state.kind]);

  const follow = useCallback(
    (id: string, from: UploadStage | null, reused: boolean, resumed = false) => {
      confirmed.current = null;
      setPhase({ kind: "following", uploadId: id, stage: from, reused, resumed });
      adopt(id);
    },
    [adopt],
  );

  // Ready: confirm once, and open what it answers with.
  const readyId = state.kind === "opening" ? state.uploadId : null;
  useEffect(() => {
    if (!readyId || confirmed.current === readyId) return;
    confirmed.current = readyId;
    const reused = phase.kind === "following" && phase.reused;
    uploadsApi
      .confirm(readyId)
      .then((res) => {
        if (!here.current) return;
        setPhase((p) =>
          p.kind === "following" && p.uploadId === readyId
            ? { kind: "prepared", lessonId: res.lessonId }
            : p,
        );
      })
      .catch(() => {
        if (!here.current) return;
        setPhase((p) =>
          p.kind === "following" && p.uploadId === readyId
            ? { kind: "confirm-lost", uploadId: readyId, reused }
            : p,
        );
      });
  }, [readyId, phase, here]);

  const send = useCallback(
    (file: File, subject?: string) => {
      if (BUSY.has(now.current)) return;
      now.current = "sending";
      stopPoll();
      setPhase({ kind: "sending" });
      const named = subject?.trim();
      uploadsApi
        .create(file, "lesson", named ? named : undefined)
        .then((res) => {
          if (!here.current) return;
          follow(res.uploadId, res.stage ?? null, res.reused === true);
        })
        .catch((err: unknown) => {
          if (!here.current) return;
          const code = err instanceof ApiError ? err.status : 0;
          if (code === 413 || code === 400) {
            setPhase({ kind: "could-not-prepare" });
          } else if (code === 403) {
            const refusal = uploadRefusalOf(err instanceof ApiError ? err.detail : null);
            setPhase(
              refusal ? { kind: "refused", refusal } : { kind: "unshown", why: "unknown-refusal" },
            );
          } else if (code >= 400 && code < 500) {
            setPhase({ kind: "unshown", why: "unknown-refusal" });
          } else {
            // Nothing was staged, so there is nothing to ask about again.
            setPhase({ kind: "unreachable", canResume: false });
          }
        });
    },
    [follow, here, stopPoll],
  );

  const resume = useCallback(() => {
    if (phase.kind === "confirm-lost") {
      // Still ready on the server: following it again sends the confirm again.
      confirmed.current = null;
      setPhase({
        kind: "following",
        uploadId: phase.uploadId,
        stage: null,
        reused: phase.reused,
        resumed: false,
      });
      return;
    }
    if (phase.kind === "following" && polled && failureKind === "request") askAgain();
  }, [phase, polled, failureKind, askAgain]);

  const reset = useCallback(() => {
    confirmed.current = null;
    stopPoll();
    setPhase({ kind: "idle" });
  }, [stopPoll]);

  /*
   * PICKED BACK UP AFTER A RELOAD. An upload still being prepared is followed
   * again, the newest first. Nothing in flight, or a read that failed, leaves
   * the screen where it was: absence, never a guess. Anything that happened
   * while this was being asked - a file chosen, and whatever it led to - wins.
   */
  useEffect(() => {
    uploadsApi
      .list({ unsettledOnly: true, limit: 1 })
      .then((unsettled) => {
        const newest = unsettled[0];
        if (!here.current || !newest || now.current !== "idle") return;
        follow(newest.id, newest.stage ?? null, false, true);
      })
      .catch(() => {});
  }, [follow, here]);

  return { state, send, resume, reset };
}
