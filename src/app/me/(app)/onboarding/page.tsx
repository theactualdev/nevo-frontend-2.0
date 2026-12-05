import type { Metadata } from "next";
import { OnboardingResume } from "@/components/student/Onboarding/OnboardingResume";
import { meReturnPathOf } from "@/lib/api/me/doors";
import { RETURN_PARAM } from "@/lib/auth/onboardingGate";

export const metadata: Metadata = {
  title: "Getting to know you - Nevo",
};

/**
 * /me's onboarding, inside the signed-in shell, which draws it bare. The
 * signed-in gate and the client's doors send a /me learner here while their
 * onboarding is not finished, with the page they were on as `?next=`
 * (`meOnboardingPath`).
 *
 * The way back arrives in the URL, which anyone can write, so it is checked
 * here with /me's rule (`meReturnPathOf`): anything but a /me page a signed-in
 * learner works on is dropped, and finishing goes to /me's Home. See
 * `OnboardingResume` for the flow itself.
 */
export default async function MeOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const back = meReturnPathOf((await searchParams)[RETURN_PARAM]);
  return <OnboardingResume returnTo={back ?? undefined} />;
}
