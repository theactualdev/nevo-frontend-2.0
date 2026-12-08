import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MeSignUp } from "@/components/me/account/MeSignUp";
import { ME_SIGN_UP_OPEN } from "@/lib/api/me/doors";

/**
 * /me/signup: 50 Registration. NOT THERE until sign-up opens
 * (`ME_SIGN_UP_OPEN`). Registration is on at the server, so the page itself
 * is what keeps sign-up shut: an address typed by hand finds a 404, never a
 * form that would go through before Lydia's words are in.
 */
export function generateMetadata(): Metadata {
  // Frame 50's heading.
  return ME_SIGN_UP_OPEN ? { title: "Create your account - Nevo" } : {};
}

export default function MeSignUpPage() {
  if (!ME_SIGN_UP_OPEN) notFound();
  return <MeSignUp />;
}
