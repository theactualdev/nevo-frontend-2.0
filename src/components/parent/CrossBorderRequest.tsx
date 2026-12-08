"use client";

import Image from "next/image";
import { ParentShell } from "./ParentConsent";

/**
 * L108 (Lydia, 1 Dec): cross-border transfer is asked as its OWN request, on
 * the same screen design, and answered separately from data processing. Her
 * words, verbatim.
 *
 * WIRED BY THE PORTAL (S62 and S65, live at backend b9142de, 1 Dec). The
 * read's `status` is now the link's own type's, so a link that asks only
 * `cross_border_transfer` and is undecided opens this. "I agree" grants it.
 * "Not now" completes with nothing granted, which S62 records as a decline
 * without using the link up or making an account, then goes on to the data
 * page; the next open, with `declinedAt` set, asks again in the same words -
 * nothing new is said.
 *
 * NOT "Nevo cannot work without this" (L156, Lydia 8 Dec, §25): withdrawing
 * this consent does not stop access - the server keeps it - so the sentence
 * that said otherwise is gone.
 */
export function CrossBorderRequest({
  sending = false,
  failed = false,
  onAgree,
  onNotNow,
}: {
  /** "I agree" was pressed and its answer is on the way. */
  sending?: boolean;
  /** The answer didn't reach the server; nothing has changed. */
  failed?: boolean;
  onAgree: () => void;
  onNotNow: () => void;
}) {
  return (
    <ParentShell>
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
      <h1 className="m-0 mt-[34px] text-[24px] leading-[1.26] font-semibold tracking-[-0.012em] text-nevo-near-black">
        Can Nevo keep your child&rsquo;s work outside Nigeria?
      </h1>
      <p className="m-0 mt-[11px] text-[15px] leading-[1.6] text-pretty text-nevo-near-black/68">
        Nevo runs on computers in Ireland, Germany and the United Kingdom, so your child&rsquo;s
        lessons, answers and progress are stored and processed there.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <button
          type="button"
          onClick={onAgree}
          disabled={sending}
          className="flex h-[54px] w-full cursor-pointer items-center justify-center rounded-[12px] bg-nevo-navy px-5 text-[16px] font-semibold text-nevo-cream transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {sending ? "Recording…" : "I agree"}
        </button>
        <button
          type="button"
          onClick={onNotNow}
          disabled={sending}
          className="flex h-11 w-full cursor-pointer items-center justify-center text-[15px] font-semibold text-nevo-navy disabled:cursor-not-allowed"
        >
          Not now
        </button>
      </div>
      {failed ? (
        <p role="alert" className="m-0 mt-3 text-center text-[13.5px] leading-[1.5] text-nevo-navy">
          We couldn&rsquo;t record that just now. Nothing has changed.
        </p>
      ) : null}
    </ParentShell>
  );
}
