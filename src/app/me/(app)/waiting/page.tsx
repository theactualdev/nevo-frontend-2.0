import type { Metadata } from "next";
import { MeWaiting } from "@/components/me/account/MeWaiting";

// Frames 52 and 53's heading.
export const metadata: Metadata = {
  title: "Waiting for your guardian - Nevo",
};

/** /me/waiting: 52 / 53 Guardian waiting, inside the signed-in shell. */
export default function MeWaitingPage() {
  return <MeWaiting />;
}
