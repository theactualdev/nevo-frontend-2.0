import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ProfileSettings } from "./ProfileSettings";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { MeAccountProvider } from "@/components/me/app/MeAccount";
import type { MeWhoAmI } from "@/lib/api/me/account";
import { clearSession, setSession } from "@/lib/auth/session";

/**
 * PROFILE ON /ME, WAVE 1 (plan 2 Dec, student lane item 6).
 *
 * Frame 27 on /me draws "Your learning space", Accessibility, and under
 * Account the learner's look and name, Your plan, Change password, "Tell us
 * something" and Sign out. Wave 1 draws the heading, and under Account Your
 * plan, which opens the admin lane's /me/plan (frame 56), and Sign out:
 *
 *  - the look and name, Accessibility, Change password and "Tell us
 *    something" each need a route that answers a /me account 403
 *    `school_account_required` today: `users/me`, `settings/me`,
 *    `auth/password/change`, `feedback` (ME-K1, ME-D10);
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
const calls = vi.hoisted(() => ({ usersMe: vi.fn() }));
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
  <LearnerRouteProvider route="me">
    <MeAccountProvider value={ACCOUNT}>{children}</MeAccountProvider>
  </LearnerRouteProvider>
);

const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("no network")));
  vi.stubGlobal("location", { ...window.location, assign });
  calls.usersMe.mockReset().mockRejectedValue(new Error("refused"));
  auth.signOut.mockReset();
  assign.mockReset();
  clearSession();
  setSession({
    token: "tok-me",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userId: "learner-1",
    role: "student",
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearSession();
});

describe("Profile on /me", () => {
  it("draws its heading, Account, Your plan and Sign out, and none of the rows /me cannot keep yet", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    expect(screen.getByRole("heading", { level: 1, name: "Profile & Settings" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Account" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    for (const absent of [
      "Your learning space",
      "Accessibility",
      "Text size",
      "Change PIN",
      "Change password",
      "Tell us something",
    ]) {
      expect(screen.queryByText(absent)).toBeNull();
    }
  });

  it("offers Your plan first under Account, and it opens /me/plan", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    const plan = screen.getByRole("link", { name: "Your plan" });
    expect(plan.getAttribute("href")).toBe("/me/plan");
    // The frame's order under Account: Your plan, then Sign out.
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(
      plan.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("draws the frame's line above Your plan, as above Sign out", () => {
    render(<ProfileSettings />, { wrapper: onMe });

    // Nevo Profile Frame rules every Account row:
    // `border-top:1px solid rgba(43,43,47,0.08)` (the Hub, 8 Dec).
    const ruled = ["border-t", "border-nevo-near-black/8"];
    const plan = screen.getByRole("link", { name: "Your plan" });
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(plan.className.split(/\s+/)).toEqual(expect.arrayContaining(ruled));
    expect(signOut.className.split(/\s+/)).toEqual(expect.arrayContaining(ruled));
  });

  it("asks nothing of the routes a /me account is refused", () => {
    render(<ProfileSettings />, { wrapper: onMe });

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
