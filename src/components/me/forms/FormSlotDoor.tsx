import type { CSSProperties } from "react";
import Image from "next/image";
import type { FormSlotScreen } from "./FormSlot";
import "./formSlot.css";

/**
 * THE FORM SLOT'S DOOR, on the registration pattern (design 32422c1, 9 Dec:
 * waitlist/README.md, "The screen is built on the registration pattern" and
 * "Motion"; `Nevo Form Slot Frame`). Both screens, both states: the Nevo
 * lockup centred at the top, the content at the frame's fraction of the
 * height under it, one column held to 820 and centred at any width, on the
 * page's own cream.
 *
 * The space above the lockup is 31.5% of the screen on a phone, 33% from
 * 768 and 27.5% from 1280, and gives way first when the content is taller
 * than the screen - the keyboard on a phone - before the page scrolls, as
 * the frame's fixed-height composition does. The content starts 20 / 40 /
 * 32 / 36 under the lockup (phone / 768 / 1280 / 1536), padded 32 / 64 / 80
 * at the sides.
 */
export function FormSlotDoor({
  children,
  celebrate = false,
  still = false,
}: {
  children: React.ReactNode;
  /** The sent state's celebration, where the switch lets it (`FORM_SLOT_CELEBRATES`). */
  celebrate?: boolean;
  /** The learner has seen the arrival (back from board 28): the lockup and the form land at rest. */
  still?: boolean;
}) {
  return (
    <div
      data-form-slot-door=""
      data-form-slot-still={still ? "" : undefined}
      className="relative flex h-[100dvh] flex-col items-center overflow-y-auto"
    >
      {celebrate ? <FormSlotCelebration /> : null}
      <div aria-hidden="true" className="h-[31.5dvh] min-h-0 w-full shrink md:h-[33dvh] xl:h-[27.5dvh]" />
      <header className="form-slot-rise flex w-full flex-none justify-center">
        <FormSlotLockup />
      </header>
      <main className="flex w-full flex-none flex-col items-center px-8 pt-5 pb-5 md:px-16 md:pt-10 xl:px-20 xl:pt-8 2xl:pt-9">
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">{children}</div>
      </main>
    </div>
  );
}

/**
 * `Nevo Lockup` at rest, smaller than registration's because a waitlist is a
 * door rather than where the brand introduces itself: icon 46 on a phone, 58
 * from 768, 62 from 1280. The brand's own proportions, worked at each size as
 * the lockup works them - the gap 0.3488 of the icon, the wordmark 0.6353 of
 * it tall and 0.2412 of it down, 335/108 as wide as it is tall - and the
 * frame's own assets cropped from their 1080 squares at the same points
 * (`MeLockup`, which draws registration's 72 / 96).
 */
function FormSlotLockup() {
  return (
    <div className="flex flex-none items-start gap-4 md:gap-5 xl:gap-[22px]">
      <svg
        aria-hidden="true"
        viewBox="0 0 176 175"
        className="block size-[46px] flex-none md:size-[58px] xl:size-[62px]"
      >
        <image href="/brand/logo-icon-purple.png" x="-452" y="-475" width="1080" height="1080" />
      </svg>
      <div className="relative mt-[11px] h-[29px] w-[90px] flex-none overflow-hidden md:mt-3.5 md:h-[37px] md:w-[115px] xl:mt-[15px] xl:h-[39px] xl:w-[121px]">
        <Image
          src="/brand/logo-wordmark-purple.png"
          alt="Nevo"
          width={390}
          height={390}
          priority
          className="absolute -top-[140px] -left-[105px] size-[290px] max-w-none md:-top-[179px] md:-left-[134px] md:size-[370px] xl:-top-[189px] xl:-left-[142px] xl:size-[390px]"
        />
      </div>
    </div>
  );
}

/**
 * The form's beats after its lines, as the frame times them: the first field
 * at 720 and each further one 110 after, then the button and the line
 * beneath at 110 and 320 past the fields (720 + fields x 110). The heading's
 * 200 and the lines' 420 and 500 are `FormSlot`'s heading and line styles'.
 * Written out so Tailwind sees every one.
 */
const FIELD_BEATS = ["[animation-delay:720ms]", "[animation-delay:830ms]", "[animation-delay:940ms]"];
const BUTTON_BEATS: Record<number, string> = { 2: "[animation-delay:1050ms]", 3: "[animation-delay:1160ms]" };
const FOOT_BEATS: Record<number, string> = { 2: "[animation-delay:1260ms]", 3: "[animation-delay:1370ms]" };

export function formSlotBeats(fields: number) {
  return {
    fields: FIELD_BEATS.slice(0, fields),
    button: BUTTON_BEATS[fields],
    foot: FOOT_BEATS[fields],
  };
}

/**
 * THE CELEBRATION, built and switched off. The frame fires it with the
 * check; both architecture documents name confetti outright as a reward
 * mechanic (rule 8: shared, "What this obliges us to build"; frontend,
 * "Module chunking"), and the enquiry is inside /me, so where it plays -
 * the waitlist only, or nowhere - is Lydia's (M44). Her answer is this
 * switch.
 */
export const FORM_SLOT_CELEBRATES: Record<FormSlotScreen, boolean> = {
  waitlist: false,
  enquiry: false,
};

export interface BurstPiece {
  side: "left" | "right";
  /** The throw, as a share of the reach (the screen's width x 0.62, capped at 560). */
  x: number;
  y: number;
  degrees: number;
  rotate: number;
  /** When it leaves, in ms. */
  delay: number;
  width: number;
  height: number;
  colour: string;
}

/**
 * The frame's throw, piece for piece: its seed and its draws, in its order.
 * Twenty from just outside each edge, fired inward and up between 20 and 72
 * degrees, each reaching 58 to 100% of the reach; slips 3.5 x 12 and dots
 * 6 x 6 in navy, Soft Violet and Violet Light only; each leaving between 700
 * and 860ms.
 */
function throwPieces(): BurstPiece[] {
  let seed = 20261209;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const colours = ["#3b3f6e", "#9a9ccb", "#c7c9e5"];
  const pieces: BurstPiece[] = [];
  for (const side of ["left", "right"] as const) {
    const inward = side === "left" ? 1 : -1;
    for (let i = 0; i < 20; i++) {
      const degrees = 20 + (i / 19) * 52 + (rnd() * 8 - 4);
      const radians = (degrees * Math.PI) / 180;
      const reach = 0.58 + rnd() * 0.42;
      const slip = rnd() > 0.42;
      const colour = colours[Math.floor(rnd() * colours.length)];
      const rotate = Math.round(rnd() * 520 - 260);
      const delay = 700 + Math.round(rnd() * 160);
      pieces.push({
        side,
        x: Math.cos(radians) * reach * inward,
        y: -Math.sin(radians) * reach,
        degrees,
        rotate,
        delay,
        width: slip ? 3.5 : 6,
        height: slip ? 12 : 6,
        colour,
      });
    }
  }
  return pieces;
}

export const BURST: readonly BurstPiece[] = throwPieces();

const REACH = "min(62vw, 560px)";

/** Over everything, under nobody's finger, and gone by about two and a quarter seconds. */
export function FormSlotCelebration() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] overflow-hidden">
      {BURST.map((p, i) => (
        <span
          key={i}
          className="form-slot-burst absolute rounded-full"
          style={
            {
              "--x": `calc(${REACH} * ${p.x.toFixed(4)})`,
              "--y": `calc(${REACH} * ${p.y.toFixed(4)})`,
              "--r": `${p.rotate}deg`,
              animationDelay: `${p.delay}ms`,
              top: "63%",
              [p.side]: "-8px",
              width: `${p.width}px`,
              height: `${p.height}px`,
              background: p.colour,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
