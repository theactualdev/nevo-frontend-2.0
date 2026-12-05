import type { Metadata } from "next";
import { MeProgress } from "@/components/me/progress/MeProgress";

/**
 * /me's Progress tab, inside the signed-in shell (`(app)/layout.tsx`, the
 * student lane's). Reduced until ME-D2 is drawn: see `MeProgress`.
 */
export const metadata: Metadata = {
  title: "Progress - Nevo",
};

export default function MeProgressPage() {
  return <MeProgress />;
}
