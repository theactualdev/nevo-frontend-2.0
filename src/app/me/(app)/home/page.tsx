import type { Metadata } from "next";
import { HomeDashboard } from "@/components/student/Home/HomeDashboard";

/**
 * /me's Home, inside the signed-in shell (`(app)/layout.tsx`), which tells
 * the school's Home it is on /me's route: frame 19 with /me's never-state
 * line, the learner's own lessons, and none of the school's calls a /me
 * account is refused. See `HomeDashboard`.
 */
export const metadata: Metadata = {
  title: "Home - Nevo",
};

export default function MeHomePage() {
  return <HomeDashboard />;
}
