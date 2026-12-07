import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormSlot } from "@/components/me/forms/FormSlot";
import { ME_WAITLIST_REACHABLE } from "@/lib/api/me/forms";

/**
 * /waitlist: frame 59, the pre-launch door, drawn by the Form Slot as screen
 * "waitlist". Public and outside /me - no session and none of /me's
 * providers - so the address can go straight into the launch posts. Nothing
 * in the app links here (the landing design draws no link yet; design owns
 * that route in, waitlist/README.md).
 *
 * Kept out of search: noindex here, and left out of the sitemap (ME-R8) -
 * robots.ts leaves it crawlable so the noindex is read. At launch the switch
 * in `lib/api/me/forms.ts` turns it off, and /waitlist redirects to /me
 * (waitlist/README.md, "It comes down at launch").
 */
export const metadata: Metadata = {
  title: "Join the waitlist - Nevo",
  robots: { index: false, follow: false },
};

export default function WaitlistPage() {
  if (!ME_WAITLIST_REACHABLE) redirect("/me");
  return <FormSlot screen="waitlist" />;
}
