import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/lib/api/client";
import { noteServerClock, resetServerClock } from "@/lib/api/serverClock";
import { isServerPause, useServerPause } from "./useServerPause";

/**
 * /me's pause to the server's `retryAt`: the line frame 00 draws ("You can
 * try your password again in [n] minute(s).") must stay true while the screen
 * is open, and the pause must lift at the SERVER's moment.
 */

const NOW = Date.parse("2026-12-03T22:00:00Z");
const at = (ms: number) => new Date(NOW + ms).toISOString();
const MIN = 60_000;

const paused = (retryAt?: string) =>
  new ApiError(429, "Too Many Requests", {
    detail: { code: "too_many_attempts", ...(retryAt ? { retryAt } : {}) },
  });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  resetServerClock();
});

describe("which refusals are the server's pause", () => {
  it("is a 429, or too_many_attempts on any status", () => {
    expect(isServerPause(paused(at(MIN)))).toBe(true);
    expect(isServerPause(new ApiError(401, "x", { detail: { code: "too_many_attempts" } }))).toBe(true);
  });

  it("is not a wrong code, a wrong password, or a dropped connection", () => {
    expect(isServerPause(new ApiError(400, "x", { detail: { code: "verification_code_invalid" } }))).toBe(false);
    expect(isServerPause(new ApiError(401, "x", { detail: { code: "authentication_failed" } }))).toBe(false);
    expect(isServerPause(new TypeError("Failed to fetch"))).toBe(false);
  });
});

describe("the pause", () => {
  it("ignores a refusal that isn't one", () => {
    const { result } = renderHook(() => useServerPause());
    let started = true;
    act(() => {
      started = result.current.pauseFrom(new ApiError(400, "x", { detail: { code: "verification_code_invalid" } }));
    });
    expect(started).toBe(false);
    expect(result.current.paused).toBe(false);
  });

  it("says the whole minutes left, and keeps saying what is true as they pass", () => {
    const { result } = renderHook(() => useServerPause());
    act(() => {
      result.current.pauseFrom(paused(at(12 * MIN)));
    });
    expect(result.current.paused).toBe(true);
    expect(result.current.left).toBe("12 minutes");

    act(() => vi.advanceTimersByTime(MIN));
    expect(result.current.left).toBe("11 minutes");

    act(() => vi.advanceTimersByTime(10 * MIN + 30_000));
    expect(result.current.left).toBe("1 minute");
  });

  it("rounds up, so the door is open when they come back, and never says 0", () => {
    const { result } = renderHook(() => useServerPause());
    act(() => {
      result.current.pauseFrom(paused(at(61_000)));
    });
    expect(result.current.left).toBe("2 minutes");
    act(() => vi.advanceTimersByTime(31_000));
    expect(result.current.left).toBe("1 minute");
  });

  it("lifts at the server's moment, on the screen they are still on", () => {
    const { result } = renderHook(() => useServerPause());
    act(() => {
      result.current.pauseFrom(paused(at(2 * MIN)));
    });
    act(() => vi.advanceTimersByTime(2 * MIN - 1));
    expect(result.current.paused).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.paused).toBe(false);
    expect(result.current.left).toBeNull();
  });

  it("goes by the server's clock when the device's is wrong", () => {
    // This device runs ten minutes fast: the server's Date says 21:50.
    noteServerClock(
      new Response(null, { headers: { Date: new Date(NOW - 10 * MIN).toUTCString() } }),
    );
    const { result } = renderHook(() => useServerPause());
    act(() => {
      // Twelve minutes by the server's clock: 22:02 server time.
      result.current.pauseFrom(paused(new Date(NOW - 10 * MIN + 12 * MIN).toISOString()));
    });
    expect(result.current.left).toBe("12 minutes");
    act(() => vi.advanceTimersByTime(2 * MIN));
    // By the device's own clock it would be over now. It isn't.
    expect(result.current.paused).toBe(true);
    expect(result.current.left).toBe("10 minutes");
  });

  it("states no end the server didn't name, and holds until it is cleared", () => {
    const { result } = renderHook(() => useServerPause());
    act(() => {
      result.current.pauseFrom(paused());
    });
    expect(result.current.paused).toBe(true);
    expect(result.current.left).toBeNull();
    act(() => vi.advanceTimersByTime(60 * MIN));
    expect(result.current.paused).toBe(true);
    act(() => result.current.clear());
    expect(result.current.paused).toBe(false);
  });

  it("is no pause when the moment has already passed", () => {
    const { result } = renderHook(() => useServerPause());
    act(() => {
      result.current.pauseFrom(paused(at(-MIN)));
    });
    expect(result.current.paused).toBe(false);
  });
});
