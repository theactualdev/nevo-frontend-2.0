import { ME_HELD_WORDS } from "@/components/me/app/heldWords";
import { MeSupportAddress } from "@/components/me/app/MeSupportAddress";
import { said } from "@/components/me/library/uploadWords";
import { ME_SUPPORT } from "@/lib/api/me/support";
import type { HeldPart } from "@/lib/types";

/**
 * WHERE A PART OF A /ME LEARNER'S OWN UPLOAD WAS HELD FOR SAFETY REVIEW
 * (Teslim's ME-K27; Lydia, 8 Dec, M27, her rulings §20; M41, open).
 *
 * The held part never reaches the learner. The lesson says which section it
 * came after, and this sits at the top of the next one: where the part would
 * have been, with the rest of the lesson below it. After the last section
 * nothing is below, and nothing is drawn.
 *
 *  - With Lydia's message (self-harm, M27 b): her sentence as the server
 *    wrote it, then the address. It ends "send it to us and we'll look at
 *    it", so it is drawn only while somebody reads support@ (`ME_SUPPORT`,
 *    M31). The app can't cut the server's sentence, and the general line
 *    never stands in for it.
 *  - Without: the line for the other refusals (M27 c), once M41 has words
 *    for this place (`ME_HELD_WORDS.heldPart`). Until then, nothing.
 *
 * Never an alert, a status or a dialog, and nothing to press. The line takes
 * the checked mark's quiet ink; the message takes the size upload's
 * could-not-prepare sentence has, the address under it as 28 draws it. No
 * frame draws either yet.
 */

const QUIET = "text-[12.5px] leading-[1.5] text-nevo-near-black/68";
const MESSAGE =
  "m-0 text-[16px] leading-[1.6] text-pretty text-nevo-near-black md:text-[17px]";

export function HeldPartsHere({ parts }: { parts: readonly HeldPart[] }) {
  const line = ME_HELD_WORDS.heldPart;
  const messages = ME_SUPPORT
    ? parts.flatMap((part) => (part.message ? [part.message] : []))
    : [];
  const plain = said(line) && parts.some((part) => !part.message);
  if (messages.length === 0 && !plain) return null;
  return (
    <div className="mb-4 flex flex-col gap-3">
      {plain && <p className={QUIET}>{line}</p>}
      {messages.map((message, i) => (
        <div key={i} className="flex flex-col gap-1">
          <p className={MESSAGE}>{message}</p>
          <MeSupportAddress className="text-[16px] leading-[1.6] md:text-[17px]" />
        </div>
      ))}
    </div>
  );
}
