import { z } from "zod";

/**
 * Platform names as they appear in AniList `streamingEpisodes.site`.
 * The list is curated; unknown sites still resolve, just without preference priority.
 */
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

export const settingsSchema = z.object({
  notificationsEnabled: z.boolean(),
  checkIntervalMinutes: checkIntervalSchema,
  preferredPlatforms: preferredPlatformsSchema,
  startWithSystem: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  notificationsEnabled: true,
  checkIntervalMinutes: 60,
  preferredPlatforms: ["Crunchyroll", "Netflix"],
  startWithSystem: false,
};
