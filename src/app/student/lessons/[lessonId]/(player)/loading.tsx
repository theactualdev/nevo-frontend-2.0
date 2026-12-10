import { LessonLoadingSkeleton } from "@/components/student/Lesson/LessonLoadingSkeleton";

// Route-level loading UI (Next.js file convention) — the instant Suspense
// fallback shown while the lesson streams in from the server. In the (player)
// route group, so it is the player's alone, and the review session's, which
// is the player: the summary and the answers load under their own (18a).
export default function Loading() {
  return <LessonLoadingSkeleton />;
}
