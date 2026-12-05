import type { Metadata } from "next";
import { MeSignIn } from "@/components/me/account/MeSignIn";
import { meNext } from "@/components/me/account/meNext";

// Frame 00's heading.
export const metadata: Metadata = {
  title: "Sign in - Nevo",
};

/** /me/sign-in: 00 Sign-in, with D128 in place. */
export default async function MeSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  return <MeSignIn next={meNext(next)} />;
}
