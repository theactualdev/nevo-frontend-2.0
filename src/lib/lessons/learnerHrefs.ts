/**
 * Where the child's lesson screens send them, on each learner route.
 *
 * The player, its loading and error states and the after-lesson screens are
 * the same components on the school's route and on /me (plan 2 Dec, section D,
 * item 5). Their ways out are not: a /me learner's lessons are /me/lessons and
 * their home is /me/home, and a /student address would put them on a route
 * whose guard sends them away again.
 *
 * Pass `useLearnerRoute()` from components/student/learnerRoute. The lesson
 * itself is `lessonHref`, beside this.
 */
export function learnerHrefs(route: "school" | "me" = "school") {
  const lessons = route === "me" ? "/me/lessons" : "/student/lessons";
  return {
    /** The lessons list. */
    lessons,
    /** Home. */
    home: route === "me" ? "/me/home" : "/student/dashboard",
    /** A lesson's summary or its answers, after the lesson. */
    ending: (lessonId: string, screen: "summary" | "review") =>
      `${lessons}/${encodeURIComponent(lessonId)}/${screen}`,
  };
}
