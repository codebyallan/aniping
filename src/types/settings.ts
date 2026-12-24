import { z } from "zod";

import { LANGUAGE_OPTIONS } from "@/i18n";
import {
  NOTIFICATION_DELAY_OPTIONS,
  notificationDelayMinutesSchema,
  type NotificationDelayMinutes,
} from "@/types/domain";

export {
  NOTIFICATION_DELAY_OPTIONS,
  notificationDelayMinutesSchema,
  type NotificationDelayMinutes,
};

/**
 * Platform names as they appear in AniList `streamingEpisodes.site`.
 * AniList sites outside this list are controlled by the Other platforms option.
 */
export const OTHER_PLATFORMS = "Other platforms";

export const PLATFORM_OPTIONS = [
  "Crunchyroll",
  "Netflix",
  "Prime Video",
  "Disney+",
  "HIDIVE",
  "Hulu",
  "Max",
  "YouTube",
  "Bilibili",
  "Anime Onegai",
  OTHER_PLATFORMS,
] as const;
export const platformSchema = z.enum(PLATFORM_OPTIONS);
export type Platform = z.infer<typeof platformSchema>;

export const CHECK_INTERVAL_OPTIONS = [15, 30, 60, 180, 360, 720, 1440] as const;

export const checkIntervalSchema = z
  .number()
  .int()
  .refine((value) => CHECK_INTERVAL_OPTIONS.some((option) => option === value), {
    message: "Unsupported check interval",
  });

export const preferredPlatformsSchema = z.array(platformSchema).max(PLATFORM_OPTIONS.length);
export const languageSchema = z.enum(LANGUAGE_OPTIONS);

export const settingsSchema = z.object({
  language: languageSchema,
  notificationsEnabled: z.boolean(),
  notifyOnlyFavorites: z.boolean(),
  notificationDelayMinutes: notificationDelayMinutesSchema,
  checkIntervalMinutes: checkIntervalSchema,
  preferredPlatforms: preferredPlatformsSchema,
  startWithSystem: z.boolean(),
  autoUpdate: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  language: "en-US",
  notificationsEnabled: true,
  notifyOnlyFavorites: false,
  notificationDelayMinutes: 0,
  checkIntervalMinutes: 60,
  preferredPlatforms: ["Crunchyroll", "Netflix", OTHER_PLATFORMS],
  startWithSystem: false,
  autoUpdate: false,
};
