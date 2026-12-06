import type { Metadata } from "next";
import { MePlan } from "@/components/me/billing/MePlan";

// Frame 56's heading.
export const metadata: Metadata = {
  title: "Your Nevo month - Nevo",
};

/** /me/plan: 56 Your Nevo month, inside the signed-in shell. */
export default function MePlanPage() {
  return <MePlan />;
}
