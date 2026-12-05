import type { Metadata } from "next";
import { MeEnquiry } from "@/components/me/forms/MeEnquiry";

/**
 * /me/enquiry, behind the signed-in gate (`(app)/layout.tsx`, the /me
 * session's). Frame 60 draws it bare - the wordmark in the corner, no nav -
 * so it is one of the shell's bare routes (`isMeBareRoute`, the /me
 * session's to add) and draws its own door frame.
 */
export const metadata: Metadata = {
  title: "Enquiry - Nevo",
};

export default function MeEnquiryPage() {
  return <MeEnquiry />;
}
