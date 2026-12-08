import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { lessons } = vi.hoisted(() => ({ lessons: vi.fn() }));
vi.mock("@/lib/api/me/library", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/me/library")>();
  return { ...actual, meLibraryApi: { ...actual.meLibraryApi, lessons } };
});

import { POLL_MS } from "@/hooks/useStagedUpload";
import type { MeLesson } from "@/lib/api/me/library";
import { useMeLibraryLessons } from "./useMeLibraryLessons";

/**
 * The learner's own lessons, as Home and the Lessons tab both read them: once,
 * then again on the upload's own interval while any is still being prepared,
 * so a card saying "Being prepared" turns into the lesson without the page
 * reopening (the Hub, check 66; an untrue state, Lydia, 4 Nov).
 */

const lesson = (id: string, status: MeLesson["status"] = "completed"): MeLesson => ({
  id,
  title: id,
  status,
  sourceType: "upload",
  segmentCount: 6,
  subject: null,
  estimatedMinutes: 12,
  createdAt: "2026-12-01T09:00:00Z",
});

const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  lessons.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useMeLibraryLessons", () => {
  it("is reading until the list answers, then holds what it said", async () => {
    lessons.mockResolvedValue([lesson("a")]);
    const { result } = renderHook(() => useMeLibraryLessons());
    expect(result.current).toEqual({ kind: "reading" });

    await flush();
    expect(result.current).toEqual({ kind: "read", lessons: [lesson("a")] });
  });

  it("reads once when nothing is being prepared", async () => {
    lessons.mockResolvedValue([lesson("a"), lesson("b", "failed")]);
    renderHook(() => useMeLibraryLessons());
    await flush();
    await flush(POLL_MS * 5);

    expect(lessons).toHaveBeenCalledTimes(1);
  });

  it("reads again on the upload's interval while a lesson is being prepared, and stops once none is", async () => {
    lessons
      .mockResolvedValueOnce([lesson("a", "pending")])
      .mockResolvedValueOnce([lesson("a", "processing")])
      .mockResolvedValue([lesson("a")]);
    const { result } = renderHook(() => useMeLibraryLessons());
    await flush();
    expect(lessons).toHaveBeenCalledTimes(1);

    // Not before the interval, then once each time it comes round.
    await flush(POLL_MS - 1);
    expect(lessons).toHaveBeenCalledTimes(1);
    await flush(1);
    expect(lessons).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual({ kind: "read", lessons: [lesson("a", "processing")] });
    await flush(POLL_MS);
    expect(lessons).toHaveBeenCalledTimes(3);
    expect(result.current).toEqual({ kind: "read", lessons: [lesson("a")] });

    // Nothing is being prepared now, so nothing more is asked.
    await flush(POLL_MS * 5);
    expect(lessons).toHaveBeenCalledTimes(3);
  });

  it("keeps the last list when a re-read fails, and asks again on the next interval", async () => {
    lessons
      .mockResolvedValueOnce([lesson("a", "processing")])
      .mockRejectedValueOnce(new Error("no network"))
      .mockResolvedValue([lesson("a")]);
    const { result } = renderHook(() => useMeLibraryLessons());
    await flush();
    await flush(POLL_MS);

    expect(lessons).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual({ kind: "read", lessons: [lesson("a", "processing")] });

    await flush(POLL_MS);
    expect(lessons).toHaveBeenCalledTimes(3);
    expect(result.current).toEqual({ kind: "read", lessons: [lesson("a")] });
  });

  it("is unread when the first read fails, and asks nothing more", async () => {
    lessons.mockRejectedValue(new Error("no network"));
    const { result } = renderHook(() => useMeLibraryLessons());
    await flush();

    expect(result.current).toEqual({ kind: "unread" });
    await flush(POLL_MS * 5);
    expect(lessons).toHaveBeenCalledTimes(1);
  });

  it("stops when the page goes, between reads or during one", async () => {
    let answer: (rows: MeLesson[]) => void = () => {};
    lessons
      .mockResolvedValueOnce([lesson("a", "processing")])
      .mockImplementationOnce(() => new Promise<MeLesson[]>((resolve) => (answer = resolve)));
    const between = renderHook(() => useMeLibraryLessons());
    await flush();
    between.unmount();
    await flush(POLL_MS * 5);
    expect(lessons).toHaveBeenCalledTimes(1);

    lessons.mockReset();
    lessons
      .mockResolvedValueOnce([lesson("a", "processing")])
      .mockImplementationOnce(() => new Promise<MeLesson[]>((resolve) => (answer = resolve)));
    const during = renderHook(() => useMeLibraryLessons());
    await flush();
    await flush(POLL_MS);
    expect(lessons).toHaveBeenCalledTimes(2);
    during.unmount();
    // The read that was out comes back still preparing: nothing follows it.
    answer([lesson("a", "processing")]);
    await flush(POLL_MS * 5);
    expect(lessons).toHaveBeenCalledTimes(2);
  });

  it("asks nothing while it is off, and knows nothing", async () => {
    lessons.mockResolvedValue([lesson("a")]);
    const { result } = renderHook(() => useMeLibraryLessons(false));
    await flush(POLL_MS * 5);

    expect(lessons).not.toHaveBeenCalled();
    expect(result.current).toEqual({ kind: "reading" });
  });
});
