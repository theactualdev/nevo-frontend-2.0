import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/api/notifications", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/notifications")>();
  return { ...actual, notificationsApi: { ...actual.notificationsApi, list } };
});

import { useTeacherNotifications } from "./useTeacherNotifications";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * CHECK 33: the server's `navigatesTo` was the row's link as sent. At b9142de
 * the modality-shift digest sends a page this console does not have, and the
 * attention digest sends Learning Support to teachers who cannot open it.
 */

const row = (id: string, navigatesTo: string | null) => ({
  notificationId: id,
  type: "attention_summary",
  title: "A row",
  description: "",
  read: false,
  createdAt: "2026-12-01T08:00:00Z",
  navigatesTo,
});

const FEED = [
  row("shift", "/teacher/adaptation-insights"),
  row("digest", "/teacher/learning-support"),
  row("reply", "/teacher/connect?thread=th-1"),
  row("pin", "/teacher/students/s-1/clear-pin?class=c-1"),
  row("none", null),
];

const hrefs = (notes: { id: string; href?: string }[]) =>
  Object.fromEntries(notes.map((n) => [n.id, n.href]));

beforeEach(() => {
  clearSession();
  window.localStorage.clear();
  setSession({
    token: "tok",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    userId: "t-1",
    role: "teacher",
  });
  list.mockReset();
  list.mockResolvedValue({ notifications: FEED, unreadCount: FEED.length });
});

describe("a teacher's notification rows", () => {
  it("link only to screens this console has, and Learning Support only for a holder", async () => {
    const { result } = renderHook(() => useTeacherNotifications({ holdsLearningSupport: false }));
    await waitFor(() => expect(result.current.notes).toHaveLength(5));

    expect(hrefs(result.current.notes)).toEqual({
      shift: undefined,
      digest: undefined,
      reply: "/teacher/connect?thread=th-1",
      pin: "/teacher/students/s-1/clear-pin?class=c-1",
      none: undefined,
    });
  });

  it("link to Learning Support for a teacher who holds the role", async () => {
    const { result } = renderHook(() => useTeacherNotifications({ holdsLearningSupport: true }));
    await waitFor(() => expect(result.current.notes).toHaveLength(5));

    expect(hrefs(result.current.notes).digest).toBe("/teacher/learning-support");
    expect(hrefs(result.current.notes).shift).toBeUndefined();
  });

  it("treat a caller that does not say as a teacher without the role", async () => {
    const { result } = renderHook(() => useTeacherNotifications());
    await waitFor(() => expect(result.current.notes).toHaveLength(5));

    expect(hrefs(result.current.notes).digest).toBeUndefined();
  });
});
