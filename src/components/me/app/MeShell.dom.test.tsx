import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MeShell } from "./MeShell";
import { MeAccountProvider } from "./MeAccount";
import type { MeWhoAmI } from "@/lib/api/me/account";

/*
 * THE /me SHELL. The frames' rail and bottom nav (Nevo Sidebar Rail, Nevo
 * Bottom Nav) draw Home, Lessons, Progress and Downloads, with Profile on the
 * learner's own row. Downloads is closed to /me accounts (account_scope,
 * e074d67), so it is not offered: a tab that leads to a refusal is an untrue
 * state, and whether the nav drops it for good is Lydia's (ME-D8). Onboarding
 * and the lesson player are drawn bare, as on the school route.
 */

const nav = vi.hoisted(() => ({ pathname: "/me/home" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
}));

const ada: MeWhoAmI = {
  userId: "learner-1",
  accountType: "individual",
  role: "student",
  emailVerified: true,
  firstName: "Ada",
  lastName: "Okafor",
  consent: { required: false, state: "not_required" },
};

function renderAt(pathname: string) {
  nav.pathname = pathname;
  return render(
    <MeAccountProvider value={ada}>
      <MeShell>
        <p>the page</p>
      </MeShell>
    </MeAccountProvider>,
  );
}

afterEach(cleanup);

describe("the /me shell", () => {
  it("offers /me's three tabs, in the frames' order, in both navs", () => {
    renderAt("/me/home");

    const navs = screen.getAllByRole("navigation", { name: "Primary" });
    expect(navs).toHaveLength(2);
    for (const primary of navs) {
      const tabs = within(primary)
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-label") !== "Profile");
      expect(tabs.map((tab) => tab.getAttribute("href"))).toEqual([
        "/me/home",
        "/me/lessons",
        "/me/progress",
      ]);
    }
    expect(screen.getAllByRole("link", { name: "Lessons" })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Downloads" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Connect" })).toBeNull();
  });

  it("never links to a school page", () => {
    renderAt("/me/home");

    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href")).toMatch(/^\/me\//);
    }
  });

  it("marks the tab the learner is on, below it too", () => {
    renderAt("/me/lessons/l-1/summary");

    for (const current of screen.getAllByRole("link", { current: "page" })) {
      expect(current.getAttribute("href")).toBe("/me/lessons");
    }
    expect(screen.getAllByRole("link", { current: "page" })).toHaveLength(2);
  });

  it("leads to Profile from the learner's own disc, and marks it there", () => {
    renderAt("/me/profile");

    const profile = screen.getAllByRole("link", { name: "Profile" });
    expect(profile.length).toBeGreaterThan(0);
    for (const link of profile) expect(link.getAttribute("href")).toBe("/me/profile");
    expect(profile.some((link) => link.getAttribute("aria-current") === "page")).toBe(true);
  });

  it("names the learner on the open rail by the first name the server holds", async () => {
    // The rail opens from 1,280; collapsed, it names nobody.
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...matchMedia(query),
      matches: query === "(min-width: 1280px)",
    })) as typeof window.matchMedia;
    try {
      renderAt("/me/home");

      expect(await screen.findByText("Ada")).toBeTruthy();
      expect(document.body.textContent).not.toContain("Okafor");
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it.each(["/me/onboarding", "/me/onboarding/motor", "/me/lessons/l-1"])(
    "draws %s bare",
    (path) => {
      renderAt(path);

      expect(screen.getByText("the page")).toBeTruthy();
      expect(screen.queryByRole("navigation")).toBeNull();
    },
  );

  it.each(["/me/home", "/me/lessons", "/me/lessons/l-1/summary", "/me/waiting", "/me/profile"])(
    "draws %s in the shell",
    (path) => {
      renderAt(path);

      expect(screen.getByText("the page")).toBeTruthy();
      expect(screen.getAllByRole("navigation", { name: "Primary" })).toHaveLength(2);
    },
  );
});
