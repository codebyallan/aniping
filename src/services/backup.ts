import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

import { languageSchema } from "@/types/settings";
import { httpsUrlSchema } from "@/services/url";
import {
  animeMetadataSchema,
  completionSourceSchema,
  manualWatchLabelSchema,
  notificationDelayMinutesSchema,
  streamingPlatformLinkSchema,
  watchedEpisodeSchema,
} from "@/types/domain";
import {
  checkIntervalSchema,
  OTHER_PLATFORMS,
  preferredPlatformsSchema,
  type Settings,
} from "@/types/settings";
import { dismissedRecommendationSchema } from "@/types/recommendations";

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
export const MAX_BACKUP_ANIME = 500;
export const MAX_BACKUP_NOTIFICATIONS = 5000;
export const MAX_BACKUP_SERIES_GROUPS = 500;
export const MAX_BACKUP_DISMISSED = 500;

const backupAnimeSchema = animeMetadataSchema
  .extend({
    platformLinks: z.array(streamingPlatformLinkSchema).max(100).default([]),
    manualWatchUrl: httpsUrlSchema.nullable(),
    manualWatchLabel: manualWatchLabelSchema.nullable().default(null),
    isFollowing: z.boolean(),
    isFavorite: z.boolean().default(false),
    notificationsMuted: z.boolean().default(false),
    notificationDelayMinutes: notificationDelayMinutesSchema.nullable().default(null),
    lastWatchedEpisode: watchedEpisodeSchema.default(0),
    followedAt: z.number().int().nonnegative(),
    followedAtEpisode: z.number().int().nonnegative().nullable(),
    updatedAt: z.number().int().nonnegative(),
    completedAt: z.number().int().nonnegative().nullable().default(null),
    completionSource: completionSourceSchema.nullable().default(null),
    completionManualOverride: z.boolean().default(false),
  })
  .strict();

const backupNotificationSchema = z
  .object({
    animeId: z.number().int().positive(),
    episodeNumber: z.number().int().positive(),
    notifiedAt: z.number().int().nonnegative(),
    delivered: z.union([z.literal(0), z.literal(1)]),
    deliveryStatus: z.enum(["pending", "delivered", "failed", "skipped", "unknown"]).optional(),
    isRead: z.boolean().default(false),
    isHidden: z.boolean().default(false),
  })
  .strict()
  .refine(
    ({ delivered, deliveryStatus }) =>
      deliveryStatus === undefined || (deliveryStatus === "delivered") === (delivered === 1),
    { path: ["deliveryStatus"], message: "Delivery status must match delivered flag" },
  );

const backupSettingsSchema = z
  .object({
    language: languageSchema.default("en-US"),
    notifications_enabled: z.boolean(),
    notify_only_favorites: z.boolean().default(false),
    notification_delay_minutes: notificationDelayMinutesSchema.default(0),
    check_interval_minutes: checkIntervalSchema,
    preferred_platforms: preferredPlatformsSchema,
    start_with_system: z.boolean(),
    auto_update: z.boolean().default(false),
  })
  .strict()
  .refine(
    (settings) => new Set(settings.preferred_platforms).size === settings.preferred_platforms.length,
    { message: "Preferred platforms must not contain duplicates" },
  );

const backupSeriesGroupSchema = z
  .object({
    id: z.string().trim().min(1).max(200),
    name: z.string().trim().min(1).max(300),
    groupingMode: z.enum(["automatic", "manual"]),
    animeIds: z.array(z.number().int().positive()).min(1).max(MAX_BACKUP_ANIME),
  })
  .strict()
  .superRefine((group, context) => {
    if (group.groupingMode === "automatic" && group.animeIds.length < 2) {
      context.addIssue({
        code: "custom",
        path: ["animeIds"],
        message: "Automatic series groups must contain at least two anime",
      });
    }
  });

export const backupSchema = z
  .object({
    app: z.enum(["aniping", "animetrack"]),
    version: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
      z.literal(7),
      z.literal(8),
      z.literal(9),
      z.literal(10),
      z.literal(11),
      z.literal(12),
      z.literal(13),
      z.literal(14),
    ]),
    exportedAt: z.string().min(1).max(64),
    anime: z.array(backupAnimeSchema).max(MAX_BACKUP_ANIME),
    notifications: z.array(backupNotificationSchema).max(MAX_BACKUP_NOTIFICATIONS),
    seriesGroups: z.array(backupSeriesGroupSchema).max(MAX_BACKUP_SERIES_GROUPS).default([]),
    dismissedRecommendations: z
      .array(dismissedRecommendationSchema)
      .max(MAX_BACKUP_DISMISSED)
      .default([]),
    settings: backupSettingsSchema,
  })
  .strict()
  .superRefine((backup, context) => {
    if (backup.version === 1 && backup.app !== "animetrack") {
      context.addIssue({
        code: "custom",
        path: ["app"],
        message: "Legacy backups must use the legacy app marker",
      });
    }

    const animeIds = new Set<number>();
    for (const anime of backup.anime) {
      if (animeIds.has(anime.id)) {
        context.addIssue({
          code: "custom",
          path: ["anime"],
          message: "Anime ids must be unique",
        });
        return;
      }
      if (anime.isFavorite && !anime.isFollowing) {
        context.addIssue({
          code: "custom",
          path: ["anime"],
          message: "Unfollowed anime cannot be favorited",
        });
        return;
      }
      if ((anime.completedAt === null) !== (anime.completionSource === null)) {
        context.addIssue({
          code: "custom",
          path: ["anime"],
          message: "Completion date and source must be set together",
        });
        return;
      }
      if (anime.completedAt !== null && anime.completionManualOverride) {
        context.addIssue({
          code: "custom",
          path: ["anime"],
          message: "Completed anime cannot have a manual override",
        });
        return;
      }
      if (anime.completedAt !== null && !anime.isFollowing) {
        context.addIssue({
          code: "custom",
          path: ["anime"],
          message: "Unfollowed anime cannot be completed",
        });
        return;
      }
      animeIds.add(anime.id);
    }

    const seriesGroupIds = new Set<string>();
    const groupedAnimeIds = new Set<number>();
    for (const group of backup.seriesGroups) {
      if (seriesGroupIds.has(group.id)) {
        context.addIssue({
          code: "custom",
          path: ["seriesGroups"],
          message: "Series group ids must be unique",
        });
        return;
      }
      seriesGroupIds.add(group.id);
      for (const animeId of group.animeIds) {
        if (!animeIds.has(animeId) || groupedAnimeIds.has(animeId)) {
          context.addIssue({
            code: "custom",
            path: ["seriesGroups"],
            message: "Series group members must reference unique anime in the backup",
          });
          return;
        }
        groupedAnimeIds.add(animeId);
      }
    }

    const notificationKeys = new Set<string>();
    for (const notification of backup.notifications) {
      if (!animeIds.has(notification.animeId)) {
        context.addIssue({
          code: "custom",
          path: ["notifications"],
          message: "Notifications must reference an anime in the backup",
        });
        return;
      }
      const key = `${String(notification.animeId)}:${String(notification.episodeNumber)}`;
      if (notificationKeys.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["notifications"],
          message: "Notification rows must be unique",
        });
        return;
      }
      notificationKeys.add(key);
    }

    const dismissedIds = new Set<number>();
    for (const dismissed of backup.dismissedRecommendations) {
      if (dismissedIds.has(dismissed.animeId)) {
        context.addIssue({
          code: "custom",
          path: ["dismissedRecommendations"],
          message: "Dismissed recommendations must be unique",
        });
        return;
      }
      dismissedIds.add(dismissed.animeId);
    }
  });

export type Backup = z.infer<typeof backupSchema>;

export type BackupErrorCode = "tooLarge" | "invalidJson" | "invalidFormat";

export class BackupError extends Error {
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode) {
    super(code);
    this.name = "BackupError";
    this.code = code;
  }
}

/** Checks the byte ceiling before reading so a huge file is never loaded. */
export async function readBackupFile(file: File): Promise<Backup> {
  if (file.size > MAX_BACKUP_BYTES) {
    throw new BackupError("tooLarge");
  }

  let raw: string;
  try {
    raw = await file.text();
  } catch {
    throw new BackupError("invalidJson");
  }

  return parseBackupText(raw);
}

/** Parses and validates a backup without touching the database. */
export function parseBackupText(raw: string): Backup {
  if (new TextEncoder().encode(raw).length > MAX_BACKUP_BYTES) {
    throw new BackupError("tooLarge");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BackupError("invalidJson");
  }

  const result = backupSchema.safeParse(parsed);
  if (!result.success) {
    throw new BackupError("invalidFormat");
  }
  return result.data;
}

/** Returns the settings represented by a validated backup. */
export function backupSettings(backup: Backup): Settings {
  const preferredPlatforms = [...backup.settings.preferred_platforms];
  if (
    backup.version < 5 &&
    preferredPlatforms.length > 0 &&
    !preferredPlatforms.includes(OTHER_PLATFORMS)
  ) {
    preferredPlatforms.push(OTHER_PLATFORMS);
  }
  return {
    language: backup.settings.language,
    notificationsEnabled: backup.settings.notifications_enabled,
    notifyOnlyFavorites: backup.settings.notify_only_favorites,
    notificationDelayMinutes: backup.settings.notification_delay_minutes,
    checkIntervalMinutes: backup.settings.check_interval_minutes,
    preferredPlatforms,
    startWithSystem: backup.settings.start_with_system,
    autoUpdate: backup.settings.auto_update,
  };
}

/** Sends a validated backup to the Rust transactional import command. */
export async function importBackup(backup: Backup): Promise<void> {
  const valid = backupSchema.parse(backup);
  await invoke("import_backup", { backupJson: JSON.stringify(valid) });
}

const backupPathSchema = z.string().min(1).max(4096);

/** Writes a backup through Rust and returns the absolute file path. */
export async function exportBackup(): Promise<string> {
  const path = await invoke("export_backup");
  return backupPathSchema.parse(path);
}

/** Opens the app-owned backup directory in the system file manager. */
export async function openBackupDirectory(): Promise<void> {
  await invoke("open_backup_directory");
}
