"use client";

import { useState } from "react";
import { useAuth } from "@/hooks";
import { AdminSignOutModal } from "./AdminSignOutModal";

/**
 * BELOW 768, THE ADMIN CONSOLE SAYS PLAINLY THAT IT ISN'T SUPPORTED (Lydia,
 * 16 Nov, SCRUM-347): "Admin's minimum is 768; below that it says plainly that
 * it isn't supported."
 *
 * Built to design's D31 "Below Minimum Width" (Lydia, 28 Nov, L30: the
 * not-supported wording "already exists and is written in D31"). One drawing
 * for EVERY admin route, never a per-page variant, and it replaces the console
 * rather than sitting over it - no rail, because the rail is what doesn't fit.
 *
 * No route to Home, because Home isn't available at this width either. Sign
 * out is D31's one control: "the one genuine action left to someone who opened
 * the console on a borrowed or shared phone". It opens the console's own
 * confirm (`AdminSignOutModal`), as every sign-out here does. With nobody
 * signed in (onboarding before its sign-up step) there is nothing to end, so
 * it isn't drawn - a control that does nothing is worse than none, which is
 * D31's own reason for leaving Home out.
 *
 * The admin console has no phone frame, so this is the only screen below 768.
 * There is no parent equivalent: the parent screens are drawn at phone widths.
 */
export const TOO_NARROW_HEADING = "The admin console needs a bigger screen";
export const TOO_NARROW_BODY = "Open Nevo on a tablet or a computer to manage your school.";

export function TooNarrow() {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div
      data-admin-too-narrow
      className="flex min-h-dvh flex-col bg-nevo-cream md:hidden"
    >
      <div className="flex-none px-6 pt-[26px]">
        <span className="relative block h-[17px] w-[52px] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo-wordmark-purple.png"
            alt="Nevo"
            className="absolute block h-[152px] w-[152px] max-w-none -translate-x-[55px] -translate-y-[74px]"
          />
        </span>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-6 pt-5 pb-10">
        <div className="mx-auto flex w-full max-w-[327px] flex-col items-center text-center">
          <span className="flex size-[66px] flex-none items-center justify-center rounded-full bg-nevo-violet/22 text-nevo-navy">
            <svg
              width="30"
              height="30"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="2" y="4" width="20" height="13" rx="2" />
              <path d="M8 21h8" />
              <path d="M12 17v4" />
            </svg>
          </span>
          <h1 className="mt-[22px] text-[23px] leading-[1.3] font-semibold tracking-[-0.012em] text-pretty text-nevo-near-black">
            {TOO_NARROW_HEADING}
          </h1>
          <p className="mt-3 text-[15.5px] leading-[1.6] text-pretty text-nevo-near-black/70">
            {TOO_NARROW_BODY}
          </p>
          {auth.user ? (
            <button
              type="button"
              onClick={() => setSigningOut(true)}
              className="mt-7 h-12 cursor-pointer rounded-[10px] border-[1.5px] border-nevo-navy/30 bg-transparent px-[22px] text-[15px] font-semibold text-nevo-navy"
            >
              Sign out
            </button>
          ) : null}
        </div>
      </div>

      {signingOut ? <AdminSignOutModal onStay={() => setSigningOut(false)} /> : null}
    </div>
  );
}
