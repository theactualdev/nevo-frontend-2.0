"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  isCompletedSessionUnavailable,
  isPrerequisiteWorkRequired,
  lessonWithdrawnFrom,
  type LessonWithdrawal,
  LESSON_STATUS,
  lessonsApi,
  type LessonProgressResponse,
  type LessonSessionResponse,
  type LessonStatus,
} from "@/lib/api/lessons";
import { getSession, getToken } from "@/lib/auth/session";
import {
  adoptAnswers,
  claimSlot,
  clearProgress,
  flushPendingProgress,
  holdProgress,
  holdsAnswers,
  sendHeldAnswers,
  settleAnswers,
} from "@/lib/lessons/pendingProgress";
import { randomId } from "@/lib/utils";

/**
 * Writes down where a child has got to in a lesson.
 *
 * Nothing did this before. The player tracked position in React state, wrote
 * the assessment answers to sessionStorage, and on completion called
 * `router.push(HOME_HREF)` - that was the entire completion handler. Both
 * endpoints have been deployed the whole time and neither was called, so
 * closing the tab returned a lesson to unstarted and nothing a child did ever
 * accumulated.
 *
 * `POST /session` opens the session and `PUT /progress` requires its id, so
 * the session is opened first and every report waits on it. Reports that
 * arrive before it lands are held (one deep - only the latest position
 * matters) and flushed when it does, rather than dropped.
 *
 * ORDERING. Positions can complete out of order on a slow connection, and a
 * stale one landing last would move a child backwards. Each write carries a
 * sequence number and a response is only honoured if it is still the newest.
 *
 * FAILURE. Segment writes are best-effort and silent: interrupting a child
 * mid-lesson over a position that the next advance will re-send is the wrong
 * trade. The COMPLETION write is not - that is the one that decides whether
 * the lesson counts - so `completionFailed` is surfaced and the completion
 * screen says so, the way the daily warm-up already does.
 *
 * OFFLINE. "The next advance will re-send it" is true of a blip and false of a
 * disconnection: offline, every write fails and there is no next advance that
 * succeeds either. So the latest failed position is held and re-sent when the
 * browser says it is back. One position, not a log - only where the child got
 * to matters, and the newest answer is the only true one.
 *
 * This exists because the offline banner used to tell a child "your progress
 * is saved" at the exact moment it was not.
 *
 * NO SESSION IS NOT NO RECORD. A failed `POST /session` left every position
 * in memory with nothing to retry it, so a lesson opened offline - including
 * one opened from Downloads, which is what Downloads is for - was recorded as
 * never played. The session is retried when the connection returns and on
 * the next move, and meanwhile the position is held with no session, for the
 * flush to open one if the player has closed by then.
 */

export interface LessonProgressState {
  /**
   * Report a position. Safe to call before the session exists. `check` is
   * where the after-lesson check was left (B49), on the write that leaves it.
   */
  report: (status: LessonStatus, position: Position) => void;
  /**
   * Send the completion again, now, where it is still owed - the session
   * opened first if it never did. Its answer is the only read of the check's
   * result there is, so this is how a result that could not be read is read
   * again (D183). `completionFailed` drops while it is in flight and comes
   * back if it fails again. With nothing owed it does nothing.
   */
  resend: () => void;
  /** The completion write did not reach Nevo. */
  completionFailed: boolean;
  /** True once a completion write has landed. */
  completionSaved: boolean;
  /**
   * The session id the backend issued. Signals need the SAME id - the ingest
   * contract wants a UUID and `PUT /progress` wants this one, which is the
   * backend saying progress and signals are one session, not two.
   */
  sessionId: string | null;
  /**
   * What the newest write that landed came back with - the only read of a
   * lesson's progress row the contract has. Carries the check-in's outcome
   * (B26) after the completion write, and where a check was left (B49).
   * Null until a write lands; never an older write's answer.
   */
  saved: LessonProgressResponse | null;
  /**
   * What `POST /session` answered, which says where this lesson's check was
   * left (B82). Null until the session opens.
   */
  opened: LessonSessionResponse | null;
  /**
   * `POST /session` answered 409 `completed_session_unavailable`: the lesson
   * is completed and its completed sitting cannot be found (Teslim, 21 Oct).
   * Or 409 `prerequisite_work_required`: an earlier idea is still to work
   * through (the Hub, 10 Dec). There is no sitting to play under and asking
   * again finds the same, so the session is not retried and nothing is held
   * for later.
   */
  unavailable: boolean;
  /**
   * S52: the server answered 410 `lesson_withdrawn` to the session's open or
   * a progress save - the lesson was taken off the child's list. Its message
   * for the child, which the player ends the lesson on. Nothing more is
   * written: every write would be refused the same way.
   */
  withdrawn: LessonWithdrawal | null;
  /**
   * This player's own slot for what it holds before any session exists - an
   * answer given offline is held under it (`holdAnswer` in
   * `pendingProgress`) and becomes the session's when one opens.
   */
  localId: string;
}

type Position = { segment?: number; module?: number; check?: number };

const IDLE: LessonProgressState = {
  report: () => {},
  resend: () => {},
  completionFailed: false,
  completionSaved: false,
  sessionId: null,
  saved: null,
  opened: null,
  unavailable: false,
  withdrawn: null,
  localId: "",
};

export function useLessonProgress(
  lessonId: string,
  /**
   * False for the two authored mock lessons: their ids are not real, so a
   * write would 404 and a failure banner would be our own fault, not the
   * network's.
   */
  enabled: boolean,
  /**
   * The assignment this lesson was opened from, when it was opened from one.
   *
   * `ProgressWrite.assignmentId` has been on the wire and typed since the
   * contract shipped and nothing ever sent it, so every write recorded that a
   * child had moved through a LESSON and never which piece of set work that
   * was. A lesson can be assigned more than once, to the same child.
   *
   * ABSENT IS CORRECT AND COMMON: a lesson opened from the library is not an
   * assignment, and claiming one would file a child's own reading under a
   * teacher's instruction.
   */
  assignmentId?: string | null,
): LessonProgressState {
  const sessionId = useRef<string | null>(null);
  // Mirrored into state as well: the ref keeps the writes synchronous, and
  // signals need a re-render to learn the id exists.
  const [issued, setIssued] = useState<string | null>(null);
  const pending = useRef<{
    status: LessonStatus;
    segment?: number;
    module?: number;
    check?: number;
  } | null>(null);
  const seq = useRef(0);
  const landed = useRef(0);
  /** The most recent write that did not land, held for a reconnect. */
  const unsent = useRef<{
    status: LessonStatus;
    segment?: number;
    module?: number;
    check?: number;
  } | null>(null);
  const [completionFailed, setCompletionFailed] = useState(false);
  const [completionSaved, setCompletionSaved] = useState(false);
  const [saved, setSaved] = useState<LessonProgressResponse | null>(null);
  const [opened, setOpened] = useState<LessonSessionResponse | null>(null);
  const [withdrawn, setWithdrawn] = useState<LessonWithdrawal | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  /** The open was refused for good - see `unavailable`. Never retried. */
  const refused = useRef(false);
  /**
   * This player's own slot for a position held before any session exists.
   * Claimed while mounted, so the shell's flush leaves it to us.
   */
  const [localId] = useState(() => `local-${randomId()}`);
  /** The session open failed, so positions are held without one. */
  const sessionFailed = useRef(false);
  /** Re-attempts the session open; set by the effect that owns it. */
  const retryOpen = useRef<(() => void) | null>(null);

  const write = useCallback(
    (status: LessonStatus, position: Position) => {
      const id = sessionId.current;
      if (!id) return;
      const ticket = ++seq.current;
      const completing = status === LESSON_STATUS.COMPLETED;
      // Whose position this is, taken NOW. A 401 clears the session before
      // the failure below runs, and reading it then found nobody.
      const owner = getSession()?.userId ?? null;

      const notSent = (sent: LessonStatus) => {
        // A newer position already landed; holding this one would replay
        // the child backwards on the next flush.
        if (ticket < landed.current) return;
        // Hold the newest unsent position for a reconnect. A completion
        // outranks a segment position: it is the write that decides whether
        // the lesson counts.
        if (!unsent.current || completing) {
          unsent.current = { status, ...position };
        }
        /*
         * AND OUTSIDE THIS HOOK. `unsent` is a ref and the `online` listener
         * below lives in the same effect, so both die when the player
         * unmounts - which is precisely what "Leave for now" does, one line
         * after firing a write that is already failing. Held in storage as
         * well, the position survives the exit the dialog promised it would.
         */
        holdProgress(
          lessonId,
          {
            sessionId: id,
            status: sent,
            ...position,
            ...(assignmentId ? { assignmentId } : {}),
          },
          owner,
        );
        // Only completion is worth telling a child about - see the docblock.
        if (completing) setCompletionFailed(true);
      };

      const send = (sent: LessonStatus) =>
        void lessonsApi
          .saveProgress(lessonId, {
            sessionId: id,
            status: sent,
            // Omitted, never null. Absent says "not from an assignment"; a
            // null would be us asserting the same thing in a field the
            // backend may read differently.
            ...(assignmentId ? { assignmentId } : {}),
            ...(position.segment !== undefined
              ? { segmentPosition: position.segment }
              : {}),
            ...(position.module !== undefined
              ? { modulePosition: position.module }
              : {}),
            ...(position.check !== undefined
              ? { checkPosition: position.check }
              : {}),
          })
          .then((res) => {
            // A stale response must not overwrite a newer position.
            if (ticket < landed.current) return;
            landed.current = ticket;
            setSaved(res ?? null);
            unsent.current = null;
            // It landed, so nothing is owed for THIS SESSION any more. Only
            // this session's: a completion held from an earlier visit is not
            // made untrue by today's first segment, and wiping it here is how
            // a finished lesson went back to being unfinished.
            clearProgress(lessonId, id);
            if (completing && sent !== status) {
              // Written `exited` for a refused answer, below: not completed.
              settleAnswers(lessonId, id);
              setCompletionFailed(true);
            } else if (completing) {
              setCompletionSaved(true);
              setCompletionFailed(false);
            }
          })
          .catch((err: unknown) => {
            // S52: taken off the child's list - nothing to hold or resend.
            const gone = lessonWithdrawnFrom(err);
            if (gone) {
              setWithdrawn(gone);
              return;
            }
            notSent(sent);
          });

      /*
       * A COMPLETION NEVER GOES AHEAD OF ITS ANSWERS (Lydia, 6 Oct): the
       * engine must not book one with no check data behind it. Answers this
       * visit holds on the device are sent first; while any is still held
       * the completion is held with it, and when one has been refused for
       * good the lesson is written `exited` at the same place instead, so it
       * comes back. With nothing held - every online visit - it goes at once,
       * as it always has.
       */
      if (completing && holdsAnswers(lessonId, id)) {
        void sendHeldAnswers(lessonId, id).then((answers) => {
          if (answers === "held") notSent(status);
          else send(answers === "refused" ? LESSON_STATUS.EXITED : status);
        });
        return;
      }
      send(status);
    },
    [lessonId, assignmentId],
  );

  useEffect(() => {
    if (!enabled || !getToken()) return;
    let cancelled = false;
    let opening = false;
    const release = claimSlot(lessonId, localId);
    // Taken now for the same reason `write` takes it early - see there.
    const owner = getSession()?.userId ?? null;

    const open = () => {
      if (cancelled || opening || sessionId.current || refused.current) return;
      opening = true;
      void lessonsApi
        .startSession(lessonId)
        .then((res) => {
          opening = false;
          if (cancelled) return;
          sessionId.current = res.sessionId;
          sessionFailed.current = false;
          setIssued(res.sessionId);
          setOpened(res);
          // What was held without a session is ours to send now, under it -
          // the answers too, first, which a completion below waits for.
          clearProgress(lessonId, localId);
          adoptAnswers(lessonId, localId, res.sessionId);
          if (holdsAnswers(lessonId, res.sessionId)) {
            void sendHeldAnswers(lessonId, res.sessionId);
          }
          // Anything reported while the session was opening.
          const held = pending.current;
          pending.current = null;
          if (held) write(held.status, held);
        })
        .catch((err: unknown) => {
          opening = false;
          // S52: the lesson was taken off the child's list. The server's
          // answer, the same every time: not held, not retried.
          const gone = lessonWithdrawnFrom(err);
          if (gone) {
            refused.current = true;
            pending.current = null;
            if (!cancelled) setWithdrawn(gone);
            return;
          }
          /*
           * A COMPLETED LESSON WITH NO SITTING TO REOPEN (409
           * `completed_session_unavailable`). Not a failed open: it is the
           * server's answer, and the same one every time. So not held, not
           * retried - on the connection's return or the next move - and no
           * "couldn't save" claim: nothing was owed. The player shows the
           * lesson's nothing-state.
           *
           * AND A LESSON WITH AN EARLIER IDEA STILL TO WORK THROUGH (409
           * `prerequisite_work_required`): the same refusal every time until
           * that work is done, so the same nothing-state (the Hub, 10 Dec).
           */
          if (
            isCompletedSessionUnavailable(err) ||
            isPrerequisiteWorkRequired(err)
          ) {
            refused.current = true;
            pending.current = null;
            if (!cancelled) setUnavailable(true);
            return;
          }
          // No session yet means no progress endpoint to call. The lesson
          // still plays; the position is held - even if the player has
          // already closed - and the completion screen is where a missed
          // save gets said.
          if (!cancelled) {
            sessionFailed.current = true;
            setCompletionFailed(true);
          }
          const held = pending.current;
          if (held) {
            holdProgress(
              lessonId,
              {
                sessionId: null,
                localId,
                ...held,
                ...(assignmentId ? { assignmentId } : {}),
              },
              owner,
            );
          }
        });
    };

    retryOpen.current = open;
    open();
    // The connection came back: try the session again.
    window.addEventListener("online", open);

    return () => {
      cancelled = true;
      retryOpen.current = null;
      window.removeEventListener("online", open);
      // Closed with no session: the flush is welcome to what is held now.
      release();
    };
  }, [lessonId, enabled, write, localId, assignmentId]);

  /*
   * THIS SESSION'S HELD WRITE IS OURS TO SEND while the player is open: on
   * the connection's return, below, and on Try again (`resend`). Claimed, so
   * the shell's flush on the same reconnect does not send it a second time;
   * released when the player closes, when the flush is the only one left.
   */
  useEffect(() => {
    if (!enabled || !issued) return;
    return claimSlot(lessonId, issued);
  }, [enabled, lessonId, issued]);

  // Back online: send whatever never landed.
  useEffect(() => {
    if (!enabled) return;
    const flush = () => {
      const held = unsent.current;
      if (!held || !sessionId.current) return;
      unsent.current = null;
      write(held.status, held);
    };
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [enabled, write]);

  // Anything held from a previous visit - including one that ended with the
  // player unmounting mid-failure - goes out as soon as a lesson is open again.
  useEffect(() => {
    if (!enabled) return;
    void flushPendingProgress();
  }, [enabled]);

  const report = useCallback<LessonProgressState["report"]>(
    (status, position) => {
      if (!enabled || !getToken()) return;
      if (!sessionId.current) {
        // Hold the latest only - an older position is never worth sending.
        pending.current = { status, ...position };
        if (sessionFailed.current) {
          // Kept past this player, and the session tried again.
          holdProgress(lessonId, {
            sessionId: null,
            localId,
            status,
            ...position,
            ...(assignmentId ? { assignmentId } : {}),
          });
          retryOpen.current?.();
        }
        return;
      }
      write(status, position);
    },
    [enabled, write, lessonId, localId, assignmentId],
  );

  /*
   * ONLY A COMPLETION STILL OWED. A completion written `exited` because an
   * answer was refused for good is not owed - sending it again as completed
   * would book a check with no answer behind it (Lydia, 6 Oct) - so there is
   * nothing to resend, and the lesson comes back on Home as it should.
   */
  const resend = useCallback(() => {
    if (!enabled || !getToken()) return;
    if (!sessionId.current) {
      // Held with no session: open one, and the completion goes under it.
      if (pending.current?.status !== LESSON_STATUS.COMPLETED) return;
      setCompletionFailed(false);
      retryOpen.current?.();
      return;
    }
    const held = unsent.current;
    if (held?.status !== LESSON_STATUS.COMPLETED) return;
    setCompletionFailed(false);
    unsent.current = null;
    write(held.status, held);
  }, [enabled, write]);

  if (!enabled) return IDLE;
  return {
    report,
    resend,
    completionFailed,
    completionSaved,
    sessionId: issued,
    saved,
    opened,
    unavailable,
    withdrawn,
    localId,
  };
}
