import type { Metadata } from "next";
import { MeChangePassword } from "@/components/me/account/MeChangePassword";

/**
 * /me's Change password, reached from Profile & Settings. It sits under
 * Profile inside the signed-in shell, which draws Profile's rail and, on a
 * phone, the Back control alone, leading up to Profile (`meNav`), as the
 * Change Password frame does. See `MeChangePassword`.
 */
export const metadata: Metadata = {
  title: "Change password - Nevo",
};

export default function MeChangePasswordPage() {
  return <MeChangePassword />;
}
