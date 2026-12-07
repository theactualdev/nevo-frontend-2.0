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
 * Nothing links here yet: the way in from the lesson's summary is not drawn,
 * and a prediction needs the prompt, which is not drawn either (ME-D3). Both
 * are with Lydia.
 */
export default async function MeCalibrationPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <MeCalibration lessonId={lessonId} />;
}
