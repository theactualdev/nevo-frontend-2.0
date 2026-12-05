/**
 * "14 July 2026", or null when the string is not a date we can read.
 *
 * NULL, not a dash and not "Invalid Date". A date we cannot parse is a fact we
 * do not have, and this console does not print a placeholder for a fact it does
 * not have - the caller drops the line instead.
 *
 * en-GB with a full month and an EXPLICIT YEAR. The year is not optional: a
 * teacher-class assignment can easily predate the current school year, and
 * "14 July" beside a role would read as this one.
 */
export function longDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * "1 March", in Lagos time, or null when the string is not a date we can read.
 *
 * FOR /me, WHERE THE SERVER COUNTS IN LAGOS. A free month resets at midnight
 * Lagos time on the 1st, which the server sends as `resetsAt` 23:00 UTC the
 * day before. Printed in the viewer's own zone, a learner west of Lagos reads
 * "They reset on 28 February" - an untrue date (Lydia, 4 Nov) - so the zone is
 * Africa/Lagos whoever is looking. Day and month, no year: frame 57's shape.
 */
export function lagosDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lagos",
  }).format(d);
}
