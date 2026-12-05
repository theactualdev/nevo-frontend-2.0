import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useContext } from "react";
import { NotificationContext, NotificationProvider } from "./NotificationContext";

/**
 * A /ME LEARNER HAS NO FEED TO READ.
 *
 * The provider sits at the root, above every route, and reads a student's
 * notifications for the student shell's bell. A /me learner's role is
 * "student" too, but `/api/notifications` answers a /me account 403
 * `school_account_required` (`account_scope.py`, e074d67), and /me's shell
 * draws no bell. So for a /me account the feed is never read, as for staff.
 * The last case is the school's: an account the server has named "school"
 * is still read.
 */

const session = vi.hoisted(() => ({
  value: null as null | {
    token: string;
    userId: string;
    role: string;
    accountType?: "school" | "individual";
  },
  listeners: new Set<() => void>(),
}));
vi.mock("@/lib/auth/session", () => ({
  getToken: () => session.value?.token,
  getSession: () => session.value,
  onSessionChange: (listener: () => void) => {
    session.listeners.add(listener);
    return () => session.listeners.delete(listener);
  },
}));
vi.mock("@/hooks/useHasSession", () => ({
  useHasSession: () => session.value !== null,
}));
vi.mock("@/hooks/useHydrated", () => ({ useHydrated: () => true }));

const list = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/notifications", () => ({
  notificationsApi: { list, markRead: vi.fn() },
}));

/** What `setSession` announces. */
const sessionChanged = () => {
  for (const l of session.listeners) l();
};

const signedIn = (
  userId: string,
  accountType?: "school" | "individual",
) => ({
  token: `tok-${userId}`,
  userId,
  role: "student",
  ...(accountType ? { accountType } : {}),
});

/** One unread row addressed to a child, as the feed returns them. */
const FEED = {
  notifications: [
    {
      notificationId: "n-1",
      type: "lesson_assigned",
      title: "A new lesson is ready",
      description: null,
      createdAt: new Date().toISOString(),
      read: false,
      navigatesTo: null,
    },
  ],
  unreadCount: 1,
};

function Probe() {
  const ctx = useContext(NotificationContext)!;
  return (
    <div>
      <span data-testid="count">{ctx.notifications.length}</span>
      <span data-testid="unread">{ctx.unreadCount}</span>
    </div>
  );
}
const mount = () =>
  render(
    <NotificationProvider>
      <Probe />
    </NotificationProvider>,
  );

beforeEach(() => {
  session.value = null;
  session.listeners.clear();
  list.mockReset();
  list.mockResolvedValue(FEED);
});

afterEach(() => {
  cleanup();
});

describe("the feed for a /me learner", () => {
  it("is never read on a page that opens with a /me session", async () => {
    session.value = signedIn("me-1", "individual");
    mount();
    await act(async () => {});

    expect(list).not.toHaveBeenCalled();
  });

  it("is never read when a /me learner signs in with the app open", async () => {
    mount();
    session.value = signedIn("me-2", "individual");
    await act(async () => sessionChanged());

    expect(list).not.toHaveBeenCalled();
  });

  it("drops a read begun before the sign-in turned out to be /me's", async () => {
    // /me's door stores the token, then asks `GET /auth/me` which kind of
    // account it is and stores that with it (`storeMeSession`). In between,
    // the session is a student's with no account type.
    let answer: (v: unknown) => void = () => {};
    list.mockReturnValue(new Promise((r) => (answer = r)));
    mount();
    session.value = signedIn("me-3");
    await act(async () => sessionChanged());
    expect(list).toHaveBeenCalledOnce();

    session.value = signedIn("me-3", "individual");
    await act(async () => sessionChanged());
    await act(async () => answer(FEED));

    expect(screen.getByTestId("count").textContent).toBe("0");
    expect(screen.getByTestId("unread").textContent).toBe("0");
  });

  it("is still read for an account named a school's", async () => {
    session.value = signedIn("school-1", "school");
    mount();
    await act(async () => {});

    expect(list).toHaveBeenCalledOnce();
  });
});
