import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { ME_LOCKUP_PEN, MeLockup } from "./MeLockupDoor";
import { ME_SPLASH_LANDED_MS, MeSplash } from "./MeSplash";

/** Every rule the page's own style blocks carry, as one string. */
const styles = () =>
  Array.from(document.querySelectorAll("style"))
    .map((s) => s.textContent ?? "")
    .join("\n")
    .replace(/\s+/g, " ");

const dots = () => document.querySelector(".me-splash-dots");

/** A splash still waiting on the next screen: the frame's own drawing. */
const waiting = () => render(<MeSplash ready={false} onDone={() => {}} />);

/** Reduced motion as the OS reports it (jsdom has no matchMedia of its own). */
function osReducedMotion(on: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: on && q === "(prefers-reduced-motion: reduce)",
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.reducedMotion;
});

/**
 * 62 Splash (`Nevo Splash Frame` on `Nevo Lockup` mode "write", design
 * f9c5a33): the lockup writes itself, then three dots cycle. Its timings and
 * the pen's route are the frame's; reduced motion lands it finished.
 */
describe("/me's splash, as drawn", () => {
  it("reveals the icon along the pen's route, the N in the order a hand writes it", () => {
    waiting();
    const pen = document.querySelector("mask path.me-lockup-pen");
    expect(pen).not.toBeNull();
    expect(pen!.getAttribute("d")).toBe(ME_LOCKUP_PEN);
    expect(ME_LOCKUP_PEN.startsWith("M 23 146")).toBe(true);
    expect(ME_LOCKUP_PEN.endsWith("L 152 30")).toBe(true);
    expect(pen!.getAttribute("pathLength")).toBe("1");
    expect(pen!.getAttribute("stroke-width")).toBe("36");
    const mask = pen!.closest("mask")!;
    const icon = document.querySelector('svg image[href="/brand/logo-icon-purple.png"][mask]')!;
    expect(icon.getAttribute("mask")).toBe(`url(#${mask.id})`);
  });

  it("ends whole: an unmasked icon under the written one fades in over the pen's last 300ms, the pen unchanged (Hub, 9 Dec)", () => {
    waiting();
    const icons = Array.from(document.querySelectorAll('svg image[href="/brand/logo-icon-purple.png"]'));
    expect(icons).toHaveLength(2);
    // Painted first, so the written icon sits over it: the write-on reads as before.
    expect(icons[0]).toHaveClass("me-lockup-whole");
    expect(icons[0].getAttribute("mask")).toBeNull();
    expect(icons[1].getAttribute("mask")).toMatch(/^url\(#/);
    for (const a of ["x", "y", "width", "height"]) expect(icons[0].getAttribute(a)).toBe(icons[1].getAttribute(a));
    const css = styles();
    expect(css).toContain("@keyframes me-lockup-whole { to { opacity: 1; } }");
    expect(css).toContain(".me-lockup-whole { opacity: 0; animation: me-lockup-whole 0.3s linear 2.7s both; }");
    expect(css).toContain("animation: me-lockup-pen 3s cubic-bezier(0.17, 0.86, 0.26, 1) forwards");
    expect(document.querySelector("mask path.me-lockup-pen")!.getAttribute("stroke-width")).toBe("36");
  });

  it("brings the wordmark out from behind the icon, and names nothing but Nevo", () => {
    waiting();
    const word = screen.getByAltText("Nevo");
    expect(word.closest(".me-lockup-word")).not.toBeNull();
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("aria-busy", "true");
    const words = Array.from(main.querySelectorAll("*"))
      .filter((el) => el.tagName !== "STYLE")
      .flatMap((el) => Array.from(el.childNodes))
      .filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
    expect(words).toEqual([]);
  });

  it("keeps the frame's timings: the icon 3s, the wordmark 0.9s from 3.2s, the dots up at 4.1s, a beat apart", () => {
    waiting();
    const css = styles();
    expect(css).toContain("animation: me-lockup-pen 3s cubic-bezier(0.17, 0.86, 0.26, 1) forwards");
    expect(css).toContain("animation: me-lockup-word 0.9s cubic-bezier(0.22, 0.8, 0.28, 1) 3.2s both");
    expect(css).toContain("animation: me-splash-dots-in 0.35s ease 4.1s forwards");
    expect(css).toContain("animation: me-splash-dot 1.35s ease-in-out 4.1s infinite");
    expect(css).toContain(".me-splash-dot:nth-child(2) { animation-delay: 4.27s; }");
    expect(css).toContain(".me-splash-dot:nth-child(3) { animation-delay: 4.44s; }");
    expect(ME_SPLASH_LANDED_MS).toBe(4100);
  });

  it("draws three navy dots under the lockup while it waits, hidden from a screen reader", () => {
    waiting();
    const three = document.querySelectorAll(".me-splash-dots > .me-splash-dot");
    expect(three).toHaveLength(3);
    three.forEach((d) => expect(d).toHaveClass("bg-nevo-navy", "rounded-full"));
    expect(dots()).toHaveAttribute("aria-hidden", "true");
  });

  it("lands the finished lockup with still dots under reduced motion, before anything moves - the system's or the in-app setting", () => {
    waiting();
    const css = styles();
    for (const scope of ["@media (prefers-reduced-motion: reduce) {", 'html[data-reduced-motion="true"]']) {
      expect(css).toContain(scope);
    }
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.me-lockup-pen \{ animation: none; stroke-dashoffset: 0; \}/);
    expect(css).toContain('html[data-reduced-motion="true"] .me-lockup-word { animation: none; transform: none; }');
    // Whole from the first frame, the copy included.
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{[^}]*\}[^}]*\}[^}]*\.me-lockup-whole \{ animation: none; opacity: 1; \}/);
    expect(css).toContain('html[data-reduced-motion="true"] .me-lockup-whole { animation: none; opacity: 1; }');
    expect(css).toContain('html[data-reduced-motion="true"] .me-splash-dots { animation: none; opacity: 1; }');
    expect(css).toContain('html[data-reduced-motion="true"] .me-splash-dot { animation: none; opacity: 0.4; }');
  });

  it("sits on cream, the lockup in the middle of a phone and where Sign in starts from 768", () => {
    waiting();
    const main = screen.getByRole("main");
    expect(main).toHaveClass("bg-nevo-cream", "h-[100dvh]");
    const [above, below] = main.querySelectorAll(":scope > div[aria-hidden]");
    expect(above).toHaveClass("flex-1", "md:flex-none", "md:h-[35.5dvh]", "xl:h-[30dvh]");
    expect(above).not.toHaveClass("h-[34dvh]");
    expect(below).toHaveClass("flex-1", "md:hidden");
    expect(below.nextElementSibling).toBeNull();
  });

  it("hangs the dots under the lockup without counting them, so the lockup holds still as they come and go", () => {
    waiting();
    const hung = dots()!;
    expect(hung).toHaveClass("absolute", "inset-x-0", "top-full", "mt-[38px]", "md:mt-[46px]", "xl:mt-12", "justify-center");
    expect(hung.parentElement).toHaveClass("relative", "flex-none");
    expect(hung.parentElement).toContainElement(document.querySelector(".me-lockup-word"));
  });
});

/** The Hub's ruling 3 (6 Dec), from the frame: never cut short, never held. */
describe("/me's splash hands off", () => {
  it("at 4.1s when the next screen is already ready - never sooner, and with no dots", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<MeSplash ready onDone={onDone} />);
    expect(dots()).toBeNull();
    act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS - 1));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("the moment the next screen is ready after 4.1s, the dots up only until then", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<MeSplash ready={false} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS + 2000));
    expect(onDone).not.toHaveBeenCalled();
    expect(dots()).not.toBeNull();
    rerender(<MeSplash ready onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(dots()).toBeNull();
  });

  it("at 4.1s when the next screen got ready part-way through, the dots never drawn after that", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<MeSplash ready={false} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(1500));
    rerender(<MeSplash ready onDone={onDone} />);
    expect(dots()).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS - 1500));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("4.1s into the write-on, not 4.1s after the page woke: a page that hydrated late hands off when the lockup lands", () => {
    // The CSS starts the write-on at first paint; here the page hydrated 1.5s in.
    const getAnimations = vi.fn(() => [{ currentTime: 1500 }] as unknown as Animation[]);
    Object.defineProperty(Element.prototype, "getAnimations", { value: getAnimations, configurable: true });
    try {
      vi.useFakeTimers();
      const onDone = vi.fn();
      render(<MeSplash ready onDone={onDone} />);
      expect(getAnimations.mock.contexts[0]).toHaveClass("me-lockup-word");
      act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS - 1500 - 1));
      expect(onDone).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(onDone).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("at once when the page hydrated after the lockup had already landed", () => {
    const getAnimations = () => [{ currentTime: ME_SPLASH_LANDED_MS }] as unknown as Animation[];
    Object.defineProperty(Element.prototype, "getAnimations", { value: getAnimations, configurable: true });
    try {
      vi.useFakeTimers();
      const onDone = vi.fn();
      render(<MeSplash ready onDone={onDone} />);
      act(() => vi.advanceTimersByTime(0));
      expect(onDone).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("once, however often the page draws it again", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<MeSplash ready onDone={onDone} />);
    act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS));
    rerender(<MeSplash ready onDone={() => onDone()} />);
    rerender(<MeSplash ready onDone={() => onDone()} />);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the system's reduced motion", () => osReducedMotion(true)],
    ["the in-app setting", () => (document.documentElement.dataset.reducedMotion = "true")],
  ])("as soon as the next screen is ready under %s - no 4.1s wait", (_, set) => {
    set();
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<MeSplash ready={false} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(0));
    expect(dots()).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    rerender(<MeSplash ready onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("plays in full when the system asks for no reduction", () => {
    osReducedMotion(false);
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<MeSplash ready onDone={onDone} />);
    act(() => vi.advanceTimersByTime(ME_SPLASH_LANDED_MS - 1));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe("the lockup at rest (Sign in, sign-up)", () => {
  it("is the finished lockup: no mask, no write-on", () => {
    render(<MeLockup />);
    expect(document.querySelector("mask")).toBeNull();
    expect(document.querySelector("style")).toBeNull();
    expect(document.querySelector(".me-lockup-word")).toBeNull();
    expect(document.querySelectorAll("svg image")).toHaveLength(1);
    expect(document.querySelector(".me-lockup-whole")).toBeNull();
    expect(document.querySelector("svg image")!.getAttribute("mask")).toBeNull();
    expect(screen.getByAltText("Nevo")).toBeInTheDocument();
  });
});
