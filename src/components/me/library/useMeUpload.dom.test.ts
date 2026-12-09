import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Activity, createElement, type ActivityProps } from "react";

const { create, status, confirm, list } = vi.hoisted(() => ({
  create: vi.fn(),
  status: vi.fn(),
  confirm: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/lib/api/uploads", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/uploads")>();
  return { ...actual, uploadsApi: { ...actual.uploadsApi, create, status, confirm, list } };
});

import { useMeUpload } from "./useMeUpload";
import { ApiError } from "@/lib/api/client";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * /me's upload, against the backend at e074d67 and Teslim's /me spec,
 * section 8. The poll is `useStagedUpload`'s, so its interval is its own.
 */

const POLL_MS = 2000;

const at = (over: Record<string, unknown>) => ({
  id: "u-1",
  status: "processing",
  stage: "reading_document",
  structure: { lessonId: null, modules: [] },
  error: null,
  ...over,
});
const refused = (code: number, detail?: unknown) => new ApiError(code, `HTTP ${code}`, detail);
const file = () => new File(["notes"], "osmosis.pdf");

const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const poll = () => flush(POLL_MS);

const mount = async () => {
  const hook = renderHook(() => useMeUpload());
  await flush();
  return hook;
};

const sent = async (subject?: string) => {
  const hook = await mount();
  await act(async () => {
    hook.result.current.send(file(), subject);
  });
  await flush();
  return hook;
};

beforeEach(() => {
  vi.useFakeTimers();
  clearSession();
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "me-1",
    role: "student",
  });
  create.mockReset().mockResolvedValue({ uploadId: "u-1", status: "processing", stage: "receiving_file" });
  status.mockReset();
  confirm.mockReset().mockResolvedValue({ lessonId: "l-1", lessonIds: ["l-1"], status: "confirmed" });
  list.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sending", () => {
  it("sends the file as one lesson, with the subject trimmed, and follows the stage", async () => {
    status.mockResolvedValue(at({ stage: "finding_sections" }));
    const { result } = await sent("  Biology ");

    expect(create).toHaveBeenCalledWith(expect.any(File), "lesson", "Biology");
    expect(result.current.state).toEqual({
      kind: "preparing",
      uploadId: "u-1",
      stage: "receiving_file",
      reused: false,
      resumed: false,
    });

    await poll();
    expect(status).toHaveBeenCalledWith("u-1");
    expect(result.current.state).toMatchObject({ kind: "preparing", stage: "finding_sections" });
  });

  it("sends no subject when none is typed", async () => {
    await sent("   ");

    expect(create.mock.calls[0][2]).toBeUndefined();
  });

  it("takes one file at a time", async () => {
    const { result } = await sent();

    await act(async () => {
      result.current.send(file());
    });

    expect(create).toHaveBeenCalledTimes(1);
  });

  it("sends once for a double press", async () => {
    create.mockReturnValue(new Promise(() => {}));
    const { result } = await mount();

    await act(async () => {
      result.current.send(file());
      result.current.send(file());
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(result.current.state).toEqual({ kind: "sending" });
  });
});

describe("prepared", () => {
  it("confirms the moment it is ready - once - and hands back the lesson", async () => {
    status.mockResolvedValue(at({ status: "ready", stage: "ready_to_assign" }));
    const { result } = await sent();

    await poll();
    await flush();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith("u-1");
    expect(result.current.state).toEqual({ kind: "prepared", lessonId: "l-1" });

    await poll();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("confirms once even when its effects run again (hidden and shown, as <Activity> does)", async () => {
    confirm.mockReturnValue(new Promise(() => {}));
    status.mockResolvedValue(at({ status: "ready" }));
    let mode: "visible" | "hidden" = "visible";
    const { result, rerender } = renderHook(() => useMeUpload(), {
      // `children` as the third argument (react/no-children-prop); the props
      // type wants it among the props, so they are asserted without it.
      wrapper: ({ children }) => createElement(Activity, { mode } as ActivityProps, children),
    });
    await flush();
    await act(async () => {
      result.current.send(file());
    });
    await flush();
    await poll();
    expect(result.current.state).toEqual({ kind: "opening", uploadId: "u-1" });

    mode = "hidden";
    rerender();
    await flush();
    mode = "visible";
    rerender();
    await flush();

    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("is opening while the confirm is on its way", async () => {
    confirm.mockReturnValue(new Promise(() => {}));
    status.mockResolvedValue(at({ status: "ready" }));
    const { result } = await sent();

    await poll();

    expect(result.current.state).toEqual({ kind: "opening", uploadId: "u-1" });
  });

  it("opens the lesson an earlier confirm made, without confirming again", async () => {
    status.mockResolvedValue(
      at({ status: "confirmed", structure: { lessonId: "l-9", modules: [] } }),
    );
    const { result } = await sent();

    await poll();

    expect(confirm).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ kind: "prepared", lessonId: "l-9" });
  });

  it("says so when the server hands back an earlier upload of the same file", async () => {
    create.mockResolvedValue({ uploadId: "u-0", status: "ready", stage: "ready_to_assign", reused: true });
    status.mockReturnValue(new Promise(() => {}));
    const { result } = await sent();

    expect(result.current.state).toEqual({
      kind: "preparing",
      uploadId: "u-0",
      stage: "ready_to_assign",
      reused: true,
      resumed: false,
    });
  });
});

describe("could not prepare", () => {
  it.each([
    ["a file over 50 MB", 413, "Lesson file exceeds 50 MB"],
    ["an unreadable file", 400, "Could not read lesson file"],
    ["a file with no readable text", 400, "No readable lesson text was found"],
  ])("%s", async (_, code, detail) => {
    create.mockRejectedValue(refused(code, { detail }));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "could-not-prepare" });
    expect(status).not.toHaveBeenCalled();
  });

  it("a preparation that failed", async () => {
    status.mockResolvedValue(at({ status: "failed", failureReason: "Nevo could not prepare this one." }));
    const { result } = await sent();

    await poll();

    expect(result.current.state).toEqual({ kind: "could-not-prepare" });
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("refused", () => {
  const CONSENT = {
    code: "upload_consent_required",
    offer: "guardian_consent",
    guardianContact: "mum@example.com",
  };
  const ALLOWANCE = {
    code: "upload_allowance_exhausted",
    offer: "upgrade",
    usage: { used: 3, allowance: 3, resetsAt: "2026-12-31T23:00:00+00:00", tier: "free" },
    upgradeTo: { tier: "monthly_12", lessonsPerMonth: 12, priceNaira: 2499 },
  };

  it.each([
    ["consent outstanding", CONSENT],
    ["the month's lessons used", ALLOWANCE],
  ])("%s: the server's own body, for the limit panel", async (_, body) => {
    create.mockRejectedValue(refused(403, { detail: body }));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "refused", refusal: body });
  });

  it("a 403 it has no way out of is not dressed as a connection failure", async () => {
    create.mockRejectedValue(refused(403, { detail: { code: "student_required" } }));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "unshown", why: "unknown-refusal" });
  });

  it("nor is any other refusal", async () => {
    create.mockRejectedValue(refused(422, { detail: [{ loc: ["body", "file"] }] }));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "unshown", why: "unknown-refusal" });
  });
});

describe("unreachable", () => {
  it("before anything was staged: nothing to ask about again", async () => {
    create.mockRejectedValue(refused(0));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "unreachable", canResume: false });

    await act(async () => {
      result.current.send(file());
    });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("a 5xx on the send is ours, not the file's", async () => {
    create.mockRejectedValue(refused(503, { detail: { code: "unexpected_error" } }));
    const { result } = await sent();

    expect(result.current.state).toEqual({ kind: "unreachable", canResume: false });
  });

  it("lost while preparing: asks about the SAME upload again, and never sends the file twice", async () => {
    status.mockRejectedValue(refused(502));
    const { result } = await sent();
    await poll();
    await poll();
    await poll();

    expect(result.current.state).toEqual({ kind: "unreachable", canResume: true });

    status.mockResolvedValue(at({ stage: "preparing_adaptations" }));
    await act(async () => {
      result.current.resume();
    });
    await poll();

    expect(result.current.state).toMatchObject({ kind: "preparing", stage: "preparing_adaptations" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("lost at the confirm: confirms again", async () => {
    status.mockResolvedValue(at({ status: "ready" }));
    confirm.mockRejectedValueOnce(refused(503));
    const { result } = await sent();
    await poll();
    await flush();

    expect(result.current.state).toEqual({ kind: "unreachable", canResume: true });

    await act(async () => {
      result.current.resume();
    });
    await flush();

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(result.current.state).toEqual({ kind: "prepared", lessonId: "l-1" });
  });
});

describe("what has no frame or meaning yet", () => {
  it("a cancelled upload, which nothing sets (ME-K12 part 2)", async () => {
    status.mockResolvedValue(at({ status: "cancelled" }));
    const { result } = await sent();

    await poll();

    expect(result.current.state).toEqual({ kind: "unshown", why: "cancelled" });
  });

  it("a confirmed upload naming no lesson", async () => {
    status.mockResolvedValue(at({ status: "confirmed" }));
    const { result } = await sent();

    await poll();

    expect(result.current.state).toEqual({ kind: "unshown", why: "no-lesson" });
  });
});

describe("after a reload", () => {
  it("follows the newest upload still being prepared, and says it was picked up again", async () => {
    list.mockResolvedValue([at({ id: "u-7", stage: "finding_sections" })]);
    status.mockResolvedValue(at({ id: "u-7", status: "ready" }));
    const { result } = await mount();

    expect(list).toHaveBeenCalledWith({ unsettledOnly: true, limit: 1 });
    expect(result.current.state).toEqual({
      kind: "preparing",
      uploadId: "u-7",
      stage: "finding_sections",
      reused: false,
      resumed: true,
    });

    await poll();
    await flush();

    expect(confirm).toHaveBeenCalledWith("u-7");
    expect(result.current.state).toEqual({ kind: "prepared", lessonId: "l-1" });
  });

  it("stays where it was with nothing in flight, or when the read fails", async () => {
    const quiet = await mount();
    expect(quiet.result.current.state).toEqual({ kind: "idle" });
    quiet.unmount();

    list.mockRejectedValue(refused(503));
    const failed = await mount();
    expect(failed.result.current.state).toEqual({ kind: "idle" });
  });

  it("never takes over from a file chosen while it was asking", async () => {
    let answer: (rows: unknown[]) => void = () => {};
    list.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    status.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useMeUpload());
    await act(async () => {
      result.current.send(file());
    });
    await flush();

    await act(async () => {
      answer([at({ id: "u-7" })]);
    });

    expect(result.current.state).toMatchObject({ kind: "preparing", uploadId: "u-1", resumed: false });
  });

  it("is still the upload picked up again once a lost check is asked again", async () => {
    list.mockResolvedValue([at({ id: "u-7", stage: "finding_sections" })]);
    status.mockRejectedValue(refused(502));
    const { result } = await mount();
    await poll();
    await poll();
    await poll();
    expect(result.current.state).toEqual({ kind: "unreachable", canResume: true });

    status.mockResolvedValue(at({ id: "u-7", stage: "preparing_adaptations" }));
    await act(async () => {
      result.current.resume();
    });
    await poll();

    expect(result.current.state).toMatchObject({
      kind: "preparing",
      uploadId: "u-7",
      stage: "preparing_adaptations",
      resumed: true,
    });
  });
});

describe("reset", () => {
  it("goes back to choosing a file", async () => {
    create.mockRejectedValue(refused(413));
    const { result } = await sent();

    await act(async () => {
      result.current.reset();
    });

    expect(result.current.state).toEqual({ kind: "idle" });
  });
});
