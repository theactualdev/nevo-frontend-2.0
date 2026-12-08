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
 * design f9c5a33, 4 Dec): full-bleed cream, the lockup writing itself at the
 * same place Sign in and sign-up draw it - 34% down on a phone, 35.5% from
 * 768, 30% from 1280 - and three loading dots under it, 38 / 46 / 48 below.
 * No words: the wordmark's own "Nevo" is the only name on it.
 *
 * WHEN IT HANDS OFF (Hub, 6 Dec, from the frame): the sequence plays as drawn
 * and is never cut short. At 4.1s it hands off if `ready` - the next screen
 * is there - and never holds it once it is. The dots show only while the next
 * screen isn't ready, and only for as long as it isn't. Under reduced motion
 * it starts finished, still dots and all, and hands off as soon as `ready`.
 *
 * Cold start only, never on resume. Where it mounts, and whether a signed-out
 * learner goes on to Welcome or Sign in, are Lydia's (her item 36), so
 * nothing draws it yet: it rides with its mount.
 */
export function MeSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [landed, setLanded] = useState(false);
  const handedOff = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => setLanded(true), stillFromTheStart() ? 0 : ME_SPLASH_LANDED_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!landed || !ready || handedOff.current) return;
    handedOff.current = true;
    onDone();
  }, [landed, ready, onDone]);

  return (
    <main
      aria-busy="true"
      className="flex h-[100dvh] w-full flex-col items-center overflow-hidden bg-nevo-cream"
    >
      <style>{DOTS_CSS}</style>
      <div aria-hidden="true" className="h-[34dvh] w-full flex-none md:h-[35.5dvh] xl:h-[30dvh]" />
      <MeLockup mode="write" />
      {ready ? null : (
        <div
          aria-hidden="true"
          className="me-splash-dots mt-[38px] flex items-center gap-2.5 md:mt-[46px] md:gap-3 xl:mt-12 xl:gap-[13px]"
        >
          <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
          <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
          <span className="me-splash-dot size-[9px] flex-none rounded-full bg-nevo-navy md:size-[11px]" />
        </div>
      )}
    </main>
  );
}
