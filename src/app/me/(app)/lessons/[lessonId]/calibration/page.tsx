import type { Metadata } from "next";
import { MeCalibration } from "@/components/me/calibration/MeCalibration";

/** The frame's name, as the other pages after a lesson take theirs. */
export const metadata: Metadata = {
  title: "Calibration - Nevo",
};

/**
 * 58 on /me, for the lesson in the address (plan, wave 2, item 8). Under the
 * lesson's own address, but the shell draws it as a Progress page, as its
 * frame does (`meNav.ts`).
 *
 * Nothing links here yet. `meCalibrationNext` says when the lesson's summary
 * leads here (M32), and nothing calls it until Lydia words the summary's
 * button for it (M42). A prediction also needs the prompt, which is not drawn
 * (ME-D3).
 */
export default async function MeCalibrationPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <MeCalibration lessonId={lessonId} />;
}
