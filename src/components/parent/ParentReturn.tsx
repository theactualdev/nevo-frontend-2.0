"use client";

import Image from "next/image";
import { useState } from "react";
import { longDate } from "@/lib/dates";
import type { ParentInvitation } from "@/lib/api/parent";
import { AccountSetup, ParentShell, sentenceCase } from "./ParentConsent";
import { CONFIRM_ONCE_MORE, isHeld } from "./childHeld";

/**
 * A CONSENT LINK OPENED AGAIN, AFTER CONSENT (L32, L101; S36 live at backend
 * 90772ae, 30 Nov).
 *
 * The server's `parentAccountReady` now means what it says - the parent can
 * sign in today (active, not deactivated) - so the link can tell a parent who
 * pressed "Maybe later" from one who set up:
 *
 *  - not ready -> D01e's return state, "Welcome back", with the setup offer.
 *    For ANY such parent, held child or not (Lydia, 28 Nov, L101: "nothing
 *    in D01e's copy is only true of a held child").
 *  - ready -> D01h, "You've already given consent for this", with the route
 *    to the data page.
 *
 * "NOT NOW" RECORDS NOTHING (Lydia's condition on L101: "Not now must leave
 * the link able to offer setup again the next time the parent opens it, every
 * time, with no limit"). It sends no request and stores nothing; it goes on to
 * the data page the link otherwise shows, and the next open offers setup
 * again. D01e wires "Not now" to sign-in, which refuses an account that was
 * never set up - so it goes where the link would have gone instead (raised).
 */

const PRIMARY =
  "flex h-[54px] w-full cursor-pointer items-center justify-center rounded-[10px] bg-nevo-navy px-5 text-[16px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110";
const TEXT_BTN =
  "flex h-11 w-full cursor-pointer items-center justify-center text-[15px] font-semibold text-nevo-navy";

/** D01e, "Left and came back through the same link". */
export function ParentReturnOffer({
  token,
  child,
  contact,
  ageCheck,
  onNotNow,
}: {
  token: string;
  /** The child's first name, or the server's "your child" where it sends none (R9). */
  child: string;
  /** The contact the school entered, where the code goes. */
  contact: string;
  /** Absent where the server didn't say (R9's 410): then nothing is held on screen. */
  ageCheck?: ParentInvitation["ageCheck"];
  /**
   * On to what the link shows a decided parent. Nothing is recorded. Absent
   * on a dead link (R9), which has nowhere on to go: then there is no "Not
   * now", and setup's "Maybe later" comes back here.
   */
  onNotNow?: () => void;
}) {
  const [settingUp, setSettingUp] = useState(false);
  const childLead = sentenceCase(child);
  /*
   * A held child: Lydia's words (SCRUM-321), not the frame's "isn't learning
   * just yet / getting her class ready" - the server has no such state, and
   * what's left is the parent's confirmation, from the account this screen
   * now offers.
   */
  const held = isHeld(ageCheck);

  return (
    <ParentShell>
      {/*
        * D01e's phone frame pins the two buttons and the footer line to the
        * foot of the screen (a flexible spacer, at least 16px, before them -
        * QA 1 Dec). The column fills the phone's height, less the shell's own
        * 28px above and below; on the desktop card it is an ordinary block.
        */}
      <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col md:block md:min-h-0">
      <div className="flex justify-center">
        <Image
          src="/brand/nevo-wordmark.png"
          alt="Nevo"
          width={344}
          height={116}
          priority
          className="h-5 w-auto"
        />
      </div>

      {settingUp ? (
        <div className="flex flex-col items-center">
          <AccountSetup
            token={token}
            contact={contact}
            onSkip={onNotNow ?? (() => setSettingUp(false))}
          />
        </div>
      ) : (
        <>
          <div className="mt-[34px]">
            <h1 className="m-0 text-[24px] leading-[1.26] font-semibold tracking-[-0.012em] text-nevo-near-black">
              Welcome back.
            </h1>
            <p className="m-0 mt-[11px] text-[15px] leading-[1.6] text-pretty text-nevo-near-black/68">
              {childLead}&rsquo;s consent is recorded and safe. Whenever you&rsquo;re ready, you
              can set up your parent account &ndash; it only takes a minute.
            </p>
          </div>

          {held ? (
            <div className="mt-5 flex items-start gap-[11px] rounded-[10px] bg-nevo-violet/14 px-[15px] py-3.5">
              <span aria-hidden="true" className="mt-[7px] size-[7px] flex-none rounded-full bg-nevo-violet" />
              <div>
                {/* {" "}, not a bare space: SWC drops the space after an
                    expression in multi-line text with an entity in it, so
                    production read "Amaracan't" (swc-jsx-entity-space). */}
                <p className="m-0 text-[14.5px] font-semibold text-nevo-near-black">
                  {childLead}{" "}can&rsquo;t start yet.
                </p>
                <p className="m-0 mt-1 text-[13.5px] leading-[1.5] text-pretty text-nevo-near-black/72">
                  {CONFIRM_ONCE_MORE}
                </p>
              </div>
            </div>
          ) : null}

          <div aria-hidden className="min-h-4 flex-1 md:hidden" />
          <div className="flex flex-col gap-3 md:mt-8">
            <button type="button" className={PRIMARY} onClick={() => setSettingUp(true)}>
              Set up my account
            </button>
            {onNotNow ? (
              <button type="button" className={TEXT_BTN} onClick={onNotNow}>
                Not now
              </button>
            ) : null}
          </div>
          <p className="m-0 mt-3.5 text-center text-[12px] leading-[1.5] text-nevo-near-black/68">
            Any question is welcome &ndash; {child}&rsquo;s school can help.
          </p>
        </>
      )}
      </div>
    </ParentShell>
  );
}

/**
 * D01h, "Opening a consent link that has already been used" - for a parent
 * whose account is ready. A normal state, drawn as one: no error, no alarm,
 * no apology. The violet circle, not a tick ("consent is not an
 * achievement"), the date the record carries, and one route out.
 */
export function ConsentAlreadyGiven({
  decidedAt,
  onOpenData,
}: {
  /** When it was recorded: the read's `decidedAt`, or R9's `confirmedAt`. */
  decidedAt: string | null | undefined;
  /**
   * D01h's one route: the data page, where seeing and withdrawing live -
   * through the link, or through sign-in when the link is dead (R9).
   */
  onOpenData: () => void;
}) {
  // The date on the record, or no sentence at all - never "on ." (rule 5).
  const recorded = longDate(decidedAt ?? null);

  return (
    <main
      data-consent-already-given
      className="flex min-h-dvh flex-col bg-nevo-cream text-nevo-near-black"
    >
      <div className="flex-none px-6 pt-[26px] md:px-11 md:pt-8">
        <span className="relative block h-[17px] w-[52px] overflow-hidden md:h-5 md:w-[62px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo-wordmark-purple.png"
            alt="Nevo"
            className="absolute block h-[152px] w-[152px] max-w-none -translate-x-[55px] -translate-y-[74px] md:h-[181px] md:w-[181px] md:-translate-x-[66px] md:-translate-y-[88px]"
          />
        </span>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-6 pt-5 pb-10 md:px-11 md:pt-6 md:pb-12">
        <div className="mx-auto flex w-full max-w-[327px] flex-col items-center text-center md:max-w-[520px]">
          <span className="flex size-[66px] flex-none items-center justify-center rounded-full bg-nevo-violet/22 text-nevo-navy md:size-[76px]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="size-[30px] md:size-[34px]"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M9 12.5l2 2 4-4.5" />
            </svg>
          </span>
          <h1 className="m-0 mt-[22px] text-[23px] leading-[1.3] font-semibold tracking-[-0.012em] text-pretty text-nevo-near-black md:text-[30px]">
            You&rsquo;ve already given consent for this.
          </h1>
          {recorded ? (
            <p className="m-0 mt-3 text-[15.5px] leading-[1.6] text-pretty text-nevo-near-black/70 md:text-[17px]">
              It was recorded on {recorded}.
            </p>
          ) : null}
          <p className="m-0 mt-3 text-[15.5px] leading-[1.6] text-pretty text-nevo-near-black/70 md:text-[17px]">
            You can see what Nevo holds, or change your mind, from your data page.
          </p>
          <button
            type="button"
            onClick={onOpenData}
            className="mt-7 flex h-14 w-full cursor-pointer items-center justify-center rounded-[12px] bg-nevo-navy text-[16px] font-semibold text-nevo-cream transition-[filter] hover:brightness-110 md:h-[54px]"
          >
            Go to your data page
          </button>
        </div>
      </div>
    </main>
  );
}
