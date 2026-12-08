"use client";

import { useSyncExternalStore } from "react";
import { ME_ARRIVAL_SCRIPT, ME_SPLASH_ATTR } from "./meArrival";
import { MeSplash } from "./MeSplash";
import { MeWelcome } from "./MeWelcome";

/**
 * `ME_ARRIVAL_SCRIPT` inline, run once while the page is parsed. The guide's
 * `InlineScript`: the server sends it runnable; the browser's own render
 * (hydration, or a move from another page) makes it inert text, so React has
 * no script to warn about and nothing runs twice. `suppressHydrationWarning`
 * lets the parsed, already-run element stand.
 */
export function MeArrivalScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: ME_ARRIVAL_SCRIPT }}
    />
  );
}

/**
 * Which first frame the script chose: the splash ("play") or Welcome. In
 * place before React runs, so the CSS keys off it, never React state. A
 * plain block before anything it gates.
 */
const GATE_CSS = `
.me-splash-gate { display: none; }
.me-welcome-gate { display: contents; }
html[${ME_SPLASH_ATTR}="play"] .me-splash-gate { display: contents; }
html[${ME_SPLASH_ATTR}="play"] .me-welcome-gate { display: none; }
`;

/** Before hydration nobody knows; after it, <html> says. */
type Arrival = "unknown" | "play" | "settled";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function arrival(): Arrival {
  return document.documentElement.getAttribute(ME_SPLASH_ATTR) === "play" ? "play" : "settled";
}

/** The handoff: Welcome shows, the splash goes, and nothing plays it again. */
function settle() {
  document.documentElement.setAttribute(ME_SPLASH_ATTR, "done");
  for (const listener of listeners) listener();
}

/**
 * /ME, SIGNED OUT: 62 Splash, then 01 Welcome - or Welcome alone (M36).
 *
 * The server can't know which, so it sends both, and the CSS above shows the
 * one `ME_ARRIVAL_SCRIPT` chose before anything paints. The splash's dots
 * ride in that HTML too, up at 4.1s only if Welcome isn't ready by then.
 * Welcome is ready once the page has hydrated, so from then the splash hands
 * off at 4.1s, as drawn, and never holds it.
 *
 * At the handoff Welcome comes in on its own entrance (the lockup's fade, the
 * settling character, the words), which had waited unshown. When the splash
 * isn't playing it leaves the page outright, and Welcome is all there is.
 */
export function MeWelcomeEntry() {
  const now = useSyncExternalStore<Arrival>(subscribe, arrival, () => "unknown");
  return (
    <>
      <style>{GATE_CSS}</style>
      {now === "settled" ? null : (
        <div className="me-splash-gate">
          <MeSplash ready={now === "play"} onDone={settle} />
        </div>
      )}
      <div className="me-welcome-gate">
        <MeWelcome />
      </div>
    </>
  );
}
