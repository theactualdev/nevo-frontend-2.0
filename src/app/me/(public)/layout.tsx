import type { Metadata } from "next";
import { MeArrivalScript } from "@/components/me/account/MeWelcomeEntry";

/**
 * /ME'S DOORS: Welcome, sign-up, the code screen, sign-in and forgot password
 * - the pages a learner reaches without a session, exactly the paths proxy.ts
 * lists as ME_DOORS. Every door frame (01, 00, 00a, 50, 51) sits on solid
 * cream with no chrome; each screen sets out its own column.
 *
 * NOT INDEXED UNTIL LAUNCH (ME-R8): /me is live but unlisted. Launch day
 * (about 3 Jan) lifts this line and nothing else - robots.ts leaves /me
 * crawlable on purpose, because a crawler barred from a page never reads its
 * noindex and can list the bare address anyway.
 *
 * Every door that loads marks its tab as having opened /me, before anything
 * paints: that is how Welcome knows whether this is the arrival the splash
 * plays for (M36, `meArrival.ts`).
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function MeDoorsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-nevo-cream text-nevo-near-black">
      <MeArrivalScript />
      {children}
    </div>
  );
}
