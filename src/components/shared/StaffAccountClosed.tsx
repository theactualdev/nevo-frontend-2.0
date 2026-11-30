import { NevoLockup } from "./NevoLockup";
import { sessionEndCopy } from "@/lib/auth/sessionEndReason";

/**
 * `28d Account Closed`, the STAFF version (student/28d, 13 Oct; Lydia, 6 Oct):
 * a teacher or administrator whose account has been closed.
 *
 * Terminal. No Sign in and no other way back in: the frame says offering one
 * would be cruel, and nothing on this side can reopen it. It gives no reason,
 * names no decision and attaches no blame, and it points to the school rather
 * than to Nevo - in the adult register, on the console's own canvas. A quiet
 * static ring, not the breathing dot: this is settled, not waiting.
 *
 * Reached ONLY on `account_closed`, which the spec documents on every 401 and
 * the server does not raise yet (S54; backend's B58). Never on
 * `account_paused`: a pause and a closure are different facts about an
 * account, and drawing one as the other is untrue either way.
 *
 * The frame's values: the ring 76px desktop / 72px tablet, a 2px border at
 * the violet's half; the heading 32px / 28px at 1.2 on a 480px / 440px
 * measure; two 17px lines at 1.6, 16px then 10px apart.
 */
export function StaffAccountClosed() {
  const copy = sessionEndCopy("closed");
  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-nevo-cream text-nevo-near-black">
      <div className="absolute top-8 left-10 xl:top-[34px] xl:left-11">
        {/* priority: it is the only mark on an otherwise empty screen. */}
        <NevoLockup priority />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-[72px] text-center xl:px-20">
        <span
          aria-hidden
          className="mb-8 block size-[72px] shrink-0 rounded-full border-2 border-nevo-violet/50 xl:mb-[34px] xl:size-[76px]"
        />
        <h1 className="m-0 max-w-[440px] text-[28px] leading-[1.2] font-semibold tracking-[-0.015em] text-nevo-near-black xl:max-w-[480px] xl:text-[32px]">
          {copy.heading}
        </h1>
        <p className="mt-4 max-w-[440px] text-[17px] leading-[1.6] text-nevo-near-black/70 xl:max-w-[480px]">
          {copy.body}
        </p>
        {copy.note && (
          <p className="mt-2.5 max-w-[440px] text-[17px] leading-[1.6] text-nevo-near-black/70 xl:max-w-[480px]">
            {copy.note}
          </p>
        )}
      </div>
    </div>
  );
}
