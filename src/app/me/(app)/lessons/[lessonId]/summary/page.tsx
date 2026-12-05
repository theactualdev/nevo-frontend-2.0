import type { Metadata } from "next";
import { LessonEndingRoute } from "@/components/student/Lesson/LessonEndingRoute";

export const metadata: Metadata = {
  title: "Lesson summary - Nevo",
};

/** The summary on /me (its 18a), the school route's over the shared read. */
export default async function MeLessonSummaryPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <LessonEndingRoute lessonId={lessonId} screen="summary" />;
}
