"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/shared/Button";

/**
 * NEVO FORM SLOT FRAME: the one component design draws both of /me's forms
 * that talk to a person in - 59 Waitlist (screen "waitlist") and 60 Enquiry
 * (screen "enquiry"). What the two draw alike lives here, so the two screens
 * cannot drift apart; each form keeps its own words and fields.
 *
 * Inks at the 6 Dec contrast floor (Lydia; design HANDOVER-2026-12-06.md
 * section 4), as the frame draws them: lines near-black 0.74, the foot 0.68.
 */
export const FORM_SLOT_HEAD =
  "text-[23px] font-semibold tracking-[-0.014em] text-nevo-near-black outline-none md:text-[27px]";

export const FORM_SLOT_LINE =
  "mt-3 max-w-[420px] text-[15px] leading-[1.62] text-pretty text-nevo-near-black/74 md:text-base";

export const FORM_SLOT_FOOT = "mt-4 max-w-[420px] text-sm leading-[1.6] text-nevo-near-black/68";

/** The house's shape of an address, as every sign-in and invite form has it. */
export const FORM_SLOT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sent, as the frame draws it for both screens: the navy circle with a cream
 * check, the heading, one line, and a ghost Back. Focus moves to the heading
 * when it appears, so a screen reader hears that the form went.
 */
export function FormSlotSent({
  heading,
  line,
  onBack,
}: {
  heading: string;
  line: string;
  onBack: () => void;
}) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    head.current?.focus();
  }, []);

  return (
    <>
      <span className="mb-6 flex size-14 flex-none items-center justify-center rounded-full bg-nevo-navy motion-safe:animate-nevo-pop">
        <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none">
          <path
            d="M5 12.5l4.2 4.2L19 7"
            className="stroke-nevo-cream"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <h1 ref={head} tabIndex={-1} className={FORM_SLOT_HEAD}>
        {heading}
      </h1>
      <p className={FORM_SLOT_LINE}>{line}</p>
      <Button
        type="button"
        variant="ghost"
        size="md"
        className="mt-5 px-5 text-[15px] font-medium"
        onClick={onBack}
      >
        Back
      </Button>
    </>
  );
}
