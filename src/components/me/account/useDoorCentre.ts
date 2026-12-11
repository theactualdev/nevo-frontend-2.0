"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * A /ME DOOR, CENTRED ON A PHONE (Olayinka, 11 Dec: "the waitlist page on
 * mobile isn't perfectly centered", and Lydia the same day: most of the site
 * wasn't). The doors on the registration pattern - the waitlist and the
 * enquiry (`FormSlotDoor`), Sign in and sign-up (`MeLockupDoor`) - start the
 * lockup at a fixed fraction of the screen in their frames, which on a phone
 * left the content low: 276 above the lockup and 33 under the last line on
 * Sign in at 375 x 812, 256 and 78 on the waitlist. Below 768 the lockup and
 * the content sit centred between two spaces instead. From 768 each door
 * keeps its frame's fraction above (`md`) and nothing below.
 *
 * THE SPACES: the one above starts taller than the one below by what the
 * content leaves blank under its last line (`phone`) - the doors' 20 of
 * padding (`pb-5`), and on Sign in and sign-up the 10 more that their closing
 * link's 44 tap target leaves under its line - so the lockup's top and the
 * last line's foot are the same distance from the screen's edges. Both give
 * way first when the content is taller than the screen - the keyboard on a
 * phone - before the page scrolls.
 *
 * THE LOGO HOLDS ITS PLACE ONCE THE PERSON STARTS - a tap, a key, an input
 * anywhere in the door - and whenever the door says so (`hold`: the
 * waitlist's sent state). From then on a line under a field, the guardian
 * group, the working ring and the sent state come and go under a lockup that
 * stays where it was; content taller than what is left below still moves it,
 * as the frame's fixed top did. Until then the door centres whatever it shows.
 * The space above is read while it centres - once, and again whenever it
 * changes size - and the hold keeps the last reading, set in a layout effect
 * so the draw centred on the new content is never painted.
 */
export function useDoorCentre({
  md,
  phone = "flex-[1_1_20px]",
  hold = false,
}: {
  /** The frame's space above the lockup from 768: its height classes, as Tailwind must see them. */
  md: string;
  /** The space above's flex on a phone: it grows with the one below from a head start of what the content leaves blank at its foot. */
  phone?: "flex-[1_1_20px]" | "flex-[1_1_30px]";
  /** Hold the lockup where it is whether or not the person has started. */
  hold?: boolean;
}) {
  const above = useRef<HTMLDivElement>(null);
  /** The space above as the door last centred it; null until read. */
  const reading = useRef<number | null>(null);
  const [started, setStarted] = useState(false);
  const holding = hold || started;
  const [held, setHeld] = useState<number | null>(null);

  useLayoutEffect(() => {
    const node = above.current;
    if (holding || !node) return;
    const read = () => {
      reading.current = node.getBoundingClientRect().height;
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, [holding]);

  useLayoutEffect(() => {
    setHeld(holding ? reading.current : null);
  }, [holding]);

  const start = useCallback(() => setStarted(true), []);

  return {
    /** On the door's own element: the person's first tap, key or input starts the hold. */
    door: started
      ? {}
      : { onPointerDownCapture: start, onKeyDownCapture: start, onInputCapture: start },
    /** The space above the lockup. */
    above: {
      ref: above,
      "aria-hidden": true as const,
      className: cn(
        "min-h-0 w-full md:flex-[0_1_auto]",
        phone,
        md,
        held !== null && "max-md:h-[var(--door-held)] max-md:flex-[0_1_auto]",
      ),
      style: held !== null ? ({ "--door-held": `${held}px` } as CSSProperties) : undefined,
    },
    /** The space under the content, a phone's only. */
    below: {
      "aria-hidden": true as const,
      className: "min-h-0 w-full flex-1 md:hidden",
    },
  };
}
