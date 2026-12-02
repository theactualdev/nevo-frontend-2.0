import { api } from "./client";

/**
 * User settings.
 *
 * Two endpoints, and they are not interchangeable. `/api/settings/me` is a
 * free-form bag; `/api/v1/notification-preferences` is purpose-built for the
 * notification choices, one row per category with an in-app and an email
 * channel. The teacher console's toggles moved to the second - putting them
 * in the bag under a key of my own invention was the wrong call, made before
 * I had enumerated the surface.
 *
 * `category` is a free string with no enum, so the three below are ours and
 * should stay stable.
 *
 * The frame draws ONE switch per row, not two. It drives `inApp`, because the
 * console is where a teacher reads these. `email` is preserved from whatever
 * the server holds, and defaults to false rather than true - backend has said
 * transactional email still needs its provider configured, so switching it on
 * would promise delivery that cannot happen. Flagged to design: the API
 * supports a channel the frame has no control for.
 *
 * The contract names no keys at all (`settings` is an open object), so the
 * shape is ours to define and ours to keep stable. Everything the teacher
 * console persists lives under one top-level key, so that a shallow merge
 * cannot have the student app's preferences overwrite the teacher's.
 *
 * A CHILD'S ACCESSIBILITY PREFERENCES ARE ON THEIR ACCOUNT since 8 Oct
 * (SCRUM-226: "account-level ... not tablet-local"), through
 * `personalSettingsApi` below and `AccessibilityContext`. They were kept off
 * it as properties of the device; backend ruled otherwise.
 */

export interface TeacherNotificationSettings {
  /** A student's pattern shifts noticeably. C11's "Something changed suddenly". */
  attention: boolean;
  /** New replies in the teacher's threads. */
  messages: boolean;
  /** The teachers' weekly notice (S45, L109). C11's "Weekly summary". */
  weekly_summary: boolean;
}

export interface SettingsBag {
  teacherNotifications?: TeacherNotificationSettings;
  [key: string]: unknown;
}

/**
 * The backend's `NotificationCategory` enum, exactly.
 *
 * These keys used to be ours - `sudden`, `messages`, `weekly` - and on
 * 1 Sep 2026 backend enumerated the field, so two of the three became a 422
 * and saving notification preferences broke outright. "Something changed
 * suddenly" is `attention`.
 *
 * "WEEKLY SUMMARY" GOVERNS `weekly_summary` (S45, backend 6e6f609; Lydia,
 * L109). It used to write `reports`, which carries only the admin roster-sync
 * notices, so it governed nothing a teacher receives and came off C11 (audit
 * tc-107, 30 Nov: "either the setting does what it says or it does not
 * exist", Lydia, 4 Nov). The weekly notice (`attention_summary`) now has a
 * category of its own, and the switch is back over it. `reports` is still
 * neither shown nor written. "Something changed suddenly" keeps `attention`,
 * which now carries the concept-support and pattern-shift notices alone.
 *
 * The enum is wider than the console surfaces today (`reports`,
 * `assignments`, `consent`, `billing`, `account`, `safeguarding` have no
 * switch in C11); we send only the three the screen draws, and leave the rest
 * to whatever set them.
 */
export const NOTIFICATION_CATEGORIES = ["attention", "messages", "weekly_summary"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** What a WRITE answers: a summary, not the rows back. */
export interface NotificationPreferencesWritten {
  preferences: NotificationPreference[];
  savedCount: number;
  rejected?: unknown[];
}

export interface NotificationPreference {
  category: string;
  inApp: boolean;
  email: boolean;
}

export const notificationPrefsApi = {
  list: () =>
    api.get<NotificationPreference[]>("/api/v1/notification-preferences"),

  /** Replaces the rows sent; categories not included are left alone. */
  /**
   * The WRITE answers a summary, not the rows back.
   * `NotificationPreferencesWriteResponse` is `{preferences, savedCount,
   * rejected}`; this was typed as a bare array, so `savedCount` and any
   * `rejected` row were invisible. Latent rather than live - nothing consumes
   * the return today - but a caller that started to would have read
   * `undefined`.
   */
  update: (rows: NotificationPreference[]) =>
    api.put<NotificationPreferencesWritten>(
      "/api/v1/notification-preferences",
      rows,
    ),
};

/**
 * The free-form bag behind `/api/settings/me`, which the contract marks
 * superseded by `/api/v1/settings/me`.
 *
 * THE CHILD'S CHOSEN NAME NO LONGER LIVES HERE. It rode in this bag as
 * `displayName` until `users/me` gained a typed `preferredName` on 1 Oct; it
 * is read and written there now (`useDisplayName`), as the look already was.
 */
export const settingsApi = {
  get: () => api.get<{ settings: SettingsBag }>("/api/settings/me"),

  /** Merged server-side, so only the keys sent are touched. */
  update: (patch: SettingsBag) =>
    api.put<{ settings: SettingsBag }>("/api/settings/me", patch),
};

/**
 * The account's own preferences, `GET/PUT /api/v1/settings/me` - the pair that
 * supersedes the bag above and reads the same column (`PersonalSettingsResponse`,
 * `PersonalSettingsWrite`).
 *
 * `preferences` is an open object: the contract names no keys, so the keys
 * inside it are ours to keep stable. A PUT MERGES what it is sent into what is
 * stored, so a write touches only the keys it carries.
 */
export interface PersonalSettings {
  userId: string;
  preferences: Record<string, unknown>;
}

export const personalSettingsApi = {
  get: () => api.get<PersonalSettings>("/api/v1/settings/me"),

  update: (preferences: Record<string, unknown>) =>
    api.put<PersonalSettings>("/api/v1/settings/me", { preferences }),
};
