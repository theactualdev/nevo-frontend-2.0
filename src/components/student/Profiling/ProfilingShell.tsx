"use client";

import Image from "next/image";
import { useContext, type ReactNode } from "react";
import { QuestMap, QuestSegments } from "./QuestMap";

/**
 * Shared shell for every baseline-profiling screen (SCRUM-104): the wordmark
 * top-left with the quest map centred (stacked on mobile), the screen's content
 * below. No back navigation, no skip, no exit - the flow is a straight line by
 * design. The map has as many segments as the run has modules (`QuestSegments`).
 *
 * On a desktop the run's frames draw the corner and edges larger: padding 40,
 * the wordmark's row 26 down with its letters 19 tall, and the bar 26 above a
 * 44 row, 70 in all (the tablet's are 32, 24, 18 and 68). They are `lg:`, as
 * 07's and Word Conflict's desktop sizes are, so the school's run, drawn in
 * the tablet frame on a desktop (D207), keeps the tablet's; /me's run, on its
 * own canvas, draws the desktop's.
 *
 * THE BAR'S 44 IS ITS ROW, NOT ITS WHOLE HEIGHT (the Hub, 10 Dec). The
 * frames' `min-height: 44px` sits inside their padding, so a tablet's bar is
 * 24 + 44 = 68; Tailwind's border-box put the 24 inside the 44, and it drew
 * 56. Hence 68 under `sm:`, as 70 under `lg:`.
 */
export function ProfilingShell({
  filled,
  active,
  children,
}: {
  filled: number;
  active: number;
  children: ReactNode;
}) {
  const segments = useContext(QuestSegments);
  return (
    <div className="flex min-h-[100dvh] flex-col bg-nevo-cream text-nevo-near-black">
      <div className="relative flex shrink-0 flex-col items-center gap-4 px-5 pt-4 sm:min-h-[68px] sm:flex-row sm:justify-center sm:gap-0 sm:px-8 sm:pt-6 lg:min-h-[70px] lg:px-10 lg:pt-[26px]">
        {/* The file carries a clear edge, 336 by 108 of 344 by 116, so the
            frames' letters - 16 tall on a phone, 18 on a tablet, 19 on a
            desktop - take a 17.2, 19.3 and 20.4 image, as on 07. */}
        <Image
          src="/brand/nevo-wordmark.png"
          alt="Nevo"
          width={344}
          height={116}
          priority
          className="h-[17.2px] w-auto self-start sm:absolute sm:top-6 sm:left-8 sm:h-[19.3px] lg:top-[26px] lg:left-10 lg:h-[20.4px]"
        />
        {segments !== null && segments > 0 && (
          <QuestMap segments={segments} filled={filled} active={active} />
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center px-5 py-5 sm:px-8 sm:py-8 lg:px-10 lg:py-10">
        {children}
      </div>
    </div>
  );
}

/** The bubble row's widths the run's frames draw, as literal classes. */
const BUBBLE_CAP = {
  420: "max-w-[420px]",
  440: "max-w-[440px]",
  460: "max-w-[460px]",
} as const;

/**
 * The Nevo face + speech-bubble instruction row used inside the modules.
 *
 * `phoneText` is for the few instructions a frame words differently on a
 * phone, where the layout stacks and "side" stops describing what is on screen.
 *
 * `cap` is the row's width as its board's frame holds it: 420 on most, 440 on
 * Dot Comparison (3B), 460 on Word Conflict (2C) (the Hub, 10 Dec).
 */
export function AvatarBubble({
  text,
  phoneText,
  cap = 420,
}: {
  text: string;
  phoneText?: string;
  cap?: keyof typeof BUBBLE_CAP;
}) {
  return (
    <div className={`flex ${BUBBLE_CAP[cap]} items-center gap-3`}>
      <svg viewBox="0 0 44 44" className="size-10 shrink-0 sm:size-11" aria-hidden>
        <circle cx="22" cy="22" r="22" fill="#3b3f6e" />
        <circle cx="16" cy="19" r="2.4" fill="#f7f1e6" />
        <circle cx="28" cy="19" r="2.4" fill="#f7f1e6" />
        <path
          d="M16 27 Q22 32 28 27"
          fill="none"
          stroke="#f7f1e6"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <div
        role="status"
        className="rounded-[12px] border border-nevo-navy/15 bg-nevo-cream-elevated px-[15px] py-[11px] text-[15px] leading-[1.4] font-medium text-pretty text-nevo-near-black sm:text-base"
      >
        {phoneText ? (
          <>
            <span className="sm:hidden">{phoneText}</span>
            <span className="hidden sm:inline">{text}</span>
          </>
        ) : (
          text
        )}
      </div>
    </div>
  );
}
