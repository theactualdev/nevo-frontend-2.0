import type { Metadata } from "next";
import { MeTiers } from "@/components/me/library/MeTiers";

/**
 * /me/tiers, inside the signed-in shell (`(app)/layout.tsx`, the /me
 * session's). A fixed path: the renewal emails link here (`ME_TIERS_PATH`,
 * e074d67), and sign-in returns here through `nextPath`.
 */
export const metadata: Metadata = {
  title: "Tiers - Nevo",
};

export default function MeTiersPage() {
  return <MeTiers />;
}
