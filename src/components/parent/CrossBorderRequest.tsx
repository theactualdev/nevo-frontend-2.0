"use client";

import Image from "next/image";
import { ParentShell } from "./ParentConsent";

/**
 * L108 (Lydia, 1 Dec): cross-border transfer is asked as its OWN request, on
 * the same screen design, and answered separately from data processing. Her
 * words, verbatim.
 *
 * PRESENTATIONAL ONLY, AND DARK BY CONSTRUCTION (Hub, 1 Dec). Nothing routes
 * here yet, because the consent read can't say whether THIS request was
 * answered - its status is the child's data-processing record whatever the
 * link asks - so routing on the request's type alone would ask a parent who
 * already agreed to agree again. The wiring waits for S65: the link's own
 * per-type state (or when it was answered), whatever sends a cross-border-only
 * request, and S62's real "not now".
 *
 * "NOT NOW" SENDS NOTHING. Completing with nothing granted uses the link up,
 * creates the parent account and reads back as CONFIRMED (backend
 * consent/repositories.py, 1 Dec). So it is the caller's to say where it goes
 * - L101's precedent, the data page - and nothing is recorded.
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
        lessons, answers and progress are stored and processed there. Nevo cannot work without
        this.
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
