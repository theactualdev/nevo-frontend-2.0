"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { ME_UPLOAD_WORDS, uploadIsRuled } from "./uploadWords";

/** Where the entry goes: the upload screen. */
export const ME_UPLOAD_HREF = "/me/upload";

/**
 * THE WAY INTO /ME'S UPLOAD, on Home (through its `lead` slot) and on Lessons.
 *
 * NOT DRAWN until the upload's words are ruled (`uploadIsRuled`): the entry is
 * the only way in, so while it is undrawn nobody reaches the flow. No frame
 * draws it yet (ME-D1), so its look is a placeholder for the frame's - a quiet
 * outline, so it never stands beside a page's one navy action as a second.
 */
export function MeUploadEntry({ className }: { className?: string }) {
  const words = ME_UPLOAD_WORDS;
  if (!uploadIsRuled(words)) return null;
  return (
    <Link
      href={ME_UPLOAD_HREF}
      data-me-upload-entry=""
      className={cn(
        "mt-6 inline-flex h-12 cursor-pointer items-center self-start rounded-[10px] border-[1.5px] border-nevo-navy px-[22px] text-[15.5px] font-medium text-nevo-navy transition-colors hover:bg-nevo-navy/6",
        className,
      )}
    >
      {words.entry}
    </Link>
  );
}
