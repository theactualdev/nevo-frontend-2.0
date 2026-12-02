import { deviceClockSkewMs, msUntilServerTime } from "@/lib/api/serverClock";

/**
 * C06b'S "OPENED" CARD (S1, backend b9142de): when the lesson was opened to
 * the class, as `LessonClassProgress.openedAt` gives it - the earliest of its
 * open assignments, `availableFrom` when set, else when it was assigned.
 *
 * A SCHEDULED LESSON HAS NOT OPENED. `availableFrom` can be later than now,
 * and "Opened" over a time still to come is untrue, so that card is not
 * drawn: absence, not a guess. "Now" is the server's, corrected for the
 * device's clock as every other availability comparison is.
 */
export function hasOpened(openedAt: string | null | undefined): boolean {
  if (!openedAt) return false;
  return msUntilServerTime(openedAt) === 0;
}

/**
 * The frame's own shape: "Yesterday, 8:00 AM". The same day says "Today",
 * the day before "Yesterday", and anything earlier its date ("28 Nov").
 * The time is written as the Assign wizard writes one.
 */
export function openedLabel(openedAt: string, now: number = Date.now() - deviceClockSkewMs()): string {
  const at = new Date(openedAt);
  const startOf = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const days = Math.round((startOf(new Date(now)) - startOf(at)) / 86_400_000);
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Yesterday"
        : at.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  // Newer ICU puts a narrow no-break space before AM; the frame has a plain one.
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
  return `${day}, ${time}`;
}
