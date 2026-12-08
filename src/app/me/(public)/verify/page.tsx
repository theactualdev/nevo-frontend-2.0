import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MeVerify } from "@/components/me/account/MeVerify";
import { ME_SIGN_UP_OPEN } from "@/lib/api/me/doors";

/**
 * /me/verify: 51 Email verification. It opens with sign-up, on the same
 * switch (`ME_SIGN_UP_OPEN`): it is the second half of signing up, and three
 * of its own lines wait on Lydia. Until then an address typed by hand finds
 * a 404.
 */
export function generateMetadata(): Metadata {
  // Frame 51's heading.
  return ME_SIGN_UP_OPEN ? { title: "Check your email - Nevo" } : {};
}

export default function MeVerifyPage() {
  if (!ME_SIGN_UP_OPEN) notFound();
  return <MeVerify />;
}
