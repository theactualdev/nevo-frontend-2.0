import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The money screens' page, inside the shell: frames 55 and 56 draw the same
 * two parts. A quiet back row at the top - where the learner is, and the way
 * back - and under it one 440 column centred in what is left of the screen.
 * The column is a left-aligned stack; each screen draws its own states in it.
 */
export function MeBillingFrame({
  back,
  children,
}: {
  back: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-none justify-center px-2 pt-1.5 md:px-[34px] md:pt-[34px] xl:px-[42px] xl:pt-[42px]">
        <div className="flex w-full max-w-[440px]">
          <Link
            href={back.href}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[10px] pr-3 text-[14.5px] font-medium text-nevo-violet-text outline-none focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M15 5l-7 7 7 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{back.label}</span>
          </Link>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center px-5 pb-10 md:px-11 md:pb-11 xl:px-[52px] xl:pb-[52px]">
        <div className="flex w-full max-w-[440px] flex-col items-start">{children}</div>
      </div>
    </div>
  );
}

/** The frames' 23/26 heading, on the font's own line as the frames leave it. */
export const ME_BILLING_HEADING =
  "text-[23px] leading-[normal] font-semibold tracking-[-0.014em] text-nevo-near-black md:text-[26px]";

/** A body line under a heading: 16/17, the frames' rhythm (1.62 or 1.68). */
export const ME_BILLING_LINE = "text-base text-pretty text-nevo-near-black/76 md:text-[17px]";

/** The quiet second action under a primary: violet text, no fill. */
export const ME_BILLING_SECONDARY =
  "inline-flex w-full cursor-pointer items-center justify-center rounded-[10px] font-medium text-nevo-violet-text outline-none focus-visible:ring-[3px] focus-visible:ring-nevo-navy/35";
