"use client";

import { useEffect, useRef, useState } from "react";
import { MeLockup } from "./MeLockupDoor";

/**
 * When the splash has landed (`62 Splash`, still 6): the icon's three seconds,
 * the wordmark from 3.2s for 0.9s - the lockup at rest at 4.1s, where the dots
 * would come up.
 */
export const ME_SPLASH_LANDED_MS = 4100;

/**
 * Reduced motion as the page was first painted: the system's, or the in-app
 * setting that `A11Y_BOOT_SCRIPT` put on <html> before first paint. The CSS
 * draws the finished lockup from those same two before anything moves
 * (rule 6). This only says when the splash may hand off.
 */
function stillFromTheStart() {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true ||
    document.documentElement.dataset.reducedMotion === "true"
  );
}

/**
 * How long until the lockup lands, read off the write-on itself. The CSS
 * starts it at the first paint, and on a slow phone the page can hydrate
 * seconds after that - counting 4.1s from hydration would hold a finished
 * lockup on screen for those seconds. The wordmark's clock is the one to
 * read: its 3.2s wait counts, it ends at 4.1s exactly, and once ended it
 * holds there. (The pen's stops at its 3s.) Where the browser can't say (no
 * Web Animations), the whole 4.1s from now.
 */
function untilLanded(splash: HTMLElement | null): number {
  const played = splash?.querySelector(".me-lockup-word")?.getAnimations?.()[0]?.currentTime;
  return typeof played === "number"
    ? Math.max(0, ME_SPLASH_LANDED_MS - played)
    : ME_SPLASH_LANDED_MS;
}

/**
 * The loading dots (`Nevo Splash Frame`): invisible until the wordmark has
 * landed, then up in 0.35s and cycling with no fixed length - each a beat
 * behind the last - for as long as the next screen takes. Reduced motion
 * draws them still from the first frame, all three at 0.4.
 */
const DOTS_CSS = `
@keyframes me-splash-dots-in { to { opacity: 1; } }
@keyframes me-splash-dot {
  0%, 72%, 100% { opacity: 0.26; }
  36% { opacity: 1; }
}
.me-splash-dots { opacity: 0; animation: me-splash-dots-in 0.35s ease 4.1s forwards; }
.me-splash-dot { opacity: 0.26; animation: me-splash-dot 1.35s ease-in-out 4.1s infinite; }
.me-splash-dot:nth-child(2) { animation-delay: 4.27s; }
.me-splash-dot:nth-child(3) { animation-delay: 4.44s; }
@media (prefers-reduced-motion: reduce) {
  .me-splash-dots { animation: none; opacity: 1; }
  .me-splash-dot { animation: none; opacity: 0.4; }
}
html[data-reduced-motion="true"] .me-splash-dots { animation: none; opacity: 1; }
html[data-reduced-motion="true"] .me-splash-dot { animation: none; opacity: 0.4; }
`;

/**
 * 62 SPLASH ON /ME (`Individual Learner/62 Splash`, `Nevo Splash Frame`;
 * design f9c5a33, 4 Dec): full-bleed cream, the lockup writing itself, and
 * three loading dots under it, 38 / 46 / 48 below. No words: the wordmark's
 * own "Nevo" is the only name on it. From 768 the lockup is where the frame
 * draws it and Sign in and sign-up start, 35.5% down, 30% from 1280. On a
 * phone it sits in the middle of the screen, which is not the frame's 34%
 * (Olayinka and Lydia, 11 Dec: centred on a phone, as the doors now are;
 * `useDoorCentre`). The dots hang under it without counting, so the lockup
 * doesn't move when they come or go.
 *
 * WHEN IT HANDS OFF (Hub, 6 Dec, from the frame): the sequence plays as drawn
 * and is never cut short. At 4.1s it hands off if `ready` - the next screen
 * is there - and never holds it once it is. The dots show only while the next
 * screen isn't ready, and only for as long as it isn't. Under reduced motion
 * it starts finished, still dots and all, and hands off as soon as `ready`.
 *
 * WHERE AND WHEN (Lydia, 8 Dec, M36): on Welcome, for someone arriving at
 * /me itself the first time /me opens in their tab; links to Sign in or a
 * lesson go straight through. `MeWelcomeEntry` mounts it on that rule.
 */
export function MeSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [landed, setLanded] = useState(false);
  const handedOff = useRef(false);
  const splash = useRef<HTMLElement>(null);

  useEffect(() => {
    const t = window.setTimeout(
      () => setLanded(true),
      stillFromTheStart() ? 0 : untilLanded(splash.current),
    );
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!landed || !ready || handedOff.current) return;
    handedOff.current = true;
    onDone();
  }, [landed, ready, onDone]);

  return (
    <main
      ref={splash}
      aria-busy="true"
      className="flex h-[100dvh] w-full flex-col items-center overflow-hidden bg-nevo-cream"
    >
      <style>{DOTS_CSS}</style>
      <div aria-hidden="true" className="w-full flex-1 md:h-[35.5dvh] md:flex-none xl:h-[30dvh]" />
      <div className="relative flex flex-none flex-col items-center">
        <MeLockup mode="write" />
        {ready ? null : (
          <div
            aria-hidden="true"
            className="me-splash-dots absolute inset-x-0 top-full mt-[38px] flex items-center justify-center gap-2.5 md:mt-[46px] md:gap-3 xl:mt-12 xl:gap-[13px]"
          >
            <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
            <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
            <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
          </div>
        )}
      </div>
      <div aria-hidden="true" className="w-full flex-1 md:hidden" />
    </main>
  );
}
