/**
 * Client-side auth session state (Product Arch A.2, backend Bearer contract).
 *
 * The FastAPI backend issues a Bearer access token on login (no cookie); the
 * token lives here - module state, mirrored to localStorage so a reload keeps
 * the session until `expiresAt`. The api client reads it per request.
 *
 * Separately, the device remembers WHO signs in here (`RememberedProfile`) -
 * the login screen is a returning-student PIN unlock (frame 00: avatar +
 * "Welcome back"), so school code and login identifier come from the device,
 * never typed at the PIN screen.
 */

import { deviceClockSkewMs } from "@/lib/api/serverClock";
import { rememberChild, rememberedChildren } from "./deviceRoster";
import { announceSessionEnd } from "./sessionEnd";

/** Where the session is kept in localStorage. Exported for the e2e sign-in, which plants it. */
export const SESSION_KEY = "nevo.auth.session";
/** Prefix for the name a child chose, stored per account (`.<userId>`). */
export const DISPLAY_NAME_KEY = "nevo.auth.displayName";

/**
 * Role mirror for the route guard (`src/proxy.ts`). localStorage is never
 * sent to the server, so a server-side guard cannot see the session at all -
 * this cookie carries the ROLE and its expiry only, never the token, so the
 * guard can cheaply tell "plausibly a signed-in teacher" before rendering a
 * single byte of console.
 *
 * It is client-written and therefore forgeable. It is an optimistic routing
 * hint, never an authorization boundary: the backend's Bearer check is the
 * only thing that actually protects data.
 */
export const ROLE_COOKIE = "nevo.role";

/**
 * Which kind of account the session is, mirrored beside the role for the same
 * guard and on the same terms: a routing hint, never an authorization.
 *
 * /me needs it because its learner's role is "student", exactly as a school
 * child's is, so the role alone cannot keep a /me session off the school's
 * pages or a school session off /me's. Only `GET /auth/me` says which it is,
 * so the cookie is written only when a door has asked; no cookie reads as a
 * school account, as every session did before /me.
 */
export const ACCOUNT_COOKIE = "nevo.account";

/** `WhoAmI.accountType` from `GET /auth/me`. */
export type AccountType = "school" | "individual";

function writeMirrorCookie(name: string, value: string, expiresAt: string): void {
  if (typeof document === "undefined") return;
  const expires = new Date(expiresAt);
  const stamp = Number.isNaN(expires.getTime())
    ? ""
    : `; Expires=${expires.toUTCString()}`;
  // Secure would drop the cookie on plain-http local dev.
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${stamp}${secure}`;
}

function deleteMirrorCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function hasRoleCookie(): boolean {
  if (typeof document === "undefined") return false;
  const prefix = `${ROLE_COOKIE}=`;
  return document.cookie
    .split(";")
    .map((c) => c.trim())
    .some((c) => c.startsWith(prefix) && c.length > prefix.length);
}

export interface StoredSession {
  token: string;
  /** ISO timestamp from the backend's `expiresAt`. */
  expiresAt: string;
  userId: string;
  role: string;
  /**
   * How this account signed in, when the door that stored it knows. Only the
   * SSO callback says, and onboarding branches on it: an SSO child skips the
   * name, school and class steps and the PIN. It lived only in React state, so
   * a reload mid-onboarding put an SSO child on the manual path with an empty
   * draft. A refresh of the same account keeps it - see `setSession`.
   */
  method?: "sso" | "manual";
  /**
   * School or /me, when the door that stored it asked `GET /auth/me`. Only
   * /me's doors do; the school's never needed to. Kept across a refresh of the
   * same account, as `method` is.
   */
  accountType?: AccountType;
}

/**
 * Is this session past its expiry, as the SERVER would judge it?
 *
 * `expiresAt` is a server timestamp; `Date.now()` is a device one. Comparing
 * them directly meant a tablet with a wrong clock did not get a degraded
 * session - it got none:
 *
 *   - CLOCK AHEAD by more than a session's length: every session is expired the
 *     instant it is issued. A child types the correct PIN, receives a real
 *     token, and this discards it before the next read. Back to the PIN screen
 *     forever, with nothing on screen to explain it. A school tablet that lost
 *     its battery and came back on a default date is exactly this.
 *   - CLOCK BEHIND: quieter. The session looks alive long after it died, so the
 *     child is thrown out mid-lesson by a 401 instead, and
 *     `useLessonProgress.report()` silently drops everything after that moment.
 *
 * The correction is the server's own clock, which every HTTP response gives us
 * for nothing in its `Date` header - see `lib/api/serverClock`. Subtracting the
 * skew turns the device's "now" into the server's, so the comparison is once
 * again between two server timestamps.
 *
 * NOTHING IS WEAKENED BY THIS. A session the server considers expired is still
 * expired: correcting for skew does not extend a life, it locates "now"
 * correctly. Before any response has been seen the skew is 0 and this is
 * exactly the comparison that shipped.
 */
function hasExpired(s: StoredSession, deviceNow: number): boolean {
  const expiresAt = Date.parse(s.expiresAt);
  // An unreadable expiry is our problem or the server's, not the child's, and
  // signing them out for it would be the wrong way to be safe.
  if (Number.isNaN(expiresAt)) return false;
  return expiresAt <= deviceNow - deviceClockSkewMs();
}

/** The device's remembered student - seeded at onboarding/PIN creation. */
export interface RememberedProfile {
  schoolCode: string;
  loginIdentifier: string;
  /**
   * What to call them on the lock screen. First name only, never the username.
   *
   * OPTIONAL, because the device genuinely may not know it. A PIN login returns
   * a session, not a profile, so the returning-sign-in screen has to go and ask
   * - and when that ask fails there is no name to remember. It used to store
   * the LOGIN IDENTIFIER in here as a stand-in, which put a string that is half
   * a credential on a pre-authentication screen, beside a school code every
   * child in the building knows.
   *
   * A lock screen with no name says "Welcome back" and nothing else. That is a
   * smaller cost than greeting a child as `amara.k`, and a far smaller one than
   * showing their username to whoever picks the tablet up next.
   */
  displayName?: string;
  /*
   * NO INITIALS (Lydia, 4 Nov: "Initials put a child's name on a screen
   * anyone nearby can read"; the hub, 6 Nov). Entries kept a child's two
   * letters for an avatar that is a shape now, everywhere, and nothing read
   * them. An entry stored with them sheds them the next time the roster is
   * read (`deviceRoster`).
   */
  /**
   * The account this entry signs in as, recorded the first time a sign-in
   * succeeds from it. Never shown - it is how a signed-in screen finds ITS
   * child's entry on a shared tablet, rather than whichever child the device
   * happened to remember last. Absent on entries from before 30 Sep; the next
   * sign-in fills it.
   */
  userId?: string;
  /**
   * How many digits this child's PIN had the last time it opened this device.
   * The LENGTH, never the PIN.
   *
   * NO LONGER WRITTEN OR READ (D58, 6 Oct): "Four digits, four boxes", so
   * every PIN door draws four whatever a device remembers. Left on the type
   * so an entry stored before then still reads.
   */
  pinLength?: number;
}

let session: StoredSession | null = null;
let hydrated = false;
let orphanedRoleCookie = false;

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (raw) session = JSON.parse(raw) as StoredSession;
  } catch {
    session = null;
  }
  /*
   * A ROLE WITH NO SESSION BEHIND IT.
   *
   * `setSession` writes the cookie, then the token, and a token write that
   * fails is swallowed - private browsing, a full disk, site data cleared
   * without its cookies. The tab carries on in memory; the next reload does
   * not. The guard then let the child through to the tabs on the cookie,
   * every screen found no token and drew the signed-out walkthrough, and the
   * PIN door bounced them straight back to it because the cookie still said
   * "student". Signed in as far as the server could tell, signed out as far
   * as the app could, and no way to the one screen that would fix it.
   *
   * The cookie only ever mirrors this session, so with no session here it
   * describes nothing. Dropping it opens the doors again, and the shell sends
   * the child to one.
   */
  if (!session && hasRoleCookie()) {
    orphanedRoleCookie = true;
    deleteMirrorCookie(ROLE_COOKIE);
  }
  // The account mirror describes the same nothing.
  if (!session) deleteMirrorCookie(ACCOUNT_COOKIE);
}

/**
 * Did this page load arrive on a role cookie whose session was gone?
 *
 * True at most for the load that found it - the cookie is deleted in the same
 * breath - and only ever about THIS device's storage. A session that expired
 * clears its own cookie and is not this.
 */
export function arrivedWithoutSession(): boolean {
  hydrate();
  return orphanedRoleCookie;
}

export function getSession(): StoredSession | null {
  hydrate();
  if (session && hasExpired(session, Date.now())) clearSession();
  return session;
}

export function getToken(): string | undefined {
  return getSession()?.token;
}

export function setSession(incoming: StoredSession): void {
  hydrate();
  /*
   * ANOTHER ACCOUNT'S SESSION, REPLACED WITHOUT A SIGN-OUT, HAS ENDED TOO.
   * The onboarding routes let a signed-in child through, so the next child's
   * first PIN can be stored over a session the last child never ended. That
   * is the last child's session ending as surely as Sign out, and what they
   * left behind goes the same way (19 Oct browser-storage audit). A token
   * refresh is the same account, and ends nothing.
   */
  const replaced =
    session && session.userId !== incoming.userId ? session : null;
  // A token refresh is the same account and does not say how it signed in,
  // nor which kind of account it is.
  const same = session?.userId === incoming.userId;
  const method = incoming.method ?? (same ? session?.method : undefined);
  const accountType =
    incoming.accountType ?? (same ? session?.accountType : undefined);
  const next: StoredSession = {
    ...incoming,
    ...(method ? { method } : {}),
    ...(accountType ? { accountType } : {}),
  };
  hydrated = true;
  session = next;
  writeMirrorCookie(ROLE_COOKIE, next.role, next.expiresAt);
  if (next.accountType) {
    writeMirrorCookie(ACCOUNT_COOKIE, next.accountType, next.expiresAt);
  } else {
    deleteMirrorCookie(ACCOUNT_COOKIE);
  }
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  } catch {
    // Private mode etc. - the in-memory session still works for this tab.
  }
  announceSessionChange();
  if (replaced) announceEnded(replaced);
}

/**
 * End the session on this device: Sign out, a door's Back, a lapse (here, from
 * `getSession`, or a 401 in `client.ts`), a closed or paused account. Every one
 * of them comes through here, so this is where the ending is announced, and
 * what the child left behind lets go of them (`sessionEnd`).
 */
export function clearSession(): void {
  // Who is leaving, read before they are gone: a sign-out can come before
  // anything on the page has read the session.
  hydrate();
  const ended = session;
  hydrated = true;
  session = null;
  deleteMirrorCookie(ROLE_COOKIE);
  deleteMirrorCookie(ACCOUNT_COOKIE);
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
  announceSessionChange();
  if (ended) announceEnded(ended);
}

/**
 * Deferred a microtask, as `announceSessionChange` is and for the same
 * reason: a session can end while it is being read, during a render. A
 * microtask still runs before a navigation that follows the sign-out can
 * unload the page.
 */
function announceEnded(ended: StoredSession): void {
  if (typeof window === "undefined" || !ended.userId) return;
  const { userId, role, token } = ended;
  queueMicrotask(() => announceSessionEnd({ userId, role, token }));
}

const SESSION_EVENT = "nevo:session-change";

/**
 * Deferred a microtask, not dispatched inline: `getSession()` clears an expired
 * session while it is being READ, which can be during a render, and a listener
 * setting state from inside another component's render is an error.
 */
function announceSessionChange(): void {
  if (typeof window === "undefined") return;
  queueMicrotask(() => {
    try {
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch {
      // An environment without events has nothing listening either.
    }
  });
}

/**
 * Be told when the signed-in account may have changed - in this tab (sign-in,
 * sign-out, a hand-over) or another one (`storage`).
 *
 * THE TABLET IS SHARED, AND NOTHING USED TO NOTICE WHO WAS HOLDING IT. Anything
 * mounted once at the root - the notification feed, the accessibility
 * preferences - read the session when the app loaded and never again, so the
 * next child to sign in inherited the last child's feed and text size. Each
 * listener re-reads `getSession()` and compares the user id itself: a token
 * refresh fires this too, and is the same child.
 */
/**
 * Who ANOTHER tab says is signed in now, from a `storage` event.
 *
 * This tab cannot answer that from `getSession()`: the session is read from
 * storage once per page load and held in memory, so a sign-out in the next tab
 * leaves this one holding the old account until something reloads it.
 *
 * `undefined` when the event is not about the session at all; `null` when
 * nobody is signed in any more - removed, cleared, or unreadable.
 */
export function sessionUserIdFromStorage(event: {
  key: string | null;
  newValue: string | null;
}): string | null | undefined {
  if (event.key !== null && event.key !== SESSION_KEY) return undefined;
  if (!event.newValue) return null;
  try {
    return (JSON.parse(event.newValue) as StoredSession).userId ?? null;
  } catch {
    return null;
  }
}

export function onSessionChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener(SESSION_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(SESSION_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/**
 * The child this device remembered most recently, or null when it remembers
 * nobody - read from the roster (28c), which is the device's memory now.
 *
 * It read the old single-profile key, `nevo.auth.profile`, until 19 Oct.
 * Nothing writes that any more (`rememberProfile`), the roster folds in what
 * an older device still has there, and sign-out deletes it
 * (`retireLegacyProfile`).
 */
export function getRememberedProfile(): RememberedProfile | null {
  const latest = rememberedChildren()[0];
  if (!latest) return null;
  const { schoolCode, loginIdentifier, displayName, userId } = latest;
  return {
    schoolCode,
    loginIdentifier,
    ...(displayName ? { displayName } : {}),
    ...(userId ? { userId } : {}),
  };
}

/**
 * Called when a student finishes onboarding / creates a PIN on this device.
 *
 * INTO THE ROSTER, and the delegation lives here on purpose. Every path that
 * remembers a child goes through this function - onboarding's
 * `rememberOnboardedStudent` (a first PIN, and a cleared child's new one) and
 * the returning sign-in screen - so doing it at the call sites would have
 * been places to forget. Without the roster write, a newly onboarded child
 * would never appear in 28c's picker.
 *
 * NOT THE OLD SINGLE-PROFILE KEY ANY MORE (19 Oct browser-storage audit). It
 * was written beside the roster - a second copy of one child's school code
 * and login identifier - for nothing the roster does not hold, and sign-out
 * only had to delete it again. Nothing writes it now; sign-out still
 * retires what an older build left (`retireLegacyProfile`).
 */
export function rememberProfile(profile: RememberedProfile): void {
  rememberChild(profile);
}

/**
 * The name the SIGNED-IN child chose for themselves, as this device holds it.
 *
 * KEYED BY ACCOUNT, because the tablet is shared. This used to read the one
 * legacy remembered profile - which is whichever child the device remembered
 * LAST, not the child holding it. So a child who unlocked through the picker
 * was called by another child's name on Home, the sidebar and Profile, and a
 * rename wrote itself into that other child's entry. Now: the name saved under
 * this account's id, else this account's own roster entry, else nothing - and
 * the caller falls back to the account itself (`users/me`, settings).
 */
export function getStoredDisplayName(): string | null {
  if (typeof window === "undefined") return null;
  const userId = getSession()?.userId;
  if (!userId) return null;
  try {
    const chosen = window.localStorage.getItem(`${DISPLAY_NAME_KEY}.${userId}`);
    if (chosen?.trim()) return chosen.trim();
  } catch {
    // Unreadable storage is no stored name; the account still has one.
  }
  const own = rememberedChildren().find((c) => c.userId === userId);
  return own?.displayName?.trim() || null;
}

/**
 * Delete the bare name key builds from 25 Aug wrote, at sign-out.
 *
 * Those builds kept the name a child chose under `nevo.auth.displayName`
 * itself - one name, for whichever child last renamed themselves on the
 * tablet. Since it became per account (`.<userId>`, above) nothing reads the
 * bare key, nothing writes it, and nothing can say whose it was, so it is
 * not moved anywhere: it goes at every sign-out, as the old single profile
 * does (19 Oct browser-storage audit). The per-account names are untouched.
 */
export function retireLegacyDisplayName(): void {
  try {
    window.localStorage.removeItem(DISPLAY_NAME_KEY);
  } catch {
    // Unavailable storage holds nothing to retire.
  }
}

/**
 * Save the name the signed-in child chose, for THIS child only.
 *
 * Written under the account's id, and into the roster entry that belongs to
 * this account so the picker learns it too. An entry is only ever matched by
 * account id - never by "the one the device remembers", which is the bug this
 * replaces. The old single-profile key is not written (19 Oct): the roster
 * is where a name lives.
 */
export function setStoredDisplayName(name: string): void {
  const trimmed = name.trim();
  const userId = getSession()?.userId;
  if (!trimmed || !userId) return;
  try {
    window.localStorage.setItem(`${DISPLAY_NAME_KEY}.${userId}`, trimmed);
  } catch {
    // Private mode - the name simply will not survive this session.
  }
  const own = rememberedChildren().find((c) => c.userId === userId);
  if (own) rememberChild({ ...own, displayName: trimmed });
}
