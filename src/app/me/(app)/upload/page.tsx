import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MeUpload } from "@/components/me/library/MeUpload";
import { ME_UPLOAD_WORDS, said, uploadIsRuled } from "@/components/me/library/uploadWords";

/**
 * /me's upload, inside the signed-in shell (`(app)/layout.tsx`, the /me
 * session's). NOT THERE until its words are ruled (ME-D1, ME-C5): the entry
 * on Home and Lessons is undrawn until then, and an address typed by hand
 * finds a 404 rather than a screen with nothing on it. See `uploadWords`.
 */
export function generateMetadata(): Metadata {
  const heading = ME_UPLOAD_WORDS.heading;
  return said(heading) ? { title: `${heading} - Nevo` } : {};
}

export default function MeUploadPage() {
  if (!uploadIsRuled(ME_UPLOAD_WORDS)) notFound();
  return <MeUpload />;
}
