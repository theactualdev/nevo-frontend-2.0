import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { list, update } = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/api/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/settings")>();
  return { ...actual, notificationPrefsApi: { list, update } };
});

import { useTeacherSettings } from "./useTeacherSettings";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * T195. The preferences write answers with what it refused, "so a settings
 * screen can show what landed" - and the screen said "Saved" over any 2xx.
 */

/** As the server holds them: `reports` too, which C11 does not show (tc-107). */
const ROWS = [
  { category: "attention", inApp: true, email: false },
  { category: "messages", inApp: true, email: true },
  { category: "reports", inApp: false, email: false },
  { category: "weekly_summary", inApp: false, email: true },
];

beforeEach(() => {
  clearSession();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher" as never,
  });
  list.mockReset().mockResolvedValue(ROWS);
  update.mockReset();
});

const saving = async () => {
  const { result } = renderHook(() => useTeacherSettings());
  await waitFor(() => expect(result.current.ready).toBe(true));
  let ok: boolean | undefined;
  await act(async () => {
    ok = await result.current.save();
  });
  return { result, ok };
};

describe("saving notification preferences", () => {
  it("says Saved when everything was taken", async () => {
    update.mockResolvedValue({ preferences: ROWS, savedCount: 3, rejected: [] });
    const { result, ok } = await saving();

    expect(ok).toBe(true);
    expect(result.current.saveState).toBe("saved");
  });

  it("does not say Saved when the server refused some of it", async () => {
    update.mockResolvedValue({
      preferences: ROWS.slice(0, 2),
      savedCount: 2,
      rejected: [{ category: "messages", reason: "unknown_category" }],
    });
    const { result, ok } = await saving();

    expect(ok).toBe(false);
    expect(result.current.saveState).toBe("failed");
  });

  it("still says Saved for a deployment that reports nothing refused", async () => {
    update.mockResolvedValue({ preferences: ROWS, savedCount: 3 });
    const { result } = await saving();

    expect(result.current.saveState).toBe("saved");
  });
});

/**
 * T237. Every write sends all three categories - so saving over preferences it
 * never managed to read would overwrite the two untouched ones with defaults,
 * and switch off each category's email, which has no control on this screen.
 */
describe("the guards on a preferences write", () => {
  it("refuses to save over preferences it could not read", async () => {
    list.mockRejectedValue(new Error("network"));
    const { result } = renderHook(() => useTeacherSettings());
    await waitFor(() => expect(result.current.failed).toBe(true));

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save();
    });

    expect(ok).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(result.current.saveState).toBe("failed");
  });

  it("sends back the email choice it read, which this screen has no switch for", async () => {
    update.mockResolvedValue({ preferences: ROWS, savedCount: 3, rejected: [] });
    await saving();

    const sent = update.mock.calls[0][0] as { category: string; email: boolean }[];
    expect(sent.find((r) => r.category === "messages")?.email).toBe(true);
    expect(sent.find((r) => r.category === "attention")?.email).toBe(false);
  });

  it("sends the in-app choice the teacher changed", async () => {
    update.mockResolvedValue({ preferences: ROWS, savedCount: 3, rejected: [] });
    const { result } = renderHook(() => useTeacherSettings());
    await waitFor(() => expect(result.current.ready).toBe(true));
    act(() => result.current.set("messages", false));
    await act(async () => {
      await result.current.save();
    });

    const sent = update.mock.calls[0][0] as { category: string; inApp: boolean }[];
    expect(sent.find((r) => r.category === "messages")?.inApp).toBe(false);
  });
});

/**
 * S45 (backend 6e6f609; Lydia, L109). "Weekly summary" is back over the weekly
 * notice's own category, `weekly_summary`. It wrote `reports` until tc-107
 * took it off, and `reports` - the admin roster-sync notices - is still
 * neither shown nor written.
 */
describe("the weekly summary", () => {
  it("reads the teacher's stored choice for weekly_summary", async () => {
    const { result } = renderHook(() => useTeacherSettings());
    await waitFor(() => expect(result.current.ready).toBe(true));

    expect(result.current.values.weekly_summary).toBe(false);
    expect(Object.keys(result.current.values).sort()).toEqual(["attention", "messages", "weekly_summary"]);
  });

  it("writes weekly_summary, keeps its email channel, and never writes reports", async () => {
    update.mockResolvedValue({ preferences: ROWS, savedCount: 3, rejected: [] });
    const { result } = renderHook(() => useTeacherSettings());
    await waitFor(() => expect(result.current.ready).toBe(true));
    act(() => result.current.set("weekly_summary", true));
    await act(async () => {
      await result.current.save();
    });

    const sent = update.mock.calls[0][0] as { category: string; inApp: boolean; email: boolean }[];
    expect(sent.map((r) => r.category).sort()).toEqual(["attention", "messages", "weekly_summary"]);
    expect(sent.find((r) => r.category === "weekly_summary")).toEqual({
      category: "weekly_summary",
      inApp: true,
      email: true,
    });
  });

  // The server sends a category nobody has saved a choice for, so the switch
  // starts on where nothing is stored - never drawn off over notices that
  // keep arriving.
  it("starts on where nothing is stored, as the server sends it", async () => {
    list.mockResolvedValue(ROWS.filter((r) => r.category !== "weekly_summary"));
    const { result } = renderHook(() => useTeacherSettings());
    await waitFor(() => expect(result.current.ready).toBe(true));

    expect(result.current.values.weekly_summary).toBe(true);
  });
});
