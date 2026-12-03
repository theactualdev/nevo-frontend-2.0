import type { Metadata } from "next";
import { MeGate } from "@/components/me/app/MeGate";
import { MeShell } from "@/components/me/app/MeShell";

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
 */
export default function MeAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <MeGate>
      <MeShell>{children}</MeShell>
    </MeGate>
  );
}
