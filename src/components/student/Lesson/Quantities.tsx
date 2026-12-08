"use client";

import { createContext, Fragment, useContext } from "react";
import {
  placeQuantities,
  type QuantityMark,
} from "@/lib/lessons/quantities";

/**
 * THE NUMERICAL ACCOMMODATION ON SCREEN (Lydia, 8 Dec, L135 a): dots just
 * before each small number the server marked, "a quantity before the
 * numeral", wherever it appears. See `lib/lessons/quantities`.
 *
 * Engine-owned, applied before the first screen like the other two (rule 6):
 * the player turns it on from the plan's `accommodations.numerical`, and
 * nothing a child does turns it on or off.
 *
 * THE DOT IS THE FRAME'S (37c UDL Accommodations, the Lesson Player Frame's
 * `udl="numerical"`): a 16px circle in navy, 6px apart. That frame draws one
 * worked sum as a card, not dots in running text, so design confirms the dot's
 * size and colour here; until then it is the frame's. The dots are hidden from
 * a screen reader, which reads the number.
 */

/** Whether the numerical accommodation is on for this sitting. */
export const QuantitiesOn = createContext(false);

/**
 * The text the server marked, and its marks, for the pieces of it drawn
 * inside (a section's chunks, groups and paragraphs).
 */
export const QuantitySource = createContext<{
  source: string;
  marks: readonly QuantityMark[];
} | null>(null);

export function QuantityDots({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      data-quantity={count}
      className="mr-1.5 inline-flex flex-wrap items-center gap-1.5 align-middle"
    >
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="block size-4 rounded-full bg-nevo-navy" />
      ))}
    </span>
  );
}

/**
 * A text, with the dots before each of its marked numbers where the
 * accommodation is on. `marks` are the text's own (a check's question, a
 * step's prompt); without them, the text is a piece of the section around it
 * (`QuantitySource`). Anything that does not line up is the text alone.
 */
export function Quantified({
  text,
  marks,
}: {
  text: string;
  marks?: readonly QuantityMark[];
}) {
  const on = useContext(QuantitiesOn);
  const around = useContext(QuantitySource);
  if (!on) return <>{text}</>;
  const from = marks ? { source: text, marks } : around;
  if (!from) return <>{text}</>;
  const places = placeQuantities(text, from.source, from.marks);
  if (places.length === 0) return <>{text}</>;
  // The text up to each number, then its dots; the rest after the last one.
  const starts = [0, ...places.map((p) => p.at)];
  return (
    <>
      {places.map((p, i) => (
        <Fragment key={p.at}>
          {text.slice(starts[i], p.at)}
          <QuantityDots count={p.count} />
        </Fragment>
      ))}
      {text.slice(places[places.length - 1].at)}
    </>
  );
}
