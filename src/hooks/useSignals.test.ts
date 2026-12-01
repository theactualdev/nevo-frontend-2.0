import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useEffect } from "react";
import type { SessionOutcome } from "./useSignals";

/** Typed so `submitBatch.mock.calls` carries a real tuple and needs no casts. */
interface Envelope {
  sessionId: string;
  lessonId: string | null;
  sessionType: string;
  startedAt: string;
  endedAt?: string;
  completionStatus?: string;
  exitPosition?: string;
  breakCount?: number;
  proactiveAdjustmentsCount?: number;
}
interface Event {
  type: string;
  timestamp: string;
  payload?: Record<string, unknown>;
}

/** With the options a send carries: `keepalive`, and a last try's token. */
type SubmitBatch = (
  envelope: Envelope,
  events: Event[],
  options?: Record<string, unknown>,
) => Promise<{ sessionId: string; acceptedEvents: number; lessonWithdrawn?: boolean }>;
const submitBatch = vi.fn<SubmitBatch>(async (_envelope, events) => ({
  sessionId: "s",
  acceptedEvents: events.length,
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, signalsApi: { submitBatch } };
});

/** The consent gate's answer. Consented unless a test says otherwise. */
const consentGate = (status: string) => ({
  studentId: "user-1",
  granted: status === "confirmed",
  blocked: false,
  requiredType: "data_processing",
  status,
});
const myConsentGate = vi.fn();
vi.mock("@/lib/api/consents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/consents")>();
  return { ...actual, consentsApi: { ...actual.consentsApi, myConsentGate } };
});

const { useSignals } = await import("./useSignals");
const { ApiError } = await import("@/lib/api");
const { clearSession, setSession } = await import("@/lib/auth/session");
const { forgetSignals, holdSignals } = await import("@/lib/signals/outbox");
const { announceSessionEnd } = await import("@/lib/auth/sessionEnd");
const { openDoor } = await import("@/lib/auth/doorSession");

/**
 * These tests encode a defect that destroyed real data silently.
 *
 * Signal ingest is Bearer-only, and a 4xx batch is DROPPED rather than retried
 * - correctly, since a contract rejection would fail identically every five
 * seconds forever. But onboarding happens BEFORE an account exists, so every
 * pre-auth batch 401'd and was dropped: a child's entire baseline profiling
 * stream, gone, with nothing on screen to show it. Both failure paths ended in
 * silence, which is why nothing surfaced it until the wire was read.
 *
 * The fix holds the queue while unauthenticated and flushes once a session
 * exists. The first two tests are the fix; without them a future refactor
 * "simplifying" the token check would reintroduce the loss invisibly.
 */

const UUID = "fd0cba6c-0828-48e3-8510-c78146a5d449";
const LESSON = "9c1e77aa-1111-4222-8333-444455556666";

const signIn = () =>
  setSession({
    token: "tok-test",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "user-1",
    role: "student",
  });

/**
 * Let the consent gate's read answer, and what it sets off, settle. The
 * stream sends nothing for a signed-in child before it has (SCRUM-257).
 */
const answered = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

beforeEach(() => {
  submitBatch.mockClear();
  clearSession();
  vi.restoreAllMocks();
  myConsentGate.mockReset();
  myConsentGate.mockResolvedValue(consentGate("confirmed"));
});

describe("useSignals", () => {
  it("does not send while signed out - and does not lose the events either", async () => {
    const { result } = renderHook(() =>
      useSignals(UUID, undefined, "onboarding"),
    );
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", { phase: "pre-auth" });
      result.current.flush();
    });

    // Nothing sent: a 401 batch would be dropped, taking the events with it.
    expect(submitBatch).not.toHaveBeenCalled();

    // ...and the events are still held, so signing in delivers them - once
    // that child's consent is read as allowing it (SCRUM-257).
    signIn();
    await answered();
    await act(async () => {
      result.current.flush();
    });
    expect(submitBatch).toHaveBeenCalledTimes(1);
    // The batch carries a device-context event alongside the tracked one, so
    // the assertion is that the PRE-AUTH event survived the wait - not a count.
    const [, events] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.phase === "pre-auth")).toBe(true);
  });

  it("labels a non-lesson stream and sends no lesson id for it", async () => {
    signIn();
    const { result } = renderHook(() =>
      useSignals(UUID, undefined, "onboarding"),
    );
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", {});
      result.current.flush();
    });

    const [envelope] = submitBatch.mock.calls[0];
    expect(envelope.sessionType).toBe("onboarding");
    // `lessonId` is nullable now; onboarding is not a lesson and must not
    // borrow an id to satisfy a required field, as it once did.
    expect(envelope.lessonId).toBeNull();
    expect(envelope.sessionId).toBe(UUID);
  });

  it("sends the lesson id for a lesson stream", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", {});
      result.current.flush();
    });

    const [envelope] = submitBatch.mock.calls[0];
    expect(envelope.sessionType).toBe("lesson");
    expect(envelope.lessonId).toBe(LESSON);
  });

  it("holds a lesson stream that has no lesson id yet", async () => {
    signIn();
    // A lesson session id arrives asynchronously. Sending before it lands
    // would post a batch the validator refuses, so the events wait.
    const { result } = renderHook(() => useSignals(UUID, undefined, "lesson"));
    await answered();

    await act(async () => {
      result.current.trackEvent("time_on_segment", {});
      result.current.flush();
    });
    expect(submitBatch).not.toHaveBeenCalled();
  });

  it("sends nothing when there is nothing to send", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    await act(async () => {
      result.current.flush();
    });
    expect(submitBatch).not.toHaveBeenCalled();
  });
});

/*
 * THE CLOCK. Frontend §2 and rule 4.
 *
 * Every event used to be stamped `new Date().toISOString()`, read fresh from
 * the device wall clock. A clock correction landing mid-lesson - an NTP sync on
 * an unsynced Android, a child changing the date - shifted every subsequent
 * timestamp, corrupting every latency that spanned it and able to reorder the
 * stream outright. Latency is the primary signal for three of the four
 * affective states, and §2 is blunt that precision the client did not send
 * cannot be recovered.
 *
 * The events are now dated from a per-session anchor: one wall reading and one
 * `performance.now()` reading taken together, then `wall + (now - perf)`. The
 * wire is unchanged - still `format: date-time` - and every within-session
 * delta is now the difference of two monotonic readings.
 */
describe("the clock the engine measures latency from", () => {
  it("keeps deltas true when the device clock jumps mid-session", async () => {
    let perf = 1_000;
    let wall = Date.parse("2026-09-17T09:00:00.000Z");
    vi.spyOn(performance, "now").mockImplementation(() => perf);
    vi.spyOn(Date, "now").mockImplementation(() => wall);

    const { result } = renderHook(() => useSignals(UUID, LESSON));
    signIn();
    await answered();

    act(() => result.current.trackEvent("time_on_segment", { step: 1 }));
    // 250ms of real time passes...
    perf += 250;
    // ...and the device clock is corrected backwards by an hour in the middle
    // of it. Under the old code this event was stamped an hour BEFORE the one
    // that preceded it.
    wall -= 60 * 60 * 1000;
    act(() => result.current.trackEvent("time_on_segment", { step: 2 }));

    await act(async () => {
      await result.current.flush();
    });

    const events = submitBatch.mock.calls[0]![1];
    const timed = events.filter((e) => e.type !== "session_context");
    const delta =
      Date.parse(timed[1]!.timestamp) - Date.parse(timed[0]!.timestamp);

    // The only number that matters: 250ms of monotonic time, measured as 250ms.
    expect(delta).toBe(250);
    // And the stream is still in order, which the wall clock could not promise.
    expect(delta).toBeGreaterThan(0);
  });

  it("dates the envelope from the same anchor as its events", async () => {
    let perf = 500;
    const wall = Date.parse("2026-09-17T10:00:00.000Z");
    vi.spyOn(performance, "now").mockImplementation(() => perf);
    vi.spyOn(Date, "now").mockImplementation(() => wall);

    const { result } = renderHook(() => useSignals(UUID, LESSON));
    signIn();
    await answered();

    act(() => result.current.trackEvent("time_on_segment", { step: 1 }));
    perf += 40;
    await act(async () => {
      await result.current.flush();
    });

    const [envelope, events] = submitBatch.mock.calls[0]!;
    // An envelope dated later than the events it carries is the defect the
    // session-reset comment already warns about; deriving both from one anchor
    // makes it unrepresentable.
    expect(Date.parse(envelope.startedAt)).toBeLessThanOrEqual(
      Date.parse(events[0]!.timestamp),
    );
  });
});

describe("the last event before a component goes", () => {
  /*
   * React runs this hook's cleanup before the cleanups of effects its caller
   * declared after it. The player's time-on-segment event is exactly such a
   * cleanup, so the hook flushed and THEN the last segment's timing landed in
   * a queue nothing would flush again - lost on every exit and completion.
   */
  it("is sent even when the caller queues it in its own unmount cleanup", async () => {
    signIn();
    const { unmount } = renderHook(() => {
      const { trackEvent } = useSignals(UUID, LESSON, "lesson");
      // Declared AFTER the hook, as the player's timing effect is.
      useEffectOnUnmount(() =>
        trackEvent("time_on_segment" as never, { segmentId: "last" }),
      );
    });
    await answered();

    unmount();
    await act(async () => {});

    const sent = submitBatch.mock.calls.flatMap(([, events]) => events);
    expect(sent.map((e) => e.payload?.segmentId)).toContain("last");
  });
});

function useEffectOnUnmount(fn: () => void) {
  useEffect(() => fn, [fn]);
}

/*
 * A BACKLOG IS SENT IN PIECES THE CONTRACT TAKES. `SignalBatchRequest.events`
 * is `maxItems: 100`; a held queue holds 200, and the whole queue went as one
 * batch - so a 422 dropped every event in it.
 */
describe("a backlog larger than one request", () => {
  it("goes in requests of at most 100, and all of it goes", async () => {
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();

    // Signed out, so it is held - up to the held cap.
    act(() => {
      for (let i = 0; i < 180; i++)
        result.current.trackEvent("time_on_segment", { i });
    });
    signIn();
    await answered();
    await act(async () => {
      result.current.flush();
    });

    const sizes = submitBatch.mock.calls.map(([, events]) => events.length);
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(100);
    const sent = submitBatch.mock.calls.flatMap(([, events]) => events);
    expect(sent.filter((e) => e.type === "time_on_segment")).toHaveLength(180);
  });
});

/*
 * WHAT A PAGE THAT IS GOING AWAY STILL OWES. The queue is a ref: backgrounding
 * and closing unmount nothing, an offline exit re-queued into a ref nothing
 * would flush again, and a 401 cleared the token and left the page.
 */
describe("signals that outlive their screen", () => {
  const OUTBOX = "nevo.signals.outbox";
  const held = () =>
    JSON.parse(window.localStorage.getItem(OUTBOX) ?? "[]") as {
      userId: string;
      events: Event[];
    }[];

  it("sends as the tab is hidden, on a request that can outlive it", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { step: 1 }));

    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    try {
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
    } finally {
      delete (document as unknown as Record<string, unknown>).visibilityState;
    }

    expect(submitBatch).toHaveBeenCalledTimes(1);
    expect(submitBatch.mock.calls[0]).toContainEqual({ keepalive: true });
  });

  it("keeps a batch that failed offline after the lesson has gone", async () => {
    signIn();
    submitBatch.mockRejectedValueOnce(new ApiError(0, "offline"));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { last: true }));

    unmount();
    await act(async () => {});

    const [entry] = held();
    expect(entry?.userId).toBe("user-1");
    expect(entry?.events.some((e) => e.payload?.last === true)).toBe(true);
  });

  /*
   * A SESSION ENDING IS THE STREAM'S LAST CHANCE (19 Oct browser-storage
   * audit). What a dying session could not send was kept on the tablet for
   * the same child's next sign-in. It gets one try now, with the token that
   * session held, and none of it is written back onto the device.
   */
  it("gives what a dying session could not send one last try, and keeps none of it", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { first: true }));
    await act(async () => {
      result.current.flush();
    });
    submitBatch.mockClear();

    // A 401 elsewhere: the session ends, and then the page leaves.
    act(() => result.current.trackEvent("time_on_segment", { stranded: true }));
    clearSession();
    await act(async () => {});
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(submitBatch).toHaveBeenCalledTimes(1);
    const [, events, options] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.stranded === true)).toBe(true);
    expect(options).toMatchObject({ keepalive: true, token: "tok-test" });
    expect(held()).toEqual([]);
  });

  it("makes no try at another child's session ending", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { first: true }));
    await act(async () => {
      result.current.flush();
    });
    submitBatch.mockClear();
    act(() => result.current.trackEvent("time_on_segment", { mine: true }));

    act(() =>
      announceSessionEnd({ userId: "user-2", role: "student", token: "tok-2" }),
    );

    expect(submitBatch).not.toHaveBeenCalled();
    // Still this stream's, for its own child's next send.
    await act(async () => {
      result.current.flush();
    });
    expect(submitBatch.mock.calls[0][2]).not.toMatchObject({ token: "tok-2" });
  });

  it("holds a batch the server refused with 401, rather than dropping it", async () => {
    signIn();
    submitBatch.mockRejectedValueOnce(new ApiError(401, "expired"));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { late: true }));

    await act(async () => {
      result.current.flush();
    });

    expect(held()[0]?.events.some((e) => e.payload?.late === true)).toBe(true);
  });

  it("still drops a batch the contract refused", async () => {
    signIn();
    submitBatch.mockRejectedValueOnce(new ApiError(422, "invalid"));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });
    unmount();
    await act(async () => {});

    expect(held()).toEqual([]);
  });
});

/*
 * THE ENVELOPE SAYS HOW THE SESSION ENDED. It carried four fields, so every
 * batch - the last one included - went with the contract's defaults:
 * `in_progress` and no breaks, for a lesson finished after two of them.
 */
describe("the session envelope", () => {
  it("reports a completed session, when it ended and its breaks", async () => {
    signIn();
    const { result, rerender } = renderHook(
      ({ outcome }: { outcome: SessionOutcome | null }) =>
        useSignals(UUID, LESSON, "lesson", outcome),
      { initialProps: { outcome: null as SessionOutcome | null } },
    );
    await answered();
    act(() => {
      result.current.trackEvent("break_start", {});
      result.current.trackEvent("break_end", {});
    });
    rerender({ outcome: { completionStatus: "completed" } });
    await act(async () => {
      result.current.flush();
    });

    const [envelope] = submitBatch.mock.calls[0]!;
    expect(envelope.completionStatus).toBe("completed");
    expect(envelope.endedAt).toEqual(expect.any(String));
    expect(envelope.breakCount).toBe(1);
  });

  it("says where a child who left was", async () => {
    signIn();
    const { result, rerender } = renderHook(
      ({ outcome }: { outcome: SessionOutcome | null }) =>
        useSignals(UUID, LESSON, "lesson", outcome),
      { initialProps: { outcome: null as SessionOutcome | null } },
    );
    await answered();
    act(() => result.current.trackEvent("exit_attempt", {}));
    rerender({
      outcome: { completionStatus: "exited", exitPosition: "seg-3" },
    });
    await act(async () => {
      result.current.flush();
    });

    const [envelope] = submitBatch.mock.calls[0]!;
    expect(envelope.completionStatus).toBe("exited");
    expect(envelope.exitPosition).toBe("seg-3");
  });

  it("claims no ending while the session is still going", async () => {
    signIn();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });

    const [envelope] = submitBatch.mock.calls[0]!;
    expect(envelope.completionStatus).toBeUndefined();
    expect(envelope.endedAt).toBeUndefined();
  });

  it("carries the adaptations the child saw applied, as counted when it is sent (B42)", async () => {
    signIn();
    const applied = { current: { count: 0 } };
    const { result } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson", null, applied),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });
    // None yet is left to the contract's 0, not claimed.
    expect(submitBatch.mock.calls[0]![0]).not.toHaveProperty(
      "proactiveAdjustmentsCount",
    );

    applied.current.count = 2;
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });

    expect(submitBatch.mock.calls[1]![0].proactiveAdjustmentsCount).toBe(2);
  });
});

describe("the session's interpretation context", () => {
  const contextOf = async (setup: () => void) => {
    signIn();
    setup();
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });
    return submitBatch.mock.calls[0]![1].find(
      (e) => e.type === "session_context",
    )?.payload;
  };

  it("tags a 1024px touch tablet as a tablet", async () => {
    const payload = await contextOf(() => {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (q: string) =>
          ({ matches: q === "(pointer: coarse)", media: q }) as MediaQueryList,
      );
      vi.spyOn(window, "innerWidth", "get").mockReturnValue(1024);
    });
    expect(payload?.formFactor).toBe("tablet");
  });

  it("tags a 375px touch phone as a phone, the contract's word, never mobile", async () => {
    const payload = await contextOf(() => {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (q: string) =>
          ({ matches: q === "(pointer: coarse)", media: q }) as MediaQueryList,
      );
      vi.spyOn(window, "innerWidth", "get").mockReturnValue(375);
    });
    expect(payload?.formFactor).toBe("phone");
  });

  it("counts the child's own reduced-motion switch, not only the OS's", async () => {
    document.documentElement.dataset.reducedMotion = "true";
    try {
      const payload = await contextOf(() => {});
      expect(payload?.reducedMotion).toBe(true);
    } finally {
      delete document.documentElement.dataset.reducedMotion;
    }
  });

  it("carries the contract's two keys and nothing else", async () => {
    const payload = await contextOf(() => {});
    expect(Object.keys(payload ?? {}).sort()).toEqual([
      "formFactor",
      "reducedMotion",
    ]);
  });

  /*
   * FIRST IN THE STREAM, EVEN FOR A LESSON. A lesson's session id lands after
   * its first events, and the context was keyed on the id: "no id" matched "no
   * id", nothing was queued, and the context went in after the id arrived -
   * behind the events it was meant to frame.
   */
  it("comes first when events were tracked before the session id landed", async () => {
    signIn();
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useSignals(id, LESSON, "lesson"),
      { initialProps: { id: null as string | null } },
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { n: 1 }));
    rerender({ id: UUID });
    act(() => result.current.trackEvent("time_on_segment", { n: 2 }));
    await act(async () => {
      result.current.flush();
    });

    const types = submitBatch.mock.calls[0]![1].map((e) => e.type);
    expect(types).toEqual([
      "session_context",
      "time_on_segment",
      "time_on_segment",
    ]);
  });

  it("is sent once per session, and again for a new one", async () => {
    const OTHER = "0b8f3a52-5c1e-4d6a-9f00-112233445566";
    signIn();
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useSignals(id, LESSON, "lesson"),
      { initialProps: { id: UUID } },
    );
    await answered();
    act(() => {
      result.current.trackEvent("time_on_segment", {});
      result.current.trackEvent("time_on_segment", {});
    });
    await act(async () => {
      result.current.flush();
    });
    rerender({ id: OTHER });
    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });

    const contexts = (call: number) =>
      submitBatch.mock.calls[call]![1].filter(
        (e) => e.type === "session_context",
      ).length;
    expect(contexts(0)).toBe(1);
    expect(contexts(1)).toBe(1);
    expect(submitBatch.mock.calls[1]![0].sessionId).toBe(OTHER);
  });
});

/*
 * A GUARDIAN'S WITHDRAWAL STOPS THE STREAM. SCRUM-80: a withdrawal, and only a
 * withdrawal, stops processing - and only the baseline and the warm-up asked,
 * so a lesson went on sending for a child whose guardian had withdrawn.
 *
 * Each test signs in as its own child: the outbox remembers a withdrawal for
 * the life of the page, which in a test file is every test after it.
 */
describe("a withdrawn consent", () => {
  const OUTBOX = "nevo.signals.outbox";
  const held = () =>
    JSON.parse(window.localStorage.getItem(OUTBOX) ?? "[]") as {
      userId: string;
    }[];
  const signInAs = (userId: string) =>
    setSession({
      token: "tok-test",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      userId,
      role: "student",
    });
  /** Let the gate's answer, and anything it set off, settle. */
  const settle = () =>
    act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });

  it("sends nothing more once the gate reports it", async () => {
    signInAs("child-w1");
    myConsentGate.mockResolvedValue(consentGate("withdrawn"));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    await settle();

    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });

    expect(submitBatch).not.toHaveBeenCalled();
  });

  it("drops what was queued before the answer came, and keeps none of it", async () => {
    signInAs("child-w2");
    let answer!: (gate: unknown) => void;
    myConsentGate.mockReturnValue(new Promise((r) => (answer = r)));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { early: true }));

    answer(consentGate("withdrawn"));
    await settle();
    await act(async () => {
      result.current.flush();
    });
    unmount();
    await act(async () => {});

    expect(submitBatch).not.toHaveBeenCalled();
    expect(held()).toEqual([]);
  });

  it("deletes what the outbox held for that child, and nobody else's", async () => {
    const env = {
      sessionId: UUID,
      lessonId: LESSON,
      sessionType: "lesson" as const,
      startedAt: "2026-10-01T09:00:00.000Z",
    };
    const one = [{ type: "time_on_segment" as const, timestamp: env.startedAt }];
    holdSignals("child-w3", env, one);
    holdSignals("someone-else", env, one);
    // Offline, so the delivery the hook starts on mount keeps them held.
    submitBatch.mockRejectedValueOnce(new ApiError(0, "offline"));
    signInAs("child-w3");
    myConsentGate.mockResolvedValue(consentGate("withdrawn"));

    renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await settle();

    expect(held().map((h) => h.userId)).toEqual(["someone-else"]);
  });

  it.each(["not_sent", "pending"])(
    "is not what consent %s is, which stops nothing (SCRUM-121)",
    async (status) => {
      signInAs(`child-${status}`);
      myConsentGate.mockResolvedValue(consentGate(status));
      const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
      await answered();
      await settle();

      act(() => result.current.trackEvent("time_on_segment", {}));
      await act(async () => {
        result.current.flush();
      });

      expect(submitBatch).toHaveBeenCalledTimes(1);
    },
  );
});

/*
 * A CONSENT THAT CANNOT BE READ (SCRUM-257, Lydia, 20 Oct). The stream read a
 * failed read as "not withdrawn" and ran on. It fails closed now: nothing is
 * collected or sent for a signed-in child until an answer allows it, the read
 * goes again, and the child sees nothing of it.
 */
describe("a consent that cannot be read", () => {
  const OUTBOX = "nevo.signals.outbox";
  const heldFor = () =>
    (
      JSON.parse(window.localStorage.getItem(OUTBOX) ?? "[]") as {
        userId: string;
      }[]
    ).map((h) => h.userId);
  const signInAs = (userId: string) =>
    setSession({
      token: "tok-test",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      userId,
      role: "student",
    });
  const settle = () =>
    act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
  const env = {
    sessionId: UUID,
    lessonId: LESSON,
    sessionType: "lesson" as const,
    startedAt: "2026-10-01T09:00:00.000Z",
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  it("collects and sends nothing, and keeps nothing for later", async () => {
    signInAs("child-u1");
    myConsentGate.mockRejectedValue(new Error("network"));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    await answered();
    await settle();

    act(() => result.current.trackEvent("time_on_segment", {}));
    await act(async () => {
      result.current.flush();
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
    });
    unmount();
    await act(async () => {});

    expect(submitBatch).not.toHaveBeenCalled();
    expect(heldFor()).not.toContain("child-u1");
  });

  it("sends nothing before the read has answered, and all of it once it allows", async () => {
    signInAs("child-u2");
    let answer!: (gate: unknown) => void;
    myConsentGate.mockReturnValue(new Promise((r) => (answer = r)));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();

    act(() => result.current.trackEvent("time_on_segment", { early: true }));
    await act(async () => {
      result.current.flush();
    });
    expect(submitBatch).not.toHaveBeenCalled();

    answer(consentGate("confirmed"));
    await settle();
    await act(async () => {
      result.current.flush();
    });

    expect(submitBatch).toHaveBeenCalledTimes(1);
    const [, events] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.early === true)).toBe(true);
  });

  it("keeps nothing for later when the screen goes while it is still asking", async () => {
    signInAs("child-u8");
    myConsentGate.mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    act(() => result.current.trackEvent("time_on_segment", {}));

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    unmount();
    await act(async () => {});

    expect(submitBatch).not.toHaveBeenCalled();
    expect(heldFor()).not.toContain("child-u8");
  });

  it("drops what it kept while asking when the read fails", async () => {
    signInAs("child-u3");
    let fail!: (cause: unknown) => void;
    myConsentGate.mockReturnValue(new Promise((_, r) => (fail = r)));
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, LESSON, "lesson"),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { early: true }));

    fail(new Error("network"));
    await settle();
    await act(async () => {
      result.current.flush();
    });
    unmount();
    await act(async () => {});

    expect(submitBatch).not.toHaveBeenCalled();
    expect(heldFor()).not.toContain("child-u3");
  });

  it("asks again, and collects afresh once an answer allows it - nothing from the gap", async () => {
    vi.useFakeTimers();
    signInAs("child-u4");
    let fail!: (cause: unknown) => void;
    myConsentGate
      .mockReturnValueOnce(new Promise((_, r) => (fail = r)))
      .mockResolvedValue(consentGate("confirmed"));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    // Kept while asking, then the read fails: dropped, not sent later.
    act(() => result.current.trackEvent("time_on_segment", { asking: true }));
    fail(new Error("network"));
    await settle();
    act(() => result.current.trackEvent("time_on_segment", { gap: true }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    act(() => result.current.trackEvent("time_on_segment", { after: true }));
    await act(async () => {
      result.current.flush();
    });

    expect(myConsentGate).toHaveBeenCalledTimes(2);
    expect(submitBatch).toHaveBeenCalledTimes(1);
    const [, events] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.after === true)).toBe(true);
    expect(events.some((e) => e.payload?.gap === true)).toBe(false);
    expect(events.some((e) => e.payload?.asking === true)).toBe(false);
    // ...and it opens with its own context, as any stream does (G6).
    expect(events[0].type).toBe("session_context");
  });

  it("keeps what an earlier screen held for them, unsent, until an answer allows it", async () => {
    holdSignals("child-u5", env, [
      { type: "time_on_segment", timestamp: env.startedAt },
    ]);
    signInAs("child-u5");
    myConsentGate
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue(consentGate("confirmed"));
    renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await settle();
    // Another way delivery is set off: it must find them paused too.
    window.dispatchEvent(new Event("online"));
    await settle();
    await settle();

    expect(myConsentGate).toHaveBeenCalledTimes(2);
    expect(submitBatch).toHaveBeenCalledTimes(1);
    expect(heldFor()).not.toContain("child-u5");
  });

  it("holds them back while the read is failing, even when the device comes online", async () => {
    holdSignals("child-u6", env, [
      { type: "time_on_segment", timestamp: env.startedAt },
    ]);
    signInAs("child-u6");
    myConsentGate.mockRejectedValue(new Error("network"));
    renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await settle();
    window.dispatchEvent(new Event("online"));
    await settle();

    expect(submitBatch).not.toHaveBeenCalled();
    expect(heldFor()).toContain("child-u6");
  });

  it("makes no last try at a session's end before an answer has allowed it", async () => {
    signInAs("child-u7");
    myConsentGate.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await settle();
    act(() => result.current.trackEvent("time_on_segment", {}));

    act(() =>
      announceSessionEnd({ userId: "child-u7", role: "student", token: "tok-test" }),
    );
    await act(async () => {});

    expect(submitBatch).not.toHaveBeenCalled();
  });
});


/*
 * A STREAM ON A DOOR (19 Oct browser-storage audit). A refused SSO sign-in's
 * stream posted as the child whose session was still stored. A door holds
 * that session (`doorSession`): the stream sends nothing as it, keeps nothing
 * under it, and goes as the screen's own child once they sign in.
 */
describe("a stream on a door, with another child's session stored", () => {
  const OUTBOX = "nevo.signals.outbox";
  const heldFor = () =>
    (
      JSON.parse(window.localStorage.getItem(OUTBOX) ?? "[]") as {
        userId: string;
      }[]
    ).map((h) => h.userId);

  it("sends nothing as them, and keeps nothing of the screen's under them", async () => {
    signIn();
    const close = openDoor();
    const { result, unmount } = renderHook(() =>
      useSignals(UUID, undefined, "sso"),
    );
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { refused: true }));
    await act(async () => {
      result.current.flush();
    });

    unmount();
    await act(async () => {});
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    close();

    expect(submitBatch).not.toHaveBeenCalled();
    expect(heldFor()).not.toContain("user-1");
  });

  it("goes as the screen's own child once they sign in at it", async () => {
    signIn();
    const close = openDoor();
    const { result } = renderHook(() => useSignals(UUID, undefined, "sso"));
    await answered();
    act(() => result.current.trackEvent("time_on_segment", { mine: true }));

    setSession({
      token: "tok-sso",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      userId: "sso-child",
      role: "student",
    });
    await answered();
    await act(async () => {
      result.current.flush();
    });
    close();

    expect(submitBatch).toHaveBeenCalledTimes(1);
    const [, events] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.mine === true)).toBe(true);
  });

  it("does not take the held child's consent for unreadable: their own events keep their last try", async () => {
    /*
     * 05's hand-over (19 Oct). The client sends nothing with a held token,
     * so the consent read for it fails on the device (`heldAtDoor`). That is
     * a refusal to ask, not a consent that could not be read (SCRUM-257): the
     * outgoing child's own unsent events still get the last try any
     * sign-out gives them.
     */
    setSession({
      token: "tok-held",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      userId: "held-child",
      role: "student",
    });
    holdSignals(
      "held-child",
      {
        sessionId: UUID,
        lessonId: LESSON,
        sessionType: "lesson",
        startedAt: "2026-10-19T09:00:00.000Z",
      },
      [
        {
          type: "feeling_checkin",
          timestamp: "2026-10-19T09:00:01.000Z",
          payload: { theirs: true },
        },
      ],
    );
    myConsentGate.mockRejectedValue(
      new ApiError(0, "held", { heldAtDoor: true }),
    );
    const close = openDoor();
    renderHook(() => useSignals(UUID, undefined, "sso"));
    await answered();
    await act(async () => {});

    forgetSignals("held-child", "tok-held");
    close();

    expect(submitBatch).toHaveBeenCalledTimes(1);
    const [, events, options] = submitBatch.mock.calls[0];
    expect(events.some((e) => e.payload?.theirs === true)).toBe(true);
    expect(options).toMatchObject({ keepalive: true, token: "tok-held" });
  });
});

/**
 * S52 (Teslim, b9142de): the batch's receipt says when the lesson was taken
 * off the child's list while they were in it - the player ends it after the
 * part on screen.
 */
describe("useSignals - a lesson taken back while it is open (S52)", () => {
  it("reports the receipt's lessonWithdrawn, and nothing before it", async () => {
    signIn();
    submitBatch.mockImplementationOnce(async (_envelope, events) => ({
      sessionId: "s",
      acceptedEvents: events.length,
      lessonWithdrawn: true,
    }));
    const { result } = renderHook(() => useSignals(UUID, LESSON, "lesson"));
    await answered();
    expect(result.current.lessonWithdrawn).toBe(false);

    await act(async () => {
      result.current.trackEvent("time_on_segment", { segmentId: "seg-1", durationMs: 10 });
      result.current.flush();
    });
    await act(async () => {});

    expect(result.current.lessonWithdrawn).toBe(true);
  });
});
