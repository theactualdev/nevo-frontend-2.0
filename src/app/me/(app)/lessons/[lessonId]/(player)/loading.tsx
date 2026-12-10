import { LessonLoadingSkeleton } from "@/components/student/Lesson/LessonLoadingSkeleton";

// The instant fallback while the lesson streams in - the school route's own.
// In the (player) route group, so it is the player's alone: the summary and
// the answers load under their own, and 58 under none (18a).
export default function Loading() {
  return <LessonLoadingSkeleton />;
}
