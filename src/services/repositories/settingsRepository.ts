import { z } from "zod";

import { getDb } from "@/services/db";
import {
  DEFAULT_SETTINGS,
  checkIntervalSchema,
  languageSchema,
  notificationDelayMinutesSchema,
  preferredPlatformsSchema,
  type Settings,
} from "@/types/settings";

import { settingRowSchema } from "./rowSchemas";

const SETTING_KEYS: Record<keyof Settings, string> = {
  language: "language",
  notificationsEnabled: "notifications_enabled",
  notifyOnlyFavorites: "notify_only_favorites",
  notificationDelayMinutes: "notification_delay_minutes",
  checkIntervalMinutes: "check_interval_minutes",
  preferredPlatforms: "preferred_platforms",
  startWithSystem: "start_with_system",
  autoUpdate: "auto_update",
};

const SELECT_SETTINGS_SQL = "SELECT key, value FROM settings";

const UPSERT_SETTING_SQL = `
  INSERT INTO settings (key, value, updated_at)
  VALUES ($1, $2, $3)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`;

const booleanSchema = z.boolean();
const timestampSchema = z.number().int().nonnegative();

function decodeSetting<T>(raw: string | undefined, schema: z.ZodType<T>, fallback: T): T {
  if (raw === undefined) {
    return fallback;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }

  const result = schema.safeParse(parsed);
  return result.success ? result.data : fallback;
}

function encodeSetting<K extends keyof Settings>(key: K, value: Settings[K]): string {
  switch (key) {
    case "language":
      return JSON.stringify(languageSchema.parse(value));
    case "notificationsEnabled":
    case "notifyOnlyFavorites":
    case "startWithSystem":
    case "autoUpdate":
      return JSON.stringify(booleanSchema.parse(value));
    case "notificationDelayMinutes":
      return JSON.stringify(notificationDelayMinutesSchema.parse(value));
    case "checkIntervalMinutes":
      return JSON.stringify(checkIntervalSchema.parse(value));
    case "preferredPlatforms":
      return JSON.stringify(preferredPlatformsSchema.parse(value));
    default:
      throw new Error("Unknown setting key");
  }
}

/**
 * Reads settings row by row. Missing, malformed or invalid values fall back to
 * their defaults individually, so one bad row cannot break the settings page.
 */
export async function loadSettings(): Promise<Settings> {
  const db = await getDb();
  const raw = await db.select(SELECT_SETTINGS_SQL);
  const rows = z.array(settingRowSchema).parse(raw);
  const values = new Map(rows.map((row) => [row.key, row.value]));

  return {
    language: decodeSetting(
      values.get(SETTING_KEYS.language),
      languageSchema,
      DEFAULT_SETTINGS.language,
    ),
    notificationsEnabled: decodeSetting(
      values.get(SETTING_KEYS.notificationsEnabled),
      booleanSchema,
      DEFAULT_SETTINGS.notificationsEnabled,
    ),
    notifyOnlyFavorites: decodeSetting(
      values.get(SETTING_KEYS.notifyOnlyFavorites),
      booleanSchema,
      DEFAULT_SETTINGS.notifyOnlyFavorites,
    ),
    notificationDelayMinutes: decodeSetting(
      values.get(SETTING_KEYS.notificationDelayMinutes),
      notificationDelayMinutesSchema,
      DEFAULT_SETTINGS.notificationDelayMinutes,
    ),
    checkIntervalMinutes: decodeSetting(
      values.get(SETTING_KEYS.checkIntervalMinutes),
      checkIntervalSchema,
      DEFAULT_SETTINGS.checkIntervalMinutes,
    ),
    preferredPlatforms: decodeSetting(
      values.get(SETTING_KEYS.preferredPlatforms),
      preferredPlatformsSchema,
      [...DEFAULT_SETTINGS.preferredPlatforms],
    ),
    startWithSystem: decodeSetting(
      values.get(SETTING_KEYS.startWithSystem),
      booleanSchema,
      DEFAULT_SETTINGS.startWithSystem,
    ),
    autoUpdate: decodeSetting(
      values.get(SETTING_KEYS.autoUpdate),
      booleanSchema,
      DEFAULT_SETTINGS.autoUpdate,
    ),
  };
}

/** Validates and upserts one setting using parameterized SQL. */
export async function saveSetting<K extends keyof Settings>(
  key: K,
  value: Settings[K],
  updatedAt: number,
): Promise<void> {
  const encoded = encodeSetting(key, value);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  await db.execute(UPSERT_SETTING_SQL, [SETTING_KEYS[key], encoded, now]);
}

export { SETTING_KEYS };
