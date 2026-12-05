import type { Metadata } from "next";
import { MeGate } from "@/components/me/app/MeGate";
import { MeShell } from "@/components/me/app/MeShell";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";

/**
 * Never indexed: every page here sits behind sign-in. Launch day leaves this
 * alone; the doors' own layout, in `(public)`, carries the line it lifts.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * Every /me page behind sign-in. The gate asks the server who this is before
 * anything is drawn; the shell puts the rail and the nav around the page, or
 * nothing around onboarding and the lesson player.
 *
 * The child's screens drawn here - onboarding, Home, the player, Profile -
 * are told the route is /me's, so each one takes /me's words and doors. No
 * page under here says it again.
 */
export default function MeAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <LearnerRouteProvider route="me">
      <MeGate>
        <MeShell>{children}</MeShell>
      </MeGate>
    </LearnerRouteProvider>
  );
}
