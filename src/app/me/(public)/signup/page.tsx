import type { Metadata } from "next";
import { MeSignUp } from "@/components/me/account/MeSignUp";

// Frame 50's heading.
export const metadata: Metadata = {
  title: "Create your account - Nevo",
};

/** /me/signup: 50 Registration. */
export default function MeSignUpPage() {
  return <MeSignUp />;
}
