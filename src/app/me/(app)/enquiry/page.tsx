import type { Metadata } from "next";
import { FormSlot } from "@/components/me/forms/FormSlot";

/**
 * /me/enquiry, behind the signed-in gate (`(app)/layout.tsx`, the /me
 * session's). Frame 60, drawn by the Form Slot as screen "enquiry" - bare,
 * the wordmark in the corner and no nav - so it is one of the shell's bare
 * routes (`isMeBareRoute`) and draws its own door frame.
 */
export const metadata: Metadata = {
  title: "Enquiry - Nevo",
};

export default function MeEnquiryPage() {
  return <FormSlot screen="enquiry" />;
}
