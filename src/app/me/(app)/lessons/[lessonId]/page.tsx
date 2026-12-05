import type { Metadata } from "next";
import { LessonRoute } from "@/components/student/Lesson/LessonRoute";

export const metadata: Metadata = {
  title: "Lesson - Nevo",
};

/**
 * The player on /me: the school route's, read from the shared lesson route
 * (`GET /api/v1/lessons/{id}`) because the layout above says this is /me.
 * No `?assignment=`: nobody sets a /me learner work.
 *
 * Next.js 16: `params` is a Promise and must be awaited.
 */
export default async function MeLessonPlayerPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <LessonRoute lessonId={lessonId} />;
}
