import type { Metadata } from "next";
import { ProfileSettings } from "@/components/student/Profile/ProfileSettings";

/**
 * /me's Profile & Settings, inside the signed-in shell (`(app)/layout.tsx`),
 * whose route context tells the school's screen it is on /me. See
 * `ProfileSettings`.
 */
export const metadata: Metadata = {
  title: "Profile & Settings - Nevo",
};

export default function MeProfilePage() {
  return <ProfileSettings />;
}
