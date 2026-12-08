import type { Metadata } from "next";
import { MeWelcomeEntry } from "@/components/me/account/MeWelcomeEntry";

// The school's Welcome has the same tab title.
export const metadata: Metadata = {
  title: "Welcome - Nevo",
};

/**
 * /me, signed out: 01 Welcome, after 62 Splash the first time /me opens in a
 * tab at /me itself (M36). A signed-in learner is sent to /me/home first.
 */
export default function MeWelcomePage() {
  return <MeWelcomeEntry />;
}
