"use client";

import Image from "next/image";
import { useDoorCentre } from "./useDoorCentre";

/**
 * The pen's route (`Nevo Lockup`), in the icon's own 176 x 175 box: design
 * read the artwork's alpha row by row and took the stroke centres from it.
 * The order a hand writes an N - the bottom-left blob, up the left stroke,
 * round the top-left loop, down the diagonal on the slant, round the
 * bottom-right loop, up the right stroke into the top-right blob - as one
 * continuous stroke, so the revealing edge sits across the stroke and the
 * diagonal uncovers diagonally.
 */
export const ME_LOCKUP_PEN = [
  "M 23 146",
  "C 20 130 17 114 17 94",
  "C 17 74 15 56 19 41",
  "C 22 24 32 11 47 11",
  "C 64 11 74 25 73 41",
  "C 73 52 74 59 77 67",
  "C 82 82 89 97 101 110",
  "C 106 129 109 148 126 158",
  "C 144 167 162 152 160 131",
  "C 158 116 152 108 150 100",
  "C 149 80 150 60 151 46",
  "L 152 30",
].join(" ");

/** One write-on to a page (the splash's), so one mask id is enough. */
const PEN_MASK = "me-lockup-pen-mask";

/**
 * The write-on, as `Nevo Lockup` mode "write" times it:
 *  - the icon: three seconds on an ease that moves off quickly and settles;
 *  - the wordmark: nine tenths of a second from 3.2s, out of the gap and
 *    right into place, so it starts just before the icon lands.
 *  - ENDING WHOLE (Hub, 9 Dec): the 36 pen, copied exactly from the frame,
 *    leaves about 12% of the icon's ink unwritten - both blobs' rims and two
 *    wedges where the diagonal meets the strokes - so an unmasked copy of the
 *    icon, under the written one, fades in over the pen's last 300ms (2.7s to
 *    3s). The logo is whole by 3s, "rest" being the finished lockup in the
 *    frame's own words, and the write-on reads unchanged. The pen is not
 *    widened: a wider one uncovers the next strokes early.
 * Reduced motion - the system's or the in-app setting - lands the finished
 * lockup at once. The global rule only shortens durations, and these wait on
 * delays, so they are switched off here outright.
 */
const WRITE_CSS = `
@keyframes me-lockup-pen { to { stroke-dashoffset: 0; } }
@keyframes me-lockup-whole { to { opacity: 1; } }
@keyframes me-lockup-word {
  from { transform: translateX(calc(-100% - 3px)); }
  to { transform: translateX(0); }
}
.me-lockup-pen {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: me-lockup-pen 3s cubic-bezier(0.17, 0.86, 0.26, 1) forwards;
}
.me-lockup-whole { opacity: 0; animation: me-lockup-whole 0.3s linear 2.7s both; }
.me-lockup-word {
  transform: translateX(calc(-100% - 3px));
  animation: me-lockup-word 0.9s cubic-bezier(0.22, 0.8, 0.28, 1) 3.2s both;
}
@media (prefers-reduced-motion: reduce) {
  .me-lockup-pen { animation: none; stroke-dashoffset: 0; }
  .me-lockup-word { animation: none; transform: none; }
  .me-lockup-whole { animation: none; opacity: 1; }
}
html[data-reduced-motion="true"] .me-lockup-pen { animation: none; stroke-dashoffset: 0; }
html[data-reduced-motion="true"] .me-lockup-word { animation: none; transform: none; }
html[data-reduced-motion="true"] .me-lockup-whole { animation: none; opacity: 1; }
`;

/**
 * The lockup at each size, worked from the icon as `Nevo Lockup` works it
 * (`renderVals`): the gap round(icon x 0.3488); the wordmark round(icon x
 * 0.6353) high, round(that x 335/108) wide and round(icon x 0.2412) down; its
 * 1080 square scaled to that height and cropped at 392,523. Written out, so
 * Tailwind sees every class. `square` is the largest the wordmark is drawn,
 * for the image's own size.
 */
const LOCKUP_SIZES = {
  door: {
    lockup: "gap-[25px] md:gap-[33px]",
    icon: "size-[72px] md:size-[96px]",
    clip: "mt-[17px] h-[46px] w-[143px] md:mt-[23px] md:h-[61px] md:w-[189px]",
    word: "-top-[223px] -left-[167px] size-[460px] md:-top-[295px] md:-left-[221px] md:size-[610px]",
    square: 610,
  },
  "form-slot": {
    lockup: "gap-[16px] md:gap-[20px] xl:gap-[22px]",
    icon: "size-[46px] md:size-[58px] xl:size-[62px]",
    clip: "mt-[11px] h-[29px] w-[90px] md:mt-[14px] md:h-[37px] md:w-[115px] xl:mt-[15px] xl:h-[39px] xl:w-[121px]",
    word: "-top-[140px] -left-[105px] size-[290px] md:-top-[179px] md:-left-[134px] md:size-[370px] xl:-top-[189px] xl:-left-[142px] xl:size-[390px]",
    square: 390,
  },
} as const;

/**
 * THE LOCKUP THE SPLASH LEAVES BEHIND (`Individual Learner/Nevo Lockup`;
 * design f9c5a33, 4 Dec): the icon and the wordmark in the brand's own
 * proportions, measured off logo-combined-purple.png - the gap 0.3488 of the
 * icon's width, the wordmark 0.6353 of its height and 0.2412 of it below its
 * top. Both images are the frame's own assets (`public/brand`), cropped from
 * their 1080 squares as the frame crops them: the icon's glyph at 452,475 and
 * the wordmark's at 392,523.
 *
 * ONE LOCKUP, TWO SIZES (the Hub, 10 Dec), each worked from the icon as the
 * frame works it (`LOCKUP_SIZES`):
 *  - "door", the default: `Nevo Registration Frame` and `Nevo Login Frame`,
 *    icon 72 on a phone, 96 from 768 - the splash, Sign in and sign-up;
 *  - "form-slot": `Nevo Form Slot Frame` (design 32422c1), icon 46, 58 from
 *    768, 62 from 1280 - smaller because the waitlist and the enquiry are a
 *    door rather than where the brand introduces itself.
 *
 * "rest" is the finished lockup (Sign in, sign-up). "write" is the splash's:
 * the icon revealed along the pen's route through a mask - the mask's stroke
 * is white because in a mask white means "show this pixel", a colour nobody
 * sees (handover, 6 Dec: leave it) - and the wordmark out from behind it.
 */
export function MeLockup({
  mode = "rest",
  size = "door",
}: {
  mode?: "rest" | "write";
  size?: keyof typeof LOCKUP_SIZES;
}) {
  const writing = mode === "write";
  const at = LOCKUP_SIZES[size];
  const wordmark = (
    <Image
      src="/brand/logo-wordmark-purple.png"
      alt="Nevo"
      width={at.square}
      height={at.square}
      priority
      className={`absolute max-w-none ${at.word}`}
    />
  );
  return (
    <div className={`flex flex-none items-start ${at.lockup}`}>
      {writing ? <style>{WRITE_CSS}</style> : null}
      <svg aria-hidden="true" viewBox="0 0 176 175" className={`block flex-none ${at.icon}`}>
        {writing ? (
          <defs>
            <mask id={PEN_MASK} maskUnits="userSpaceOnUse" x="-24" y="-24" width="224" height="223">
              <path
                className="me-lockup-pen"
                d={ME_LOCKUP_PEN}
                pathLength={1}
                fill="none"
                stroke="#ffffff"
                strokeWidth={36}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </mask>
          </defs>
        ) : null}
        {writing ? (
          // The whole icon, under the written one, in by 3s (see WRITE_CSS).
          <image
            className="me-lockup-whole"
            href="/brand/logo-icon-purple.png"
            x="-452"
            y="-475"
            width="1080"
            height="1080"
          />
        ) : null}
        <image
          href="/brand/logo-icon-purple.png"
          x="-452"
          y="-475"
          width="1080"
          height="1080"
          mask={writing ? `url(#${PEN_MASK})` : undefined}
        />
      </svg>
      <div className={`relative flex-none overflow-hidden ${at.clip}`}>
        {/* The write-on moves the wordmark in a box of its own; at rest it sits in the crop. */}
        {writing ? <div className="me-lockup-word relative size-full">{wordmark}</div> : wordmark}
      </div>
    </div>
  );
}

/**
 * How far below the lockup each door's body starts, phone / 768 / 1280 /
 * 1600 (`lockGap` in each frame): sign-up's 18 / 44 / 34 / 40
 * (`Nevo Registration Frame`) and Sign in's 30 / 44 / 34 / 40
 * (`Nevo Login Frame`). The wide step sits at Tailwind's 1536.
 */
const LOCK_GAP = {
  "sign-up": "pt-[18px] md:pt-11 xl:pt-[34px] 2xl:pt-10",
  "sign-in": "pt-[30px] md:pt-11 xl:pt-[34px] 2xl:pt-10",
} as const;

/**
 * A /ME DOOR ON THE LOCKUP (`Nevo Registration Frame` and `Nevo Login Frame`,
 * redrawn 4 Dec on the splash's lockup): the lockup, then the body
 * `LOCK_GAP` below it, one column capped at 820 on cream. No letterbox.
 *
 * ON A PHONE THE LOCKUP AND THE BODY ARE CENTRED TOP TO BOTTOM, which is not
 * the frames (Olayinka and Lydia, 11 Dec; `useDoorCentre`): they start the
 * lockup 34% down, which left Sign in 276 above the lockup and 33 under its
 * last line on a 375 x 812 phone. Once the person starts, the lockup holds
 * its place while a failure, an under-18's guardian group or the working
 * ring comes and goes under it. From 768 it is the frames' 35.5% of the
 * screen, 30% from 1280, as the splash draws it there.
 *
 * The space above the lockup gives way first when the body is taller than
 * the screen - an under-18's guardian group, a failure, the keyboard on a
 * phone - and only then does the page scroll, as the frame's fixed-height
 * composition does.
 */
export function MeLockupDoor({
  children,
  door = "sign-up",
}: {
  children: React.ReactNode;
  door?: keyof typeof LOCK_GAP;
}) {
  // 30: the body's 20 of padding, and the 10 its closing link's tap target leaves under the line.
  const centre = useDoorCentre({ md: "md:h-[35.5dvh] xl:h-[30dvh]", phone: "flex-[1_1_30px]" });
  return (
    <div {...centre.door} className="flex h-[100dvh] flex-col items-center overflow-y-auto">
      <div {...centre.above} />
      <MeLockup />
      <main className={`flex w-full flex-none justify-center px-8 pb-5 md:px-16 xl:px-20 ${LOCK_GAP[door]}`}>
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">
          {children}
        </div>
      </main>
      <div {...centre.below} />
    </div>
  );
}
