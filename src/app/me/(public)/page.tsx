import type { Metadata } from "next";
import { MeWelcome } from "@/components/me/account/MeWelcome";

// The school's Welcome has the same tab title.
export const metadata: Metadata = {
  title: "Welcome - Nevo",
};

/** /me, signed out: 01 Welcome. A signed-in learner is sent to /me/home first. */
export default function MeWelcomePage() {
  return <MeWelcome />;
}
