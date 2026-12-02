/**
 * Teacher profile and settings (C11). The email is school-managed and read
 * only; everything else the teacher owns.
 *
 * Superseded for a signed-in teacher: identity comes from `GET /api/v1/users/me`
 * and the notification choices persist to `/api/settings/me`. The values below
 * back the designed screens, and DEFAULT_SETTINGS is still the real starting
 * position for an account that has never saved.
 */

export interface TeacherProfile {
  initials: string;
  name: string;
  subjects: string;
  school: string;
  email: string;
}

export const TEACHER_PROFILE: TeacherProfile = {
  initials: "MA",
  name: "Adunni Adeyemi",
  subjects: "Mathematics & English",
  school: "Brightgate Academy",
  email: "a.adeyemi@brightgate.edu.ng",
};

export interface SettingRow {
  id: string;
  label: string;
  /** The line under the label. None where the frame's would be untrue. */
  sub?: string;
}

export const NOTIFICATION_SETTINGS: SettingRow[] = [
  {
    id: "attention",
    label: "Something changed suddenly",
    sub: "A student's pattern shifts noticeably",
  },
  {
    id: "messages",
    label: "Messages from students",
    sub: "New replies in your threads",
  },
  /*
   * S45 (L109): back, over the weekly notice's own category. The label alone:
   * C11's line under it, "A calm Monday overview of each class", is not what
   * arrives - the notice comes once a week on the server's own clock, not on
   * Mondays, and only when flags on the teacher's classes are still unseen,
   * as a count of learners to look at rather than an overview of each class.
   * The frame's words, keeping only the true part.
   */
  {
    id: "weekly_summary",
    label: "Weekly summary",
  },
];

export const ACCESSIBILITY_SETTINGS: SettingRow[] = [
  {
    id: "reduceMotion",
    label: "Reduce motion",
    sub: "Calm the small animations across Nevo",
  },
  {
    id: "largerText",
    label: "Larger text",
    sub: "Increase text size across the console",
  },
];

/**
 * Frame defaults, verbatim - except Weekly summary. C11 draws it off, but the
 * server SENDS a category no one has saved a choice for (its rule: "show it
 * when no preference row exists, because the default is on"). A switch drawn
 * off over notices that keep arriving is an untrue state (Lydia, 4 Nov), so
 * where nothing is stored it starts where the server does: on.
 */
export const DEFAULT_SETTINGS: Record<string, boolean> = {
  attention: true,
  messages: true,
  weekly_summary: true,
  reduceMotion: true,
  largerText: false,
};
