"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiErrorCode } from "@/lib/api/client";
import { msUntilServerTime } from "@/lib/api/serverClock";
import { throttleEndsAt } from "@/lib/auth/loginFailure";
import { pauseLength } from "@/components/student/Auth/ThrottledPause";

/**
 * /ME'S PAUSE, TO THE SERVER'S `retryAt` (plan, shared piece 6): the code
 * screen, sign-in and the waiting screen all meet the same refusal - 429
 * `too_many_attempts`, always with `retryAt` (`individual_auth.py`,
 * `product_auth.py`, `guardian_consent.py` at e074d67).
 *
 * NOT A NEW HELPER. The school's doors already read the moment from the
 * refusal (`throttleEndsAt`) and say it in whole minutes (`pauseLength`, D154:
 * rounded up, never below one, the noun agreeing). /me's sign-in frame draws
 * the same line - "You can try your password again in [n] minute(s)." - from
 * "the real remaining value", so this keeps that value true while the screen
 * stays open: it changes each time a whole minute passes, and the pause lifts
 * at the server's moment.
 *
 * THE SERVER'S CLOCK, NOT THE DEVICE'S (`msUntilServerTime`): a phone set ten
 * minutes fast would otherwise say the pause is over while the server still
 * refuses, and the learner would be told to try again into a refusal.
 *
 * The words around `left` are each screen's own: sign-in's are frame 00's,
 * the code screen's Lydia's (8 Dec, ME-C2), and the waiting screen's its own
 * (ME-C10).
 */

/** Is this refusal the server's pause? Read on any status, as the doors do. */
export function isServerPause(cause: unknown): boolean {
  return (
    cause instanceof ApiError &&
    (cause.status === 429 || apiErrorCode(cause.detail) === "too_many_attempts")
  );
}

export interface ServerPause {
  /** A pause is on. */
  paused: boolean;
  /**
   * What is left, as D154 says it: "12 minutes", "1 minute". Null when no
   * pause is on, or the server named no end - then no screen states one.
   */
  left: string | null;
  /** Start the pause from a refusal. False, and nothing changes, if it isn't one. */
  pauseFrom: (cause: unknown) => boolean;
  /** End the pause before the server's moment (the learner left the step). */
  clear: () => void;
}

interface PauseState {
  /** `retryAt`, epoch ms, or null when the server named no end. */
  ends: number | null;
  /** Ms left by the server's clock, when last read. Null with no end. */
  msLeft: number | null;
}

function read(ends: number | null): PauseState | null {
  if (ends === null) return { ends, msLeft: null };
  const msLeft = msUntilServerTime(new Date(ends).toISOString());
  return msLeft !== null && msLeft > 0 ? { ends, msLeft } : null;
}

export function useServerPause(): ServerPause {
  const [pause, setPause] = useState<PauseState | null>(null);

  const pauseFrom = useCallback((cause: unknown) => {
    if (!isServerPause(cause)) return false;
    // A moment already past is no pause at all: the server would take the
    // next try.
    setPause(read(throttleEndsAt(cause)));
    return true;
  }, []);

  const clear = useCallback(() => setPause(null), []);

  useEffect(() => {
    if (pause === null || pause.msLeft === null) return;
    // Wake as the whole minutes left change - (n-1) minutes exactly - and
    // read the server's clock again then, so a late timer corrects itself.
    const toNextMinute = ((pause.msLeft - 1) % 60_000) + 1;
    const timer = setTimeout(
      () => setPause((p) => (p === null ? p : read(p.ends))),
      toNextMinute,
    );
    return () => clearTimeout(timer);
  }, [pause]);

  return {
    paused: pause !== null,
    left:
      pause === null || pause.msLeft === null
        ? null
        : pauseLength(Math.ceil(pause.msLeft / 1000)),
    pauseFrom,
    clear,
  };
}
