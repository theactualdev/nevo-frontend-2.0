import { BookOpen, House, Sprout } from "lucide-react";
import type { NavItem } from "@/components/shared";

/**
 * /me's tabs, in the rail and the bottom nav.
 *
 * The frames (Nevo Sidebar Rail, Nevo Bottom Nav) draw Home, Lessons,
 * Progress and Downloads, with no Connect, and Profile as the learner's own
 * row. DOWNLOADS IS NOT OFFERED: its routes are closed to /me accounts
 * (account_scope, e074d67), and a tab that leads to a refusal is an untrue
 * state. Whether the nav drops it for good is Lydia's (ME-D8). The icons are
 * the school route's, which the same frames draw.
 */
export const ME_NAV: NavItem[] = [
  { label: "Home", href: "/me/home", icon: House },
  { label: "Lessons", href: "/me/lessons", icon: BookOpen },
  // Growth, not scores - a sprout rather than a chart.
  { label: "Progress", href: "/me/progress", icon: Sprout },
];

/** Where the learner's own disc leads, in the rail and the phone's top bar. */
export const ME_PROFILE_HREF = "/me/profile";

const ME_HOME = "/me/home";
const ME_PROGRESS = "/me/progress";
const ME_ONBOARDING = "/me/onboarding";
const ME_ENQUIRY = "/me/enquiry";
const ME_WAITING = "/me/waiting";

/**
 * The money screens Profile leads to, each opening with its own back row:
 * Tiers, Your plan, Checkout, and the return from Paystack, whose every state
 * Nevo Checkout Frame draws (55b folded into it, 27 Nov).
 */
const ME_MONEY = ["/me/tiers", "/me/plan", "/me/checkout", "/me/billing/complete"];

/** The address itself, or a page under it. */
function within(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Onboarding, which the route's frames draw with no chrome. */
export function isMeOnboarding(pathname: string): boolean {
  return pathname === ME_ONBOARDING || pathname.startsWith(`${ME_ONBOARDING}/`);
}

/**
 * The routes drawn bare, with no rail or nav: onboarding, the lesson player,
 * and the enquiry page, which frame 60 draws with the wordmark in its corner
 * and no nav, and which draws its own frame. Only the lesson's own address is
 * the player; a page under it, such as its summary, is an ordinary screen in
 * the shell, as on the school route.
 */
export function isMeBareRoute(pathname: string): boolean {
  return (
    isMeOnboarding(pathname) ||
    within(pathname, ME_ENQUIRY) ||
    /^\/me\/lessons\/[^/]+\/?$/.test(pathname)
  );
}

/**
 * 58, the calibration a lesson leads to (Nevo Calibration Frame). Its address
 * is under the lesson's, but the frame draws it as a Progress page: the rail
 * marks Progress, and a phone draws the wordmark and the disc, 60 high, with
 * no bottom nav. It is not one of the pages after a lesson.
 */
function isMeCalibration(pathname: string): boolean {
  return /^\/me\/lessons\/[^/]+\/calibration\/?$/.test(pathname);
}

/**
 * A page after a lesson, its summary or its answers, under the lesson's own
 * address, which is the player (Nevo Post-Lesson Frame, board 18a). Not 58.
 */
function isMePostLesson(pathname: string): boolean {
  return /^\/me\/lessons\/[^/]+\/./.test(pathname) && !isMeCalibration(pathname);
}

/**
 * Profile and every page under it, and the money screens it leads to. The
 * Tiers, Subscription and Checkout frames each draw the rail with Profile
 * marked.
 */
export function isMeProfilePage(pathname: string): boolean {
  return [ME_PROFILE_HREF, ...ME_MONEY].some((href) => within(pathname, href));
}

/**
 * The learner's place, marked in the rail and the bottom nav: Profile on
 * Profile's pages, Home on Waiting (Nevo Guardian Waiting Frame), Progress on
 * 58 (Nevo Calibration Frame), and otherwise the tab the page is under, if
 * any.
 */
export function meActiveHref(pathname: string): string | undefined {
  if (isMeProfilePage(pathname)) return ME_PROFILE_HREF;
  if (within(pathname, ME_WAITING)) return ME_HOME;
  if (isMeCalibration(pathname)) return ME_PROGRESS;
  return ME_NAV.find((item) => within(pathname, item.href))?.href;
}

/**
 * Whether a phone draws the bottom nav: on its own tabs' pages only, Home,
 * Lessons and Progress and the pages under them, but not the pages after a
 * lesson, which Nevo Post-Lesson Frame draws without it, nor 58, which Nevo
 * Calibration Frame draws without it. Every other frame draws the rail alone
 * (the Hub, 5 Dec, design c73b10e).
 */
export function meHasBottomNav(pathname: string): boolean {
  return (
    ME_NAV.some((item) => within(pathname, item.href)) &&
    !isMePostLesson(pathname) &&
    !isMeCalibration(pathname)
  );
}

/**
 * What a phone draws above a page in the shell, as its frame does, and no
 * chrome a frame does not draw (the Hub, 5 Dec):
 *  - "brand": the wordmark and the learner's disc, on Home, Waiting and 58
 *    (Nevo Home, Guardian Waiting and Calibration Frames). On a phone the
 *    disc is the way into Profile, one tap from any tab through Home;
 *  - "back": a Back control alone, on Profile and the pages under it (Nevo
 *    Profile and Change Password Frames);
 *  - "none": nothing, on Tiers, Your plan, Checkout and the return from
 *    Paystack, which open with their own back row (Nevo Tiers, Subscription
 *    and Checkout Frames);
 *  - "wordmark": the wordmark alone, everywhere else: Lessons, Progress and
 *    the pages after a lesson (Nevo Lessons, Progress and Post-Lesson
 *    Frames).
 */
export type MePhoneTop = "brand" | "back" | "wordmark" | "none";

export function mePhoneTop(pathname: string): MePhoneTop {
  if (within(pathname, ME_PROFILE_HREF)) return "back";
  if (ME_MONEY.some((href) => within(pathname, href))) return "none";
  if (within(pathname, ME_HOME) || within(pathname, ME_WAITING) || isMeCalibration(pathname)) {
    return "brand";
  }
  return "wordmark";
}

/**
 * How tall a phone's top bar is. The frames disagree, and each is matched
 * (the Hub, 6 Dec): 56 on Progress and the pages under it, the pages after a
 * lesson and Profile's pages (Nevo Progress, Subject Detail, Post-Lesson and
 * Profile Frames); 60 on Home, Lessons, Waiting and 58 (Nevo Home, Lessons,
 * Guardian Waiting and Calibration Frames), and on any page no frame has
 * measured yet.
 */
export function mePhoneTopHeight(pathname: string): 56 | 60 {
  if (mePhoneTop(pathname) === "back") return 56;
  if (within(pathname, ME_PROGRESS) || isMePostLesson(pathname)) return 56;
  return 60;
}

/**
 * Where the Back control on Profile's pages leads: from a page under Profile,
 * up to Profile; from Profile, to the page it was opened from, or Home when it
 * was the first page opened. Not the browser's history: Your plan's back row
 * is a link to Profile, so history would lead to Your plan again.
 */
export function meProfileBack(pathname: string, openedFrom: string | null): string {
  return pathname.replace(/\/+$/, "") === ME_PROFILE_HREF
    ? (openedFrom ?? ME_HOME)
    : ME_PROFILE_HREF;
}
