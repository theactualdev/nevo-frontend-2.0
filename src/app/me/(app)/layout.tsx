import type { Metadata } from "next";
import { MeGate } from "@/components/me/app/MeGate";
import { MeShell } from "@/components/me/app/MeShell";
import { AccountPauseHost } from "@/components/student/Auth/AccountPauseHost";
import { LearnerRouteProvider } from "@/components/student/learnerRoute";
import { RotateLock } from "@/components/student/Shell/RotateLock";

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
 *
 * PORTRAIT ONLY (v1), as on the school's app: the rotate prompt covers every
 * page here while a touch device is held sideways, the gate's own wait and
 * the pause card included, and holds what is under it still - inert, with
 * focus on the prompt and back where it was once the device is upright. The
 * school's lock, not a copy: /me's Nevo Rotate Prompt frame draws the same
 * words at the same sizes. `contents`, as the doors' lock is, so its wrapper
 * draws no box and no page here lays out differently for it.
 */
export default function MeAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <LearnerRouteProvider route="me">
      <RotateLock className="contents">
        <MeGate>
          <MeShell>{children}</MeShell>
        </MeGate>
        <AccountPauseHost />
      </RotateLock>
    </LearnerRouteProvider>
  );
}
