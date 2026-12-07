import type { Metadata } from "next";
import { MeGate } from "@/components/me/app/MeGate";
import { MeShell } from "@/components/me/app/MeShell";
import { AccountPauseHost } from "@/components/student/Auth/AccountPauseHost";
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
 *
 * A pause or a closure that lands on any of these pages is shown where the
 * learner is (28b, 28d in /me's words), by the host beside the gate: beside,
 * so it is there before the gate's own first question is answered.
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
      <AccountPauseHost />
    </LearnerRouteProvider>
  );
}
