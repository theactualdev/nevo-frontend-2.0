import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MeShell } from "./MeShell";
import { MeAccountProvider } from "./MeAccount";
import type { MeWhoAmI } from "@/lib/api/me/account";

/*
 * THE /me SHELL. The frames' rail and bottom nav (Nevo Sidebar Rail, Nevo
 * Bottom Nav) draw Home, Lessons, Progress and Downloads, with Profile on the
 * learner's own row. Downloads is closed to /me accounts (account_scope,
 * e074d67), so it is not offered: a tab that leads to a refusal is an untrue
 * state, and whether the nav drops it for good is Lydia's (ME-D8). Onboarding
 * and the lesson player are drawn bare, as on the school route, and so is the
 * enquiry page (frame 60).
 *
 * ON A PHONE (design c73b10e), the bottom nav belongs to its own tabs' pages:
 * Home, Lessons and Progress and the pages under them, but not the pages
 * after a lesson (Nevo Post-Lesson Frame). Profile and the money screens it
 * leads to draw the rail alone, with Profile marked. Each frame draws its own
 * top: the wordmark and the disc on Home and on Waiting (under Home, with no
 * nav), a Back control on Profile, the page's own back row on Tiers, Your
 * plan, Checkout and the return from Paystack (whose every state Nevo
 * Checkout Frame draws, 55b folded into it on 27 Nov), and the wordmark alone
 * everywhere else. No chrome a frame does not draw (the Hub, 5 Dec). Every bar
 * is one height, 60, where the frames drew 56 or 60 (Lydia, 8 Dec, §24).
 */

const nav = vi.hoisted(() => ({ pathname: "/me/home" }));
const router = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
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

/** A fresh element each time, so a re-render reaches the shell. */
const tree = () => (
  <MeAccountProvider value={ada}>
    <MeShell>
      <p>the page</p>
    </MeShell>
  </MeAccountProvider>
);

function renderAt(pathname: string) {
  nav.pathname = pathname;
  const view = render(tree());
  return {
    ...view,
    /** A move inside the app: the same shell, at a new address. */
    goTo(next: string) {
      nav.pathname = next;
      view.rerender(tree());
    },
  };
}

/** The rail: the Primary nav that folds. */
const rail = () =>
  screen
    .getAllByRole("navigation", { name: "Primary" })
    .find((primary) => within(primary).queryByRole("button", { name: /sidebar/ }));

/** The bottom nav, on a phone: every Primary nav that is not the rail. */
const bottomNav = () =>
  screen
    .queryAllByRole("navigation", { name: "Primary" })
    .filter((primary) => !within(primary).queryByRole("button", { name: /sidebar/ }));

/** What the rail marks as the learner's place. */
const railMarks = () =>
  within(rail()!)
    .queryAllByRole("link", { current: "page" })
    .map((link) => link.getAttribute("href"));

/** The phone's top bar, when the page's frame draws one. */
const topBar = () => screen.queryByRole("banner");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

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

  it("marks the tab the learner is on, in both navs", () => {
    renderAt("/me/lessons");

    for (const current of screen.getAllByRole("link", { current: "page" })) {
      expect(current.getAttribute("href")).toBe("/me/lessons");
    }
    expect(screen.getAllByRole("link", { current: "page" })).toHaveLength(2);
  });

  it("marks the tab on the rail below it too, after a lesson", () => {
    renderAt("/me/lessons/l-1/summary");

    expect(railMarks()).toEqual(["/me/lessons"]);
  });

  it("leads to Profile from the learner's own disc, and marks it there", () => {
    renderAt("/me/profile");

    const profile = screen.getAllByRole("link", { name: "Profile" });
    expect(profile.length).toBeGreaterThan(0);
    for (const link of profile) expect(link.getAttribute("href")).toBe("/me/profile");
    expect(profile.some((link) => link.getAttribute("aria-current") === "page")).toBe(true);
  });

  it("names the learner on the open rail as Nevo Sidebar Rail does: first name, last initial", async () => {
    // The rail opens from 1,280; collapsed, it names nobody. "Ada K." in the
    // frame (the Hub, 8 Dec): the last name itself is never drawn.
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...matchMedia(query),
      matches: query === "(min-width: 1280px)",
    })) as typeof window.matchMedia;
    try {
      renderAt("/me/home");

      expect(await screen.findByText("Ada O.")).toBeTruthy();
      expect(document.body.textContent).not.toContain("Okafor");
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it.each([null, "  "])(
    "names the learner by the first name alone when the last name is %j",
    async (lastName) => {
      const matchMedia = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...matchMedia(query),
        matches: query === "(min-width: 1280px)",
      })) as typeof window.matchMedia;
      nav.pathname = "/me/home";
      try {
        render(
          <MeAccountProvider value={{ ...ada, lastName }}>
            <MeShell>
              <p>the page</p>
            </MeShell>
          </MeAccountProvider>,
        );

        // Exactly "Ada": no stray initial, no full stop.
        expect(await screen.findByText("Ada")).toBeTruthy();
      } finally {
        window.matchMedia = matchMedia;
      }
    },
  );

  it.each(["/me/onboarding", "/me/onboarding/motor", "/me/lessons/l-1", "/me/enquiry"])(
    "draws %s bare",
    (path) => {
      renderAt(path);

      expect(screen.getByText("the page")).toBeTruthy();
      expect(screen.queryByRole("navigation")).toBeNull();
    },
  );

});

/*
 * WIDER THAN 1,440 (the Hub, 10 Dec, from Olayinka's 1,920 screenshot).
 * Design's binding rule (ii), 16 Nov: "Content holds its maximum width and
 * centres, with the ground extending either side." The rail is chrome, not
 * content, so it stays on the left edge, as the teacher's and admin's do.
 * The content holds the width it has at 1,440 beside the rail as it is
 * (1,440 less the open rail's `w-60`, or less the collapsed rail's `w-16`)
 * and centres in the space right of the rail. On 1,920 it lands where it did,
 * and only the rail moves. jsdom lays nothing out, so these pin the classes
 * that do it.
 */
describe("on a screen wider than 1,440", () => {
  const OPEN_HOLD = "max-w-[calc(1440px_-_var(--spacing)*60)]";
  const COLLAPSED_HOLD = "max-w-[calc(1440px_-_var(--spacing)*16)]";
  /** Beside the rail: the phone's bar, the page and the phone's nav. */
  const content = () => screen.getByRole("main").parentElement!;
  /** The shell's row: the rail, then the content. */
  const row = () => content().parentElement!;
  const classes = (el: Element) => el.className.split(/\s+/);

  it("holds no width of its own, so the rail stays on the left edge", () => {
    renderAt("/me/home");

    expect(classes(row()).filter((c) => /^max-w-/.test(c))).toEqual([]);
    expect(classes(row())).not.toContain("mx-auto");
  });

  it("keeps the rail first in the row, before the content", () => {
    renderAt("/me/home");

    const [first, second] = Array.from(row().children) as HTMLElement[];
    expect(within(first).queryByRole("button", { name: /sidebar/ })).toBeTruthy();
    expect(second).toBe(content());
  });

  it("holds the content at its 1,440 width beside the collapsed rail, and centres it", () => {
    renderAt("/me/home");

    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
    expect(classes(content())).toEqual(expect.arrayContaining(["mx-auto", COLLAPSED_HOLD]));
  });

  it("holds it at its 1,440 width beside the open rail, moving with the rail as it opens", () => {
    renderAt("/me/home");

    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));

    expect(classes(content())).toEqual(expect.arrayContaining(["mx-auto", OPEN_HOLD]));
    expect(classes(content())).not.toContain(COLLAPSED_HOLD);
    // Over the rail's own 200ms, so the content slides as the rail does.
    expect(classes(content())).toEqual(
      expect.arrayContaining(["transition-[max-width]", "duration-200"]),
    );
  });
});

describe("the bottom nav, on a phone", () => {
  it.each(["/me/home", "/me/lessons", "/me/progress"])(
    "is drawn on %s, a page of its own tabs",
    (path) => {
      renderAt(path);

      expect(screen.getByText("the page")).toBeTruthy();
      expect(rail()).toBeTruthy();
      expect(bottomNav()).toHaveLength(1);
    },
  );

  it.each([
    "/me/profile",
    "/me/tiers",
    "/me/plan",
    "/me/checkout",
    "/me/billing/complete",
    "/me/waiting",
    "/me/lessons/l-1/summary",
    "/me/lessons/l-1/review",
  ])("is not drawn on %s, which has the rail alone", (path) => {
    renderAt(path);

    expect(screen.getByText("the page")).toBeTruthy();
    expect(rail()).toBeTruthy();
    expect(bottomNav()).toHaveLength(0);
  });

  it("is the frame's flat strip, edge to edge at the bottom", () => {
    renderAt("/me/home");

    const [strip] = bottomNav();
    // Nevo Bottom Nav: a 64 strip under a hairline, its marked tab navy with
    // no tile (the Hub, 8 Dec). BottomNav's own tests hold the look.
    expect(strip.className.split(/\s+/)).toContain("border-t");
    expect(strip.querySelector(".bg-nevo-violet")).toBeNull();
    // No inset around it, where the card sat 12 in from the sides and bottom.
    const around = strip.parentElement!.className.split(/\s+/);
    expect(around).not.toContain("px-3");
    expect(around).not.toContain("pb-3");
  });
});

describe("the learner's place on the rail", () => {
  it.each(["/me/tiers", "/me/plan", "/me/checkout", "/me/billing/complete"])(
    "is Profile on %s, a money screen Profile leads to",
    (path) => {
      renderAt(path);

      expect(railMarks()).toEqual(["/me/profile"]);
    },
  );

  it("is Home on Waiting", () => {
    renderAt("/me/waiting");

    expect(railMarks()).toEqual(["/me/home"]);
  });
});

describe("the top bar, on a phone", () => {
  it.each(["/me/home", "/me/waiting"])(
    "is the wordmark and the learner's disc on %s",
    (path) => {
      renderAt(path);

      const bar = within(topBar()!);
      expect(bar.getByAltText("Nevo")).toBeTruthy();
      expect(bar.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe(
        "/me/profile",
      );
      expect(bar.queryByRole("button", { name: "Back" })).toBeNull();
    },
  );

  it("darkens the disc a touch on hover and presses it to 0.98, as Nevo Home Frame's does", () => {
    renderAt("/me/home");

    // The frame's nevo-press: brightness 0.985 on hover, 0.98 pressed, the
    // press over 120ms ease-out and the filter over 150ms. Tailwind 4 presses
    // with the `scale` property, not `transform`, so `scale` is what eases.
    const disc = within(topBar()!).getByRole("link", { name: "Profile" });
    const classes = disc.className.split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining([
        "hover:brightness-[0.985]",
        "active:scale-[0.98]",
        "[transition:scale_120ms_ease-out,filter_150ms_ease]",
      ]),
    );
    expect(classes).not.toContain("hover:brightness-110");
  });

  it("draws the wordmark at the frames' scale: 15 high, so its letters stand 14", () => {
    renderAt("/me/home");

    // jsdom lays nothing out, so the height is asserted where it lives.
    // nevo-wordmark.png carries a clear edge around its letters (336 by 108
    // of 344 by 116), so 15 draws them 14 high, as the frames' 44 by 14
    // window on the wordmark does (Nevo Home Frame, Nevo Calibration Frame).
    const mark = within(topBar()!).getByAltText("Nevo");
    expect(mark.className.split(/\s+/)).toContain("h-[15px]");
    expect(mark.className.split(/\s+/)).not.toContain("h-[14px]");
  });

  it("is a Back control alone on Profile", () => {
    renderAt("/me/profile");

    const bar = within(topBar()!);
    expect(bar.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(bar.queryByAltText("Nevo")).toBeNull();
    expect(bar.queryByRole("link")).toBeNull();
  });

  it.each(["/me/tiers", "/me/plan", "/me/checkout", "/me/billing/complete"])(
    "is not drawn on %s, which leads with its own back row",
    (path) => {
      renderAt(path);

      expect(topBar()).toBeNull();
    },
  );

  it.each([
    "/me/lessons",
    "/me/progress",
    "/me/lessons/l-1/summary",
    "/me/lessons/l-1/review",
  ])("is the wordmark alone on %s", (path) => {
    renderAt(path);

    const bar = within(topBar()!);
    expect(bar.getByAltText("Nevo")).toBeTruthy();
    expect(bar.queryByRole("link")).toBeNull();
    expect(bar.queryByRole("button")).toBeNull();
  });

  // jsdom lays nothing out, so a height is asserted where it lives.
  it.each([
    "/me/home",
    "/me/lessons",
    "/me/waiting",
    "/me/progress",
    "/me/lessons/l-1/summary",
    "/me/lessons/l-1/review",
    "/me/lessons/l-1/calibration",
    "/me/profile",
  ])("is one height, 60, on %s (Lydia, 8 Dec, §24)", (path) => {
    renderAt(path);

    expect(topBar()!.className).toMatch(/(^|\s)h-\[60px\](\s|$)/);
    expect(topBar()!.className).not.toMatch(/(^|\s)h-14(\s|$)/);
  });
});

describe("Profile's Back control", () => {
  it("returns to the page Profile was opened from", () => {
    const view = renderAt("/me/lessons");
    view.goTo("/me/profile");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(router.push).toHaveBeenCalledWith("/me/lessons");
  });

  it("returns there still after a visit to Your plan and back", () => {
    // Your plan's back row is a link to Profile, so the browser's history
    // would lead to Your plan again.
    const view = renderAt("/me/progress");
    view.goTo("/me/profile");
    view.goTo("/me/plan");
    view.goTo("/me/profile");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(router.push).toHaveBeenCalledWith("/me/progress");
  });

  it("goes Home when Profile is the first page opened", () => {
    renderAt("/me/profile");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(router.push).toHaveBeenCalledWith("/me/home");
  });

  it("goes up to Profile from a page under it", () => {
    const view = renderAt("/me/home");
    view.goTo("/me/profile/password");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(router.push).toHaveBeenCalledWith("/me/profile");
  });
});

/**
 * 58, CALIBRATION (Nevo Calibration Frame), which a lesson leads to. Its
 * address is under the lesson's, but the frame draws it as a Progress page:
 * the rail marks Progress, and a phone draws the wordmark and the learner's
 * disc, 60 high, with no bottom nav. It is not one of the pages after a
 * lesson, which draw the wordmark alone (Nevo Post-Lesson Frame).
 */
describe("58, the calibration a lesson leads to", () => {
  const CALIBRATION = "/me/lessons/l-1/calibration";

  it("marks Progress on the rail, as its frame does", () => {
    renderAt(CALIBRATION);

    expect(railMarks()).toEqual(["/me/progress"]);
  });

  it("draws no bottom nav on a phone", () => {
    renderAt(CALIBRATION);

    expect(screen.getByText("the page")).toBeTruthy();
    expect(bottomNav()).toHaveLength(0);
  });

  it("is the wordmark and the learner's disc on a phone, 60 high", () => {
    renderAt(CALIBRATION);

    const bar = within(topBar()!);
    expect(bar.getByAltText("Nevo")).toBeTruthy();
    expect(bar.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe("/me/profile");
    expect(topBar()!.className).toMatch(/(^|\s)h-\[60px\](\s|$)/);
  });

  it("leaves the pages after a lesson as they are", () => {
    renderAt("/me/lessons/l-1/summary");

    expect(railMarks()).toEqual(["/me/lessons"]);
    expect(within(topBar()!).queryByRole("link")).toBeNull();
  });
});
