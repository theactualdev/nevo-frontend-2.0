import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { ProfileSettings } from "./ProfileSettings";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { MeAccountProvider } from "@/components/me/app/MeAccount";
import { AccessibilityProvider } from "@/context/AccessibilityContext";
import type { MeWhoAmI } from "@/lib/api/me/account";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * PROFILE ON /ME.
 *
 * Frame 27 on /me draws "Your learning space", Accessibility, and under
 * Account the learner's look and name, Your plan, Change password, "Tell us
 * something" and Sign out. Each row joins as its route answers a /me account
 * (ME-D10). Drawn: the heading, Accessibility, and under Account Your plan,
 * which opens the admin lane's /me/plan (frame 56), Change password, which
 * opens /me's own screen for it, and Sign out.
 *
 *  - Accessibility: `settings/me` answers a /me account since e820f78
 *    (ME-K1), so the three are kept on the account, and "Saved" says so only
 *    once they are, as on the school's.
 *  - Change password: `auth/password/change` answers a /me account since
 *    e820f78 too (ME-K1).
 *  - The look and name, and "Tell us something", still need a route that
 *    answers a /me account 403 `school_account_required`: `users/me` and
 *    `feedback` (`account_scope.py`, e820f78).
 *  - "Your learning space" says Nevo adjusts the lessons, which is not true
 *    while the adapt route is closed to /me.
 */

const auth = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("@/hooks", async (orig) => ({
  ...(await orig<typeof import("@/hooks")>()),
  useAuth: () => ({
    user: null,
    status: "authenticated",
    signIn: vi.fn(),
    signOut: auth.signOut,
  }),
}));
const calls = vi.hoisted(() => ({
  usersMe: vi.fn(),
  settingsGet: vi.fn(),
  settingsUpdate: vi.fn(),
}));
vi.mock("@/lib/api/settings", () => ({
  personalSettingsApi: { get: calls.settingsGet, update: calls.settingsUpdate },
}));
vi.mock("@/lib/api/users", async (orig) => {
  const actual = await orig<typeof import("@/lib/api/users")>();
  return { ...actual, usersApi: { ...actual.usersApi, me: calls.usersMe } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/me/profile",
}));

const ACCOUNT: MeWhoAmI = {
  userId: "learner-1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
  firstName: "Tolu",
  lastName: "Adeyemi",
};

const onMe = ({ children }: { children: ReactNode }) => (
  <AccessibilityProvider>
    <LearnerRouteProvider route="me">
      <MeAccountProvider value={ACCOUNT}>{children}</MeAccountProvider>
    </LearnerRouteProvider>
  </AccessibilityProvider>
);

/** The "Saved" note is in the page throughout; shown is its opaque state. */
const savedShown = () =>
  screen.getByText("Saved").closest('[role="status"]')?.className.includes(
    "opacity-100",
  );

const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("no network")));
  vi.stubGlobal("location", { ...window.location, assign });
  calls.usersMe.mockReset().mockRejectedValue(new Error("refused"));
  calls.settingsGet
    .mockReset()
    .mockResolvedValue({ userId: "learner-1", preferences: {} });
  calls.settingsUpdate
    .mockReset()
    .mockResolvedValue({ userId: "learner-1", preferences: {} });
  auth.signOut.mockReset();
  assign.mockReset();
  window.localStorage.clear();
  clearSession();
  setSession({
    token: "tok-me",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
    accountType: "individual",
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  clearSession();
});

describe("Profile on /me", () => {
  it("draws its heading, Accessibility, Account, Your plan, Change password and Sign out, and none of the rows /me cannot keep yet", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    expect(screen.getByRole("heading", { level: 1, name: "Profile & Settings" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Accessibility" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Account" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change password" })).toBeTruthy();
    for (const absent of [
      "Your learning space",
      "Change PIN",
      "Tell us something",
    ]) {
      expect(screen.queryByText(absent)).toBeNull();
    }
  });

  it("draws Accessibility as frame 27 does, before Account: Reduced motion, Text size with its sample, High contrast", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    const motion = screen.getByRole("switch", { name: "Reduced motion" });
    const contrast = screen.getByRole("switch", { name: "High contrast" });
    expect(screen.getByText("Text size")).toBeTruthy();
    expect(screen.getByText("The quick brown fox")).toBeTruthy();
    for (const size of ["S", "M", "L", "XL"]) {
      expect(screen.getByRole("button", { name: size })).toBeTruthy();
    }
    const account = screen.getByRole("heading", { level: 2, name: "Account" });
    expect(
      motion.compareDocumentPosition(contrast) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      contrast.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps an accessibility choice on the learner's account, and says Saved once it is kept", async () => {
    render(<ProfileSettings />, { wrapper: onMe });
    await act(async () => {});

    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Reduced motion" }));
    });

    expect(calls.settingsUpdate).toHaveBeenCalledWith({
      accessibility: expect.objectContaining({ reducedMotion: true }),
    });
    await waitFor(() => expect(savedShown()).toBe(true));
  });

  it("says nothing was saved when the account refuses the choice", async () => {
    calls.settingsUpdate.mockRejectedValue(new Error("refused"));
    render(<ProfileSettings />, { wrapper: onMe });
    await act(async () => {});

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "L" }));
    });

    expect(calls.settingsUpdate).toHaveBeenCalledOnce();
    expect(savedShown()).toBe(false);
  });

  it("offers Your plan first under Account, and it opens /me/plan", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    const plan = screen.getByRole("link", { name: "Your plan" });
    expect(plan.getAttribute("href")).toBe("/me/plan");
    // The frame's order under Account: Your plan, Change password, Sign out.
    const password = screen.getByRole("link", { name: "Change password" });
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(
      plan.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      password.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers Change password, and it opens /me's own screen for it", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    expect(
      screen.getByRole("link", { name: "Change password" }).getAttribute("href"),
    ).toBe("/me/profile/password");
  });

  it("draws the frame's line above Your plan and Change password, as above Sign out", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    // Nevo Profile Frame rules every Account row:
    // `border-top:1px solid rgba(43,43,47,0.08)` (the Hub, 8 Dec).
    const ruled = ["border-t", "border-nevo-near-black/8"];
    const plan = screen.getByRole("link", { name: "Your plan" });
    const password = screen.getByRole("link", { name: "Change password" });
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(plan.className.split(/\s+/)).toEqual(expect.arrayContaining(ruled));
    expect(password.className.split(/\s+/)).toEqual(
      expect.arrayContaining(ruled),
    );
    expect(signOut.className.split(/\s+/)).toEqual(expect.arrayContaining(ruled));
  });

  it("asks nothing of the routes a /me account is still refused", async () => {
    render(<ProfileSettings />, { wrapper: onMe });
    await act(async () => {});

    // `users/me` (the look and name) and `feedback`: nothing goes out at all
    // but the account's own settings, through their client.
    expect(calls.usersMe).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks before signing out, in words that are true on /me", () => {
    render(<ProfileSettings />, { wrapper: onMe });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Sign out?")).toBeTruthy();
    expect(within(sheet).getByText("You can come back anytime.")).toBeTruthy();
    expect(within(sheet).queryByText(/PIN/)).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("signs out and goes to /me's sign-in, by a full page load", () => {
    render(<ProfileSettings />, { wrapper: onMe });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }));

    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/me/sign-in");
  });

  it("stays signed in when the learner says so", () => {
    render(<ProfileSettings />, { wrapper: onMe });
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));

    expect(auth.signOut).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
