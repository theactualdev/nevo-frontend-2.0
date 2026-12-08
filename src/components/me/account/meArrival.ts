/**
 * WHEN /ME'S SPLASH PLAYS (Lydia, 8 Dec, her section 22 / M36): for someone
 * arriving at nevolearning.com/me itself, the first time /me opens in that
 * browser tab. A link to Sign in or to a lesson goes straight through, with
 * no splash - "the second makes every deep link wait four seconds, which is a
 * cost paid by the people least willing to wait".
 *
 * Only the browser knows either, and it has to know before the first paint:
 * a splash that appears after Welcome has been drawn, or Welcome flashing
 * under a splash, is the flash rule 6 forbids. So this runs inline while the
 * page is still being parsed (`MeArrivalScript`, in the doors' layout), the
 * Next 16 guide's pattern
 * (`node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md`),
 * as `A11Y_BOOT_SCRIPT` does for the accessibility settings:
 *  - every /me door that loads marks the tab (sessionStorage, so per tab and
 *    gone when the tab closes);
 *  - the load that marks it first, at /me itself, puts `data-me-splash="play"`
 *    on <html>, and the CSS in `MeWelcomeEntry` shows the splash and holds
 *    Welcome back from that same first frame.
 * A reload, a second visit in the same tab, or a deep link that marked the
 * tab first all leave <html> alone: Welcome, at once. Moving between pages
 * inside the site never runs it either, so no in-app link waits on it.
 *
 * A plain module, not "use client", so the doors' layout can take the string.
 * Absence is nothing: storage that will not read leaves <html> as the server
 * sent it, and Welcome draws with no splash.
 */

/** sessionStorage: this tab has opened a /me door. */
export const ME_OPENED_KEY = "nevo:me-opened";

/** On <html>: "play" for the splash's one load, "done" once it hands off. */
export const ME_SPLASH_ATTR = "data-me-splash";

export const ME_ARRIVAL_SCRIPT = `(function(){try{var k=${JSON.stringify(
  ME_OPENED_KEY,
)},f=!sessionStorage.getItem(k);sessionStorage.setItem(k,"1");if(f&&/^\\/me\\/?$/.test(location.pathname))document.documentElement.setAttribute(${JSON.stringify(
  ME_SPLASH_ATTR,
)},"play")}catch(e){}})()`;
