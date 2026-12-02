/**
 * Where a teacher's notification may take them: a screen this console has and
 * the viewer can open, or nowhere.
 *
 * `navigatesTo` is the server's, and it is passed through as sent. At b9142de
 * the modality-shift digest sends `/teacher/adaptation-insights`, a page this
 * console never had, so the row was a link to the 404; and the attention
 * digest sends `/teacher/learning-support` to every teacher, though only a
 * holder of the role can open it (C20). Anything this table does not name is
 * a row with no link, which is what a null `navigatesTo` already means - the
 * child's `childHref` and the admin's `canOpen` make the same call for theirs.
 *
 * The table is the console's own pages (`src/app/teacher/**\/page.tsx`); a
 * test keeps the two in step, so a page added later is linkable from the bell
 * without anyone remembering this file.
 */
export const TEACHER_PAGES = [
  "/teacher",
  "/teacher/classes",
  "/teacher/classes/[classId]",
  "/teacher/connect",
  "/teacher/dashboard",
  "/teacher/help",
  "/teacher/insights",
  "/teacher/learning-support",
  "/teacher/lessons",
  "/teacher/lessons/[lessonId]",
  "/teacher/lessons/[lessonId]/media",
  "/teacher/lessons/[lessonId]/review",
  "/teacher/lessons/[lessonId]/structure",
  "/teacher/lessons/[lessonId]/variants",
  "/teacher/lessons/assign",
  "/teacher/lessons/upload",
  "/teacher/lessons/upload/bulk",
  "/teacher/notifications",
  "/teacher/onboarding",
  "/teacher/onboarding/welcome",
  "/teacher/profile",
  "/teacher/students",
  "/teacher/students/[studentId]",
  "/teacher/students/[studentId]/clear-pin",
  "/teacher/students/[studentId]/recommend",
] as const;

/** Pages only a holder of the Learning Support role can open (C20). */
const HOLDERS_ONLY = new Set<string>(["/teacher/learning-support"]);

/*
 * An id is word characters and hyphens. Anything else in that place - a dot
 * segment, an encoded slash - is not an id this console made, and the row is
 * not a link rather than a link somewhere unexpected.
 */
const PAGES = TEACHER_PAGES.map((page) => ({
  page,
  pattern: new RegExp(`^${page.replace(/\[[^\]]+\]/g, "[\\w-]+")}$`),
}));

export function teacherHref(
  target: string | null | undefined,
  holdsLearningSupport: boolean,
): string | undefined {
  if (!target) return undefined;
  const cut = target.search(/[?#]/);
  const path = (cut === -1 ? target : target.slice(0, cut)).replace(/(.)\/+$/, "$1");
  const page = PAGES.find((p) => p.pattern.test(path))?.page;
  if (!page) return undefined;
  if (HOLDERS_ONLY.has(page) && !holdsLearningSupport) return undefined;
  return target;
}
