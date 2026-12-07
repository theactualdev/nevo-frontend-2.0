import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MeWaitlist } from "@/components/me/forms/MeWaitlist";
import { ME_WAITLIST_REACHABLE } from "@/lib/api/me/forms";

/**
 * /waitlist: frame 59, the pre-launch door. Public and outside /me - no
 * session and none of /me's providers - so the address can go straight into
 * the launch posts. Nothing in the app links here (the landing design draws
 * no link; ME-R7 is Lydia's).
 *
 * Kept out of search: noindex here, and left out of the sitemap (ME-R8) -
 * robots.ts leaves it crawlable so the noindex is read. At launch the switch
 * in `lib/api/me/forms.ts` turns it into a 404.
 */
export const metadata: Metadata = {
  title: "Join the waitlist - Nevo",
  robots: { index: false, follow: false },
};

export default function WaitlistPage() {
  if (!ME_WAITLIST_REACHABLE) notFound();
  return <MeWaitlist />;
}
