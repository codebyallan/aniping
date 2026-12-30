import { z } from "zod";

import { httpsUrlSchema } from "@/services/url";

export const ANIME_STATUSES = ["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"] as const;
export const animeStatusSchema = z.enum(ANIME_STATUSES);
export type AnimeStatus = z.infer<typeof animeStatusSchema>;

export const NOTIFICATION_DELAY_OPTIONS = [0, 60, 180, 360, 1440] as const;
export const notificationDelayMinutesSchema = z.union([
  z.literal(0),
  z.literal(60),
  z.literal(180),
  z.literal(360),
  z.literal(1440),
]);
export type NotificationDelayMinutes = z.infer<typeof notificationDelayMinutesSchema>;

export const ANIME_FORMATS = [
  "TV",
  "TV_SHORT",
  "MOVIE",
  "SPECIAL",
  "OVA",
  "ONA",
  "MUSIC",
  "MANGA",
  "NOVEL",
  "ONE_SHOT",
] as const;
export const animeFormatSchema = z.enum(ANIME_FORMATS);
export type AnimeFormat = z.infer<typeof animeFormatSchema>;

export const streamingEpisodeSchema = z.object({
  title: z.string().max(400),
  url: httpsUrlSchema,
  site: z.string().max(80),
});
export type StreamingEpisode = z.infer<typeof streamingEpisodeSchema>;

export const streamingPlatformLinkSchema = z.object({
  site: z.string().trim().min(1).max(120),
  url: httpsUrlSchema,
  language: z.string().max(80).nullable(),
});
export type StreamingPlatformLink = z.infer<typeof streamingPlatformLinkSchema>;

export const coverColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const animeMetadataSchema = z.object({
  id: z.number().int().positive(),
  titleRomaji: z.string().min(1).max(300),
  titleEnglish: z.string().max(300).nullable(),
  titleNative: z.string().max(300).nullable(),
  coverUrl: httpsUrlSchema.nullable(),
  coverColor: coverColorSchema.nullable(),
  bannerUrl: httpsUrlSchema.nullable(),
  synopsis: z.string().max(20_000),
  status: animeStatusSchema,
  format: animeFormatSchema.nullable(),
  seasonYear: z.number().int().min(1900).max(2200).nullable(),
  totalEpisodes: z.number().int().min(0).max(20_000).nullable(),
  durationMinutes: z.number().int().min(0).max(2000).nullable(),
  averageScore: z.number().int().min(0).max(100).nullable(),
  genres: z.array(z.string().min(1).max(60)).max(50),
  siteUrl: httpsUrlSchema,
  nextEpisodeNumber: z.number().int().positive().nullable(),
  nextEpisodeAiringAt: z.number().int().nonnegative().nullable(),
  streamingEpisodes: z.array(streamingEpisodeSchema).max(500),
  platformLinks: z.array(streamingPlatformLinkSchema).max(100),
});
export type AnimeMetadata = z.infer<typeof animeMetadataSchema>;

export const watchedEpisodeSchema = z.number().int().min(0).max(20_000);
export type WatchedEpisode = z.infer<typeof watchedEpisodeSchema>;

export const COMPLETION_SOURCES = ["auto", "manual"] as const;
export const completionSourceSchema = z.enum(COMPLETION_SOURCES);
export type CompletionSource = z.infer<typeof completionSourceSchema>;

export const manualWatchLabelSchema = z.string().trim().min(1).max(80);
export type ManualWatchLabel = z.infer<typeof manualWatchLabelSchema>;

export const manualWatchLinkSchema = z
  .object({
    url: httpsUrlSchema,
    label: manualWatchLabelSchema.nullable(),
  })
  .strict();
export type ManualWatchLink = z.infer<typeof manualWatchLinkSchema>;

export interface Anime extends AnimeMetadata {
  manualWatchUrl: string | null;
  manualWatchLabel: string | null;
  isFavorite: boolean;
  notificationsMuted: boolean;
  notificationDelayMinutes: NotificationDelayMinutes | null;
  lastWatchedEpisode: number;
  followedAt: number;
  followedAtEpisode: number | null;
  updatedAt: number;
  completedAt: number | null;
  completionSource: CompletionSource | null;
  completionManualOverride: boolean;
}

export const followBaselineSchema = z.object({
  followedAt: z.number().int().nonnegative(),
  followedAtEpisode: z.number().int().nonnegative().nullable(),
});
export type FollowBaseline = z.infer<typeof followBaselineSchema>;
