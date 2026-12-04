import type { Metadata } from "next";
import { MeLessons } from "@/components/me/library/MeLessons";

/**
 * /me's Lessons tab, inside the signed-in shell (`(app)/layout.tsx`, the
 * student lane's). A lesson opens at `lessons/[lessonId]`, the student lane's
 * player route. Reduced to what the contract carries: see `MeLessons`.
 */
export const metadata: Metadata = {
  title: "Lessons - Nevo",
};

export default function MeLessonsPage() {
  return <MeLessons />;
}
