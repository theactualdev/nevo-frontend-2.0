import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { ME_ARRIVAL_SCRIPT, ME_OPENED_KEY, ME_SPLASH_ATTR } from "./meArrival";
import { ME_SPLASH_LANDED_MS } from "./MeSplash";
import { MeArrivalScript, MeWelcomeEntry } from "./MeWelcomeEntry";

const html = document.documentElement;
const splashAttr = () => html.getAttribute(ME_SPLASH_ATTR);

/** A full page load of `path`: the address, then the inline script. */
function load(path: string) {
  window.history.replaceState(null, "", path);
  new Function(ME_ARRIVAL_SCRIPT)();
}

const splash = () => document.querySelector('.me-splash-gate main[aria-busy="true"]');
const dots = () => document.querySelector(".me-splash-dots");
const welcome = () => document.querySelector(".me-welcome-gate h1");

beforeEach(() => {
  window.sessionStorage.clear();
  html.removeAttribute(ME_SPLASH_ATTR);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  html.removeAttribute(ME_SPLASH_ATTR);
  delete html.dataset.reducedMotion;
  window.history.replaceState(null, "", "/");
});

/**
 * Lydia, 8 Dec (M36): the splash plays for someone arriving at /me itself,
 * the first time /me opens in their tab. Links to Sign in or a lesson go
 * straight through. Decided before the first paint, so neither screen
 * flashes under the other.
 */
describe("when /me's splash plays", () => {
  it("plays for the first load of /me itself in a tab, and marks the tab", () => {
    load("/me");
    expect(splashAttr()).toBe("play");
    expect(window.sessionStorage.getItem(ME_OPENED_KEY)).toBe("1");
  });

  it.each(["/me/", "/me?from=email"])("%s is /me itself too", (path) => {
    load(path);
    expect(splashAttr()).toBe("play");
  });

  it("never again in that tab: a reload, or coming back later, is Welcome at once", () => {
    load("/me");
    html.removeAttribute(ME_SPLASH_ATTR);
    load("/me");
    expect(splashAttr()).toBeNull();
  });

  it.each(["/me/sign-in", "/me/sign-in?next=%2Fme%2Flessons%2Fl1", "/me/forgot-password"])(
    "a link to %s goes straight through, and /me after it in that tab plays nothing",
    (path) => {
      load(path);
      expect(splashAttr()).toBeNull();
      expect(window.sessionStorage.getItem(ME_OPENED_KEY)).toBe("1");
      load("/me");
      expect(splashAttr()).toBeNull();
    },
  );

  it("storage that will not read is no splash, never an error", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => load("/me")).not.toThrow();
    expect(splashAttr()).toBeNull();
  });

  it("is sent runnable from the server and inert from the browser's own render", () => {
    const sent = document.createElement("div");
    // In the browser the render is the client's: inert text, never run again.
    render(<MeArrivalScript />, { container: sent });
    const script = sent.querySelector("script")!;
    expect(script).toHaveAttribute("type", "text/plain");
    expect(script.innerHTML).toBe(ME_ARRIVAL_SCRIPT);
  });
});

describe("/me's Welcome, with the splash in front of it (M36)", () => {
  it("the splash's load: the splash with Welcome held back, then Welcome at 4.1s, and nothing plays it again", () => {
    vi.useFakeTimers();
    html.setAttribute(ME_SPLASH_ATTR, "play");
    render(<MeWelcomeEntry />);
    expect(splash()).not.toBeNull();
    // Welcome is in the page already, so it's ready: no dots.
    expect(dots()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(ME_SPLASH_LANDED_MS - 1);
    });
    expect(splash()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(splash()).toBeNull();
    expect(splashAttr()).toBe("done");
    expect(welcome()).toHaveTextContent("Nevo teaches you what you are studying");
  });

  it("the CSS shows the splash and holds Welcome back only while <html> says play", () => {
    render(<MeWelcomeEntry />);
    const css = Array.from(document.querySelectorAll("style"))
      .map((s) => s.textContent ?? "")
      .join("\n")
      .replace(/\s+/g, " ");
    expect(css).toContain(".me-splash-gate { display: none; }");
    expect(css).toContain(`html[${ME_SPLASH_ATTR}="play"] .me-splash-gate { display: contents; }`);
    expect(css).toContain(`html[${ME_SPLASH_ATTR}="play"] .me-welcome-gate { display: none; }`);
  });

  it.each([
    ["any other load", null],
    ["coming back to Welcome after the splash", "done"],
  ])("%s: Welcome alone, no splash in the page", (_, attr) => {
    if (attr) html.setAttribute(ME_SPLASH_ATTR, attr);
    render(<MeWelcomeEntry />);
    expect(document.querySelector(".me-splash-gate")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nevo teaches you what you are studying",
    );
  });

  it("under reduced motion it starts finished and hands off at once", () => {
    vi.useFakeTimers();
    html.dataset.reducedMotion = "true";
    html.setAttribute(ME_SPLASH_ATTR, "play");
    render(<MeWelcomeEntry />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(splash()).toBeNull();
    expect(welcome()).not.toBeNull();
  });
});

describe("/me's Welcome from the server", () => {
  /** The server's HTML for /me, then the browser hydrating it. */
  async function served(attr: string | null) {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<MeWelcomeEntry />);
    document.body.appendChild(container);
    if (attr) html.setAttribute(ME_SPLASH_ATTR, attr);
    const sentHtml = container.innerHTML;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const root = await act(async () => hydrateRoot(container, <MeWelcomeEntry />));
    return { container, sentHtml, errors, root };
  }

  it("sends both screens, the dots with them, for the script and the CSS to choose between", async () => {
    const { sentHtml, root, container } = await served(null);
    expect(sentHtml).toContain('class="me-splash-gate"');
    expect(sentHtml).toContain('class="me-welcome-gate"');
    expect(sentHtml).toContain("me-splash-dots");
    act(() => root.unmount());
    container.remove();
  });

  it("the splash's load hydrates without a mismatch, drops the dots once Welcome is ready, and hands off at 4.1s", async () => {
    vi.useFakeTimers();
    const { errors, root, container } = await served("play");
    expect(errors).not.toHaveBeenCalled();
    expect(splash()).not.toBeNull();
    expect(dots()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(ME_SPLASH_LANDED_MS);
    });
    expect(splash()).toBeNull();
    expect(welcome()).not.toBeNull();
    act(() => root.unmount());
    container.remove();
  });

  it("any other load hydrates without a mismatch and takes the splash out of the page", async () => {
    const { errors, root, container } = await served(null);
    expect(errors).not.toHaveBeenCalled();
    expect(container.querySelector(".me-splash-gate")).toBeNull();
    expect(welcome()).not.toBeNull();
    act(() => root.unmount());
    container.remove();
  });
});
