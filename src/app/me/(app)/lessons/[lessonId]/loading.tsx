import { LessonLoadingSkeleton } from "@/components/student/Lesson/LessonLoadingSkeleton";

// The instant fallback while the lesson streams in - the school route's own.
export default function Loading() {
  return <LessonLoadingSkeleton />;
}
