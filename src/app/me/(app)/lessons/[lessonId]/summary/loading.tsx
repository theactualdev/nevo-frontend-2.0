import { LessonEndingSkeleton } from "@/components/student/Lesson/LessonEndingSkeleton";

// The page's own skeleton while it loads, wordless, in the summary's shape:
// not the lesson's, which is the player's alone, in (player) (18a).
export default function Loading() {
  return <LessonEndingSkeleton />;
}
