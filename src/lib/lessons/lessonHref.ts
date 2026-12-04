/**
 * The player's address for a lesson, carrying the assignment it was opened
 * from.
 *
 * The player reads `?assignment=` and nothing else: it is what every progress
 * write files the child's work under, and what the teacher's note is fetched
 * by. Home built the link with it; the Lessons tab's preview, "You're In" and
 * the warm-up hand-off built it bare - so the same set work, opened from three
 * of the four doors, recorded progress against no assignment and never showed
 * the teacher's note.
 *
 * Omitted when there is no assignment, rather than sent empty: a library
 * lesson is not set work, and saying otherwise files a child's own reading
 * under a teacher's name.
 *
 * ON /me (`route`, from `useLearnerRoute`) the address is /me's own and bare:
 * /me has no assignments, so there is none to carry, and an id passed in is
 * dropped rather than sent to a route that would file work under it. Where to
 * resume is the player's to find, not the link's - neither route puts a
 * position in it.
 */
export function lessonHref(
  lessonId: string,
  assignmentId?: string | null,
  route: "school" | "me" = "school",
): string {
  // An id is one path segment, whatever it holds.
  const id = encodeURIComponent(lessonId);
  if (route === "me") return `/me/lessons/${id}`;
  const base = `/student/lessons/${id}`;
  return assignmentId
    ? `${base}?assignment=${encodeURIComponent(assignmentId)}`
    : base;
}
