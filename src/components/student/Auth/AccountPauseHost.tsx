"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  accountHold,
  onAccountPause,
  registerPauseHost,
} from "@/lib/auth/accountPause";
import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { ME_SIGN_IN } from "@/lib/api/me/doors";
import { clearSession } from "@/lib/auth/session";
import { useLearnerRoute } from "../learnerRoute";
import { ACCOUNT_CLOSED_COPY, AccountClosedView } from "./AccountClosedScreen";
import {
  ACCOUNT_PAUSED_HEADING,
  ACCOUNT_PAUSED_LINE,
  AccountOnPauseView,
  PauseBars,
} from "./AccountOnPauseScreen";

/**
 * 28b - an account paused while the child is using it.
 *
 * "The lesson the child was on stays visible but goes quiet behind a soft
 * scrim, and a calm card explains in two lines ... After they tap Okay it
 * settles into the shared Account On Pause state." Until this existed the step
 * was skipped: `client.ts` cleared the session and left the page on the first
 * 401, so the lesson vanished mid-sentence.
 *
 * Mounted once, in the student layout, so it covers every student screen and
 * not only the player - a pause is the same news on Home as mid-read. It is the
 * host `client.ts` checks for; see `accountPause.ts` for what happens where
 * there is none.
 *
 * THE SESSION IS CLEARED ON "OKAY", NOT ON THE 401. Clearing it flips every
 * screen's `useHasSession`, and a signed-out render is the sample walkthrough -
 * the lesson behind the scrim would have turned into someone else's. The token
 * is already refused by the server, so keeping it a moment longer exposes
 * nothing, and any further 401 meets the latch in `client.ts`.
 *
 * MODAL, AND IT DOES NOT DISMISS. No Escape, no tap on the scrim: there is
 * nothing behind it the child can go back to. Radix keeps focus in the card and
 * hides the page from assistive tech, which is what "goes quiet" means for a
 * child on a keyboard or a screen reader.
 *
 * THE CARD'S GLYPH IS 28b's PAUSE BARS (D64, 6 Oct): "The glyph is the pause
 * bars, not the brand mark. Our mark does not appear on a screen that is
 * telling someone their access has been interrupted." It was the Nevo icon,
 * borrowed from the `Account On Pause` frame while 28b's slot was empty.
 *
 * A CLOSED ACCOUNT IS 28d, STRAIGHT AWAY (D116). It shared this card, saying
 * closed, until 28d drew the closed state as a screen of its own - terminal,
 * nothing for the child to do, "a shared system state is drawn once and
 * reused". No frame draws a closed card over a lesson, and an "Okay" that
 * leads to a screen with nothing to do is a button that does nothing, so the
 * screen covers the page at once: no card, nothing about a pause or about
 * progress (product, 7 Oct). Its session is cleared as it does: nothing on 28d
 * can use it, the page beneath is already covered and hidden from assistive
 * tech, and its one line - "Someone else using this device?", to the picker by
 * the same full page load - must not find a role cookie the proxy would send
 * back to the student app.
 *
 * ON /me TOO (plan, wave 2, item 9): /me's signed-in layout holds one, so a
 * pause or a closure is shown on any /me page where the learner is. Its words
 * are the Individual Learner frames': 28b's card and the screen it settles
 * into route the question to us, its way back is /me's sign-in, and a closed
 * account is 28d in /me's words, whose way out is a new account.
 */
/**
 * Where "Back to sign in" goes, by a full page load (D52): the pause is sticky
 * for this page, and the next sign-in must start on a fresh one. On the
 * school's route that is the picker, for the next child to pick up the tablet.
 */
const SIGN_IN_DOOR = { school: "/auth/login", me: ME_SIGN_IN } as const;

export function AccountPauseHost() {
  const route = useLearnerRoute();
  useEffect(() => registerPauseHost(), []);
  const hold = useSyncExternalStore(onAccountPause, accountHold, () => null);
  const [settled, setSettled] = useState(false);
  const closed = hold === "closed";

  useEffect(() => {
    if (closed) clearSession();
  }, [closed]);

  if (!hold) return null;

  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        {closed || settled ? (
          <DialogPrimitive.Content
            data-nevo-console="student"
            aria-describedby={undefined}
            onEscapeKeyDown={(e) => e.preventDefault()}
            onInteractOutside={(e) => e.preventDefault()}
            className="fixed inset-0 z-50 overflow-y-auto bg-nevo-cream outline-none"
          >
            <DialogPrimitive.Title className="sr-only">
              {closed ? ACCOUNT_CLOSED_COPY.heading : ACCOUNT_PAUSED_HEADING}
            </DialogPrimitive.Title>
            {closed ? (
              route === "me" ? (
                <AccountClosedView route="me" />
              ) : (
                <AccountClosedView toPicker={{ href: SIGN_IN_DOOR.school }} />
              )
            ) : (
              <AccountOnPauseView route={route} back={{ href: SIGN_IN_DOOR[route] }} />
            )}
          </DialogPrimitive.Content>
        ) : (
          <>
            {/* 28b: the lesson behind is faded and a touch desaturated
                (opacity 0.55, saturate 0.9) before the scrim - a cream wash
                at 45% over a cream page is that fade. */}
            <div
              aria-hidden
              data-pause-fade
              className="fixed inset-0 z-50 bg-nevo-cream/45 backdrop-saturate-90 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
            />
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-nevo-near-black/40 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300" />
            <DialogPrimitive.Content
              data-nevo-console="student"
              // With its line held (on /me) the card has nothing to be
              // described by, and says so rather than point at nothing.
              {...(ACCOUNT_PAUSED_LINE[route] ? {} : { "aria-describedby": undefined })}
              onEscapeKeyDown={(e) => e.preventDefault()}
              onInteractOutside={(e) => e.preventDefault()}
              className="fixed top-1/2 left-1/2 z-50 flex w-[295px] max-w-[calc(100%-48px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-2xl bg-nevo-cream-elevated px-[30px] py-9 text-center text-nevo-near-black shadow-[0_8px_32px_rgba(0,0,0,0.16)] outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-98 motion-safe:slide-in-from-bottom-[10px] motion-safe:duration-[380ms] sm:w-[388px] sm:px-10 sm:py-11"
            >
              <span className="mb-5 flex size-[52px] items-center justify-center rounded-full bg-nevo-violet/22 text-nevo-navy sm:mb-6 sm:size-[58px]">
                <PauseBars className="size-[26px]" />
              </span>
              <DialogPrimitive.Title className="text-xl leading-[1.3] font-semibold tracking-[-0.01em] sm:text-[23px]">
                {ACCOUNT_PAUSED_HEADING}
              </DialogPrimitive.Title>
              {ACCOUNT_PAUSED_LINE[route] && (
                <DialogPrimitive.Description className="mt-3 text-[15px] leading-[1.55] text-nevo-near-black/68 sm:mt-3.5 sm:text-base">
                  {ACCOUNT_PAUSED_LINE[route]}
                </DialogPrimitive.Description>
              )}
              {route === "me" && ACCOUNT_PAUSED_LINE.me ? (
                <MeSupportAddress className="mt-1.5 text-[15px] sm:text-base" />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  clearSession();
                  setSettled(true);
                }}
                className="mt-[26px] h-[52px] w-full cursor-pointer rounded-[10px] bg-nevo-navy text-base font-semibold text-nevo-cream transition-[filter] hover:brightness-108 sm:mt-[30px] sm:h-[54px]"
              >
                Okay
              </button>
            </DialogPrimitive.Content>
          </>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
