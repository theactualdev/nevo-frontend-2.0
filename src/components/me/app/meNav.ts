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

const ME_ONBOARDING = "/me/onboarding";

/** Onboarding, which the route's frames draw with no chrome. */
export function isMeOnboarding(pathname: string): boolean {
  return pathname === ME_ONBOARDING || pathname.startsWith(`${ME_ONBOARDING}/`);
}

/**
 * The routes drawn bare, with no rail or nav: onboarding, and the lesson
 * player. Only the lesson's own address is the player; a page under it, such
 * as its summary, is an ordinary screen in the shell, as on the school route.
 */
export function isMeBareRoute(pathname: string): boolean {
  return isMeOnboarding(pathname) || /^\/me\/lessons\/[^/]+\/?$/.test(pathname);
}
