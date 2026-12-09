import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { ME_SPLASH_ATTR } from "@/components/me/account/meArrival";
import { ME_SPLASH_LANDED_MS } from "@/components/me/account/MeSplash";
import { MeWelcomeEntry } from "@/components/me/account/MeWelcomeEntry";
import MeDoorsLayout, { metadata } from "./layout";

/**
 * /me's doors stay out of search until launch (ME-R8), and sit on the cream
 * every door frame draws.
 */
describe("/me's doors", () => {
  it("are never indexed or followed before launch", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("render the door on cream", () => {
    render(
      <MeDoorsLayout>
        <p>door</p>
      </MeDoorsLayout>,
    );
    // Inside the cream box, with only the rotate lock's wrapper between,
    // which draws no box of its own.
    expect(screen.getByText("door").closest(".bg-nevo-cream")).not.toBeNull();
  });

  it("mark the doors as the learner's, as the signed-in pages are, so the page under them is cream to its edges", () => {
    // globals.css paints html and body cream under anything carrying the
    // mark: a phone pulled past a door's top or bottom showed white.
    render(
      <MeDoorsLayout>
        <p>door</p>
      </MeDoorsLayout>,
    );
    expect(screen.getByText("door").closest('[data-nevo-console="student"]')).toHaveClass(
      "bg-nevo-cream",
    );
  });
});

/**
 * PORTRAIT ONLY ON THE DOORS TOO (the Hub, 8 Dec, check 67). Flow reference
 * 30's "Portrait only (v1) · calm rotate prompt if held landscape" makes no
 * exception for them, and the school's child doors carry the prompt (D65).
 * All five are a learner's: Welcome, sign-in, sign-up, the code screen and
 * forgot password.
 *
 * The splash's pre-paint script and its handoff to Welcome are untouched: the
 * script is still the first thing in the doors' box, and upright the splash
 * plays and hands off exactly as before.
 */
describe("/me's doors, held sideways", () => {
  const html = document.documentElement;
  const original = window.matchMedia;
  let listeners: (() => void)[] = [];
  let sideways = false;

  beforeEach(() => {
    listeners = [];
    sideways = false;
    // A `matchMedia` that can be turned, as RotateLock's own tests use.
    window.matchMedia = ((query: string) =>
      ({
        get matches() {
          return sideways;
        },
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: (_: string, fn: () => void) => listeners.push(fn),
        removeEventListener: (_: string, fn: () => void) => {
          listeners = listeners.filter((l) => l !== fn);
        },
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    // The "keep going sideways" choice is kept per device.
    window.localStorage.clear();
    html.removeAttribute(ME_SPLASH_ATTR);
  });

  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = original;
    window.localStorage.clear();
    html.removeAttribute(ME_SPLASH_ATTR);
  });

  /** Turn the device, and tell everyone watching. */
  const turn = (to: "sideways" | "upright") =>
    act(() => {
      sideways = to === "sideways";
      listeners.forEach((l) => l());
    });

  const door = () => (
    <MeDoorsLayout>
      <button type="button">Sign in</button>
    </MeDoorsLayout>
  );
  const prompt = () =>
    screen.getByText("Turn your device upright").closest('[role="status"]');

  it("carry the prompt before they hydrate, behind the splash's pre-paint script", () => {
    const markup = renderToStaticMarkup(door());

    expect(markup).toContain("Turn your device upright");
    expect(markup.indexOf("<script")).toBeGreaterThan(-1);
    expect(markup.indexOf("<script")).toBeLessThan(markup.indexOf("Sign in"));
    expect(markup.indexOf("<script")).toBeLessThan(markup.indexOf("Turn your device upright"));
  });

  it("are left alone while the device is upright", () => {
    render(door());

    expect(screen.getByText("Sign in").closest("[inert]")).toBeNull();
  });

  it("show the prompt with the door inert beneath it, and the prompt is not", () => {
    render(door());

    turn("sideways");

    expect(screen.getByText("Sign in").closest("[inert]")).not.toBeNull();
    expect(prompt()).not.toBeNull();
    expect(prompt()?.closest("[inert]")).toBeNull();
  });

  it("send focus to the prompt, and back where the learner was once upright again", () => {
    render(door());
    const signIn = screen.getByRole("button", { name: "Sign in" });
    signIn.focus();

    turn("sideways");
    expect(document.activeElement).toBe(prompt());

    turn("upright");
    expect(document.activeElement).toBe(signIn);
  });

  it("move no door: the lock's wrapper draws no box of its own", () => {
    render(door());

    expect(screen.getByText("Sign in").parentElement).toHaveClass("contents");
  });

  it("still play Welcome's splash upright, and hand off to Welcome at 4.1s as before", () => {
    vi.useFakeTimers();
    html.setAttribute(ME_SPLASH_ATTR, "play");
    render(
      <MeDoorsLayout>
        <MeWelcomeEntry />
      </MeDoorsLayout>,
    );
    const splash = () => document.querySelector('.me-splash-gate main[aria-busy="true"]');
    const welcome = () => document.querySelector(".me-welcome-gate h1");

    expect(splash()).not.toBeNull();
    expect(splash()?.closest("[inert]")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(ME_SPLASH_LANDED_MS);
    });

    expect(splash()).toBeNull();
    expect(html.getAttribute(ME_SPLASH_ATTR)).toBe("done");
    expect(welcome()).toHaveTextContent("Nevo teaches you what you are studying");
    expect(welcome()?.closest("[inert]")).toBeNull();
  });
});
