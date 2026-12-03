import type { Metadata } from "next";
import { MeVerify } from "@/components/me/account/MeVerify";

// Frame 51's heading.
export const metadata: Metadata = {
  title: "Check your email - Nevo",
};

/** /me/verify: 51 Email verification. */
export default function MeVerifyPage() {
  return <MeVerify />;
}
