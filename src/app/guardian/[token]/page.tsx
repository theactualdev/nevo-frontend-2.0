import type { Metadata } from "next";
import { GuardianConsentPage } from "@/components/me/guardian-page/GuardianConsentPage";

/**
 * Frame 61: a guardian consents to an under-18's /me account, from a link in
 * an email. A FIXED PATH: the backend's guardian email links here.
 *
 * PUBLIC. `proxy.ts` guards /teacher, /admin, /student and /me's app pages;
 * a guardian never has an account, so nothing guards this.
 *
 * NEVER INDEXED, not even after /me launches (ME-R8): the URL carries a token
 * that acts for one learner's guardian.
 */
export const metadata: Metadata = {
  title: "Nevo",
  robots: { index: false, follow: false },
};

// Next.js 16: `params` is a Promise and must be awaited.
export default async function GuardianPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <GuardianConsentPage token={token} />;
}
