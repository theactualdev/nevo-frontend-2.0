import type { Metadata } from "next";
import { MeArrivalScript } from "@/components/me/account/MeWelcomeEntry";
import { RotateLock } from "@/components/student/Shell/RotateLock";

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
 *
 * PORTRAIT ONLY, AS INSIDE (the Hub, 8 Dec, check 67): flow reference 30's
 * "Portrait only (v1) · calm rotate prompt if held landscape" makes no
 * exception for the doors, and the school's child doors carry the prompt
 * (D65). Every door here is a learner's. The same lock as the signed-in pages
 * (`(app)/layout.tsx`), `contents` so no door lays out differently. The
 * arrival script stays first and outside it, so it still runs before anything
 * paints, and the splash's handoff to Welcome is untouched.
 *
 * CREAM TO THE EDGES (the Hub, 9 Dec): the box carries the learner's mark,
 * `data-nevo-console="student"`, as MeShell does, so globals.css paints the
 * html and body cream under it too - a phone pulled past a door's top or
 * bottom showed white. It brings the learner focus outline, as on the signed-in
 * pages: the fields keep their own focus, and buttons and plain links take
 * the 2px navy outline.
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
    <div
      data-nevo-console="student"
      className="flex min-h-full flex-1 flex-col bg-nevo-cream text-nevo-near-black"
    >
      <MeArrivalScript />
      <RotateLock className="contents">{children}</RotateLock>
    </div>
  );
}
