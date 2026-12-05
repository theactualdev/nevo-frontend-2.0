import type { Metadata } from "next";
import { MeForgotPassword } from "@/components/me/account/MeForgotPassword";

// Frame 00a's heading.
export const metadata: Metadata = {
  title: "Reset your password - Nevo",
};

/** /me/forgot-password: 00a Forgot password. */
export default function MeForgotPasswordPage() {
  return <MeForgotPassword />;
}
