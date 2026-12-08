import { isOnboardingRequired, RETURN_PARAM } from "@/lib/auth/onboardingGate";

/**
 * THE CLIENT'S DOORS ON /me (3 Dec).
 *
 * A /me learner's session says `role: "student"`, as a school child's does,
 * and every one of `client.ts`'s global doors was chosen by role. So a /me
 * learner whose session ended, or who had not finished onboarding, was sent
 * to a school page - which the route guard turns a /me session away from, so
 * they landed on /me's Home having lost the place they were in, with nothing
 * said.
 *
 * The page a refusal lands on says whose session it was: the route guard
 * keeps a /me session on /me pages and everyone else off them, and the page
 * is still there to read after the session has been cleared. So these doors
 * are chosen by the page, not the role.
 *
 * An ending lands on /me's sign-in, with the backend's reason and the page
 * the learner was on. The sign-in draws board 28's screen for the reason in
 * /me's words (28a, 28d, the pause screen), and its way on is the form, with
 * the page carried back. A pause or a closure on a signed-in /me page is
 * shown where the learner is instead (28b, `AccountPauseHost`).
 */

const ME_ROOT = "/me";
/** /me's sign-in: the door an ending lands on, and every way back in. */
export const ME_SIGN_IN = "/me/sign-in";
/** /me's sign-up: 28d's way out on /me, a new account (D209). */
export const ME_SIGN_UP = "/me/signup";
/** 51, the code screen: where sign-up goes, and sign-in for an unproven email. */
export const ME_VERIFY = "/me/verify";

/**
 * Whether sign-up is open: Welcome's and Sign-in's "Create an account", 28d's
 * "Create a new account", and the sign-up and code pages themselves, which
 * are a 404 while it is false. Admin's switch, kept beside the door it opens
 * (Hub, 7 Dec). This module is plain, so the pages and the sign-in door,
 * which draw on the server, read its value. From a "use client" module they
 * would read a client reference, which is truthy.
 *
 * Not yet (Hub, 8 Dec). Registration is on at the server (7 Dec), so a
 * sign-up typed anywhere goes through, and the pages must stay shut with the
 * links: six of their lines wait on Lydia (`doorLines`), and so do the adult
 * onboarding words (ME-R1). Until then nothing is drawn in the links' place.
 * Whether they lead to the waitlist meanwhile is hers (item 35). While it is
 * false, sign-in still sends an unproven email to the code page, which is
 * not there. This switches on in the change that ships sign-up.
 */
export const ME_SIGN_UP_OPEN = false;

const ME_ONBOARDING = "/me/onboarding";

/**
 * /me's doors: the pages for someone not signed in. The same list as the
 * route guard's in `proxy.ts`; nobody is sent back to one of these after
 * signing in, since the guard would only turn them round to Home.
 */
const ME_DOORS = [ME_ROOT, ME_SIGN_UP, ME_VERIFY, ME_SIGN_IN, "/me/forgot-password"];

/** The bare path of a page address: no query, no fragment, no trailing slash. */
function barePath(page: string): string {
  return page.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}

/** Is this address /me, or a page under it? */
export function isMePage(page: string | null | undefined): boolean {
  if (!page) return false;
  const path = barePath(page);
  return path === ME_ROOT || path.startsWith(`${ME_ROOT}/`);
}

/** A /me page a signed-in learner works on: under /me, and not a door. */
function isMeAppPage(page: string): boolean {
  return isMePage(page) && !ME_DOORS.includes(barePath(page));
}

/**
 * Where a /me learner goes when their session ends: /me's sign-in, with the
 * backend's reason and the way back to the page they were on.
 */
export function meSessionEndedDoor(
  code: string | null | undefined,
  from: string | null | undefined,
): string {
  const query = [
    code ? `reason=${encodeURIComponent(code)}` : null,
    from && isMeAppPage(from) ? `${RETURN_PARAM}=${encodeURIComponent(from)}` : null,
  ].filter(Boolean);
  return query.length ? `${ME_SIGN_IN}?${query.join("&")}` : ME_SIGN_IN;
}

/**
 * Where a /me learner goes when the server will not let them learn until
 * onboarding is finished (409 `onboarding_required`), or null for any other
 * refusal.
 *
 * The refusal's `navigatesTo` is the school's onboarding route even for an
 * individual account (backend source at e074d67), so it is not followed: the
 * learner goes to /me's onboarding, with the refused page as the way back.
 * Null while they are already in onboarding, which would only send them back
 * into the flow they are finishing.
 */
export function meOnboardingDoor(
  status: number,
  detail: unknown,
  pathname: string,
  search = "",
): string | null {
  if (!isOnboardingRequired({ status, detail })) return null;
  const path = barePath(pathname);
  if (path === ME_ONBOARDING || path.startsWith(`${ME_ONBOARDING}/`)) return null;
  return meOnboardingPath(pathname, search);
}

/**
 * /me's onboarding, with the page to come back to once it is finished: the
 * refusal's door above, and the signed-in gate's for a learner who arrives
 * with onboarding unfinished. Never a door as the way back.
 */
export function meOnboardingPath(pathname: string, search = ""): string {
  const back = `${pathname}${search}`;
  return isMeAppPage(back)
    ? `${ME_ONBOARDING}?${RETURN_PARAM}=${encodeURIComponent(back)}`
    : ME_ONBOARDING;
}

/** A /me page as a bare path of letters, digits, `-`, `_` and `/`, with at most a plain query. */
const ME_PAGE = /^\/me\/[A-Za-z0-9_/-]*(\?[A-Za-z0-9_=&%-]*)?$/;

/**
 * The page a /me learner goes back to once onboarding is finished, or null:
 * `returnPathOf`'s rule (`lib/auth/onboardingGate`), with /me's pages.
 *
 * It arrives in a URL anyone can write, so only a same-site /me page is
 * taken: a bare path of letters, digits, `-`, `_` and `/`, with at most a
 * plain query. No host, no `//`, no dots at all. Never onboarding, which
 * would send a learner who has just finished back into it, and never a door,
 * which is for nobody signed in.
 */
export function meReturnPathOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!ME_PAGE.test(value) || value.includes("//")) return null;
  if (!isMeAppPage(value)) return null;
  const path = barePath(value);
  if (path === ME_ONBOARDING || path.startsWith(`${ME_ONBOARDING}/`)) return null;
  return value;
}

const UUID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";

/** The /me player's own address: `/me/lessons/<uuid>`, query or not. */
const ME_LESSON_PAGE = new RegExp(`^/me/lessons/${UUID}(\\?|$)`, "i");

/**
 * The lesson a /me way back leads to, or null: `lessonIdOf`, with /me's
 * player. Only the player's own address yields one, and only a UUID, which is
 * all readiness takes as `lessonId`.
 */
export function meLessonIdOf(path: string | null | undefined): string | null {
  const back = meReturnPathOf(path);
  return back ? (ME_LESSON_PAGE.exec(back)?.[1] ?? null) : null;
}

/** A lesson as the server names it: the school's player, bare. */
const SERVER_LESSON = new RegExp(`^/student/lessons/${UUID}$`, "i");

/**
 * The lesson the server names as the way back, in /me's words, or null.
 *
 * Readiness's `returnTo` and the probe's `navigatesTo` name a bare
 * `/student/lessons/<id>` for every account, a /me one included
 * (`learning_readiness`, e074d67; ME-K6). On /me that lesson is
 * `/me/lessons/<id>`. Nothing else the server names is a /me page.
 */
export function meServerPath(named: unknown): string | null {
  if (typeof named !== "string") return null;
  const id = SERVER_LESSON.exec(named)?.[1];
  return id ? `/me/lessons/${id}` : null;
}

/**
 * Where "onboarding is done" goes on /me, or null for Home: `wayBack`, with
 * /me's pages. The lesson the server names comes first, in /me's words, and
 * then the page the refusal brought. When both are the same lesson, the
 * address the learner had is the one taken.
 */
export function meWayBack(
  server: readonly unknown[],
  refused: string | null | undefined,
): string | null {
  const ours = meReturnPathOf(refused);
  for (const named of server) {
    const path = meServerPath(named);
    if (!path) continue;
    return ours && barePath(ours) === barePath(path) ? ours : path;
  }
  return ours;
}
