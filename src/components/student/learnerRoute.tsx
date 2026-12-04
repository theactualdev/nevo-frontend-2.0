"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * WHICH ROUTE THE LEARNER IS ON: the school's, or /me's (plan 2 Dec, section
 * D, student lane item 1).
 *
 * /me reuses the child's screens - the player, Home, the lessons list - for a
 * learner who has no school, class or teacher. So a line that says "your
 * teacher" is untrue there, and per the plan each one either takes its /me
 * twin from the /me frames or is absent on /me. It is never reworded here.
 *
 * SAID BY THE ROUTE TREE, NOT READ FROM THE PAGE. The /me pages wrap what they
 * render in `<LearnerRouteProvider route="me">`; everything else is the
 * school's, which is what every screen here was before /me. Not `usePathname`:
 * most of these screens' tests mock `next/navigation` without it, and a
 * component should not have to know /me's URLs to know whose screen it is.
 * Not the session either: the route guard already keeps a /me session on /me
 * pages and a school one off them, so the page tree and the account agree.
 */
export type LearnerRoute = "school" | "me";

const LearnerRouteContext = createContext<LearnerRoute>("school");

/** Wraps a /me page's screens, so they draw /me's words. */
export function LearnerRouteProvider({
  route,
  children,
}: {
  route: LearnerRoute;
  children: ReactNode;
}) {
  return (
    <LearnerRouteContext.Provider value={route}>
      {children}
    </LearnerRouteContext.Provider>
  );
}

/** The route these screens are on: the school's unless a /me page says so. */
export function useLearnerRoute(): LearnerRoute {
  return useContext(LearnerRouteContext);
}
