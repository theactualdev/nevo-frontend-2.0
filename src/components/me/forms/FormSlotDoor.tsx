"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { MeLockup } from "@/components/me/account/MeLockupDoor";
import { cn } from "@/lib/utils";
import type { FormSlotScreen } from "./FormSlot";
import "./formSlot.css";

/**
 * THE FORM SLOT'S DOOR, on the registration pattern (design 32422c1, 9 Dec:
 * waitlist/README.md, "The screen is built on the registration pattern" and
 * "Motion"; `Nevo Form Slot Frame`). Both screens, both states: the Nevo
 * lockup centred at the top, the content under it, one column held to 820
 * and centred at any width, on the page's own cream.
 *
 * ON A PHONE THE LOCKUP AND THE CONTENT ARE CENTRED TOP TO BOTTOM, which is
 * not the frame. The frame starts the lockup 31.5% down the screen, and the
 * waitlist's form is tall enough that this left 256 above the lockup and 78
 * under the last line on a 375 x 812 phone, and 165 and 20 in the 664 that
 * Safari leaves an iPhone (Olayinka, 11 Dec: "not perfectly centered"). Two
 * spaces share what the content leaves, the one above starting 20 taller:
 * the content ends in the frame's 20 of padding, so this puts the lockup's
 * top and the last line's foot the same distance from the screen's edges.
 * Both give way first when the content is taller than the screen - the
 * keyboard on a phone - before the page scrolls. From 768 the space above is
 * the frame's, 33% of the screen and 27.5% from 1280, giving way the same
 * way, with none below.
 *
 * THE LOCKUP HOLDS ITS PLACE WHEN THE SENT STATE REPLACES THE FORM (`hold`).
 * The sent state is shorter, and centring it again would drop the lockup by
 * about a hundred as the confirmation arrives. The space above is read while
 * the form is up, and the sent state keeps it, set before it is painted.
 *
 * The content starts 20 / 40 / 32 / 36 under the lockup (phone / 768 / 1280
 * / 1536), padded 32 / 64 / 80 at the sides.
 *
 * The lockup is /me's one (`MeLockup`), at the form slot's size: icon 46,
 * 58 from 768, 62 from 1280 - smaller than registration's because a waitlist
 * is a door rather than where the brand introduces itself.
 */
export function FormSlotDoor({
  children,
  celebrate = false,
  still = false,
  hold = false,
}: {
  children: React.ReactNode;
  /** The sent state's celebration, where the switch lets it (`FORM_SLOT_CELEBRATES`). */
  celebrate?: boolean;
  /** The learner has seen the arrival (back from board 28): the lockup and the form land at rest. */
  still?: boolean;
  /** The sent state: on a phone the lockup stays where the form put it. */
  hold?: boolean;
}) {
  const above = useRef<HTMLDivElement>(null);
  /** The space above the lockup as the form last left it; null until read. */
  const formAbove = useRef<number | null>(null);
  const [held, setHeld] = useState<number | null>(null);

  // Read while the form is up: once, and again whenever that space changes
  // size (a turned phone, the browser's bars), so the reading is the form's
  // last one when the sent state comes.
  useLayoutEffect(() => {
    const node = above.current;
    if (hold || !node) return;
    const read = () => {
      formAbove.current = node.getBoundingClientRect().height;
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, [hold]);

  // The sent state keeps that space. Set in a layout effect, so the draw
  // centred on the shorter content is never painted.
  useLayoutEffect(() => {
    setHeld(hold ? formAbove.current : null);
  }, [hold]);

  return (
    <div
      data-form-slot-door=""
      data-form-slot-still={still ? "" : undefined}
      className="relative flex h-[100dvh] flex-col items-center overflow-y-auto"
    >
      {celebrate ? <FormSlotCelebration /> : null}
      <div
        ref={above}
        aria-hidden="true"
        className={cn(
          "min-h-0 w-full flex-[1_1_20px] md:h-[33dvh] md:flex-[0_1_auto] xl:h-[27.5dvh]",
          held !== null && "max-md:h-[var(--form-slot-held)] max-md:flex-[0_1_auto]",
        )}
        style={held !== null ? ({ "--form-slot-held": `${held}px` } as CSSProperties) : undefined}
      />
      <header className="form-slot-rise flex w-full flex-none justify-center">
        <MeLockup size="form-slot" />
      </header>
      <main className="flex w-full flex-none flex-col items-center px-8 pt-5 pb-5 md:px-16 md:pt-10 xl:px-20 xl:pt-8 2xl:pt-9">
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">{children}</div>
      </main>
      <div aria-hidden="true" className="min-h-0 w-full flex-1 md:hidden" />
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
