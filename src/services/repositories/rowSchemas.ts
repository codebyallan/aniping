import { z } from "zod";

import { httpsUrlSchema } from "@/services/url";
import {
  animeFormatSchema,
  animeStatusSchema,
  completionSourceSchema,
  coverColorSchema,
  manualWatchLabelSchema,
  notificationDelayMinutesSchema,
  streamingPlatformLinkSchema,
  streamingEpisodeSchema,
  watchedEpisodeSchema,
  type Anime,
  type StreamingPlatformLink,
  type StreamingEpisode,
} from "@/types/domain";

const genresColumnSchema = z.string().transform((raw, ctx): string[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    ctx.addIssue({ code: "custom", message: "genres column is not valid JSON" });
    return z.NEVER;
  }

  const result = z.array(z.string().min(1).max(60)).max(50).safeParse(parsed);
  if (!result.success) {
    ctx.addIssue({ code: "custom", message: "genres column has an invalid shape" });
    return z.NEVER;
  }
  return result.data;
});

const streamingEpisodesColumnSchema = z.string().transform((raw, ctx): StreamingEpisode[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    ctx.addIssue({ code: "custom", message: "streaming_episodes column is not valid JSON" });
    return z.NEVER;
  }

  const list = z.array(z.unknown()).max(500).safeParse(parsed);
  if (!list.success) {
    ctx.addIssue({ code: "custom", message: "streaming_episodes column has an invalid shape" });
    return z.NEVER;
  }

  // Drop entries with unsafe or malformed URLs instead of failing the whole anime.
  const episodes: StreamingEpisode[] = [];
  for (const item of list.data) {
    const result = streamingEpisodeSchema.safeParse(item);
    if (result.success) {
      episodes.push(result.data);
    }
  }
  return episodes;
});

const platformLinksColumnSchema = z.string().transform((raw, ctx): StreamingPlatformLink[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    ctx.addIssue({ code: "custom", message: "platform_links column is not valid JSON" });
    return z.NEVER;
  }

  const list = z.array(z.unknown()).max(500).safeParse(parsed);
  if (!list.success) {
    ctx.addIssue({ code: "custom", message: "platform_links column has an invalid shape" });
    return z.NEVER;
  }

  const links: StreamingPlatformLink[] = [];
  for (const item of list.data) {
    const result = streamingPlatformLinkSchema.safeParse(item);
    if (result.success) {
      links.push(result.data);
    }
  }
  return links.slice(0, 100);
});

/** Validates one row of the `anime` table as returned by SQLite. */
export const animeRowSchema = z.object({
  id: z.number().int().positive(),
  title_romaji: z.string().min(1).max(300),
  title_english: z.string().max(300).nullable(),
  title_native: z.string().max(300).nullable(),
  cover_url: httpsUrlSchema.nullable(),
  cover_color: coverColorSchema.nullable(),
  banner_url: httpsUrlSchema.nullable(),
  synopsis: z.string().max(20_000),
  status: animeStatusSchema,
  format: animeFormatSchema.nullable(),
  season_year: z.number().int().min(1900).max(2200).nullable(),
  total_episodes: z.number().int().min(0).max(20_000).nullable(),
  duration_minutes: z.number().int().min(0).max(2000).nullable(),
  average_score: z.number().int().min(0).max(100).nullable(),
  genres: genresColumnSchema,
  site_url: httpsUrlSchema,
  next_episode_number: z.number().int().positive().nullable(),
  next_episode_airing_at: z.number().int().nonnegative().nullable(),
  streaming_episodes: streamingEpisodesColumnSchema,
  platform_links: platformLinksColumnSchema,
  manual_watch_url: httpsUrlSchema.nullable(),
  manual_watch_label: manualWatchLabelSchema.nullable(),
  is_following: z.union([z.literal(0), z.literal(1)]),
  is_favorite: z.union([z.literal(0), z.literal(1)]),
  notifications_muted: z.union([z.literal(0), z.literal(1)]),
  notification_delay_minutes: notificationDelayMinutesSchema.nullable(),
  last_watched_episode: watchedEpisodeSchema,
  followed_at: z.number().int().nonnegative(),
  followed_at_episode: z.number().int().nonnegative().nullable(),
  updated_at: z.number().int().nonnegative(),
  completed_at: z.number().int().nonnegative().nullable(),
  completion_source: completionSourceSchema.nullable(),
  completion_manual_override: z.union([z.literal(0), z.literal(1)]),
});

/** Raw SQLite row as returned by the SQL plugin (JSON columns are still strings). */
export type AnimeRowInput = z.input<typeof animeRowSchema>;

/** Validated row after JSON columns have been parsed. */
export type AnimeRow = z.output<typeof animeRowSchema>;

export const settingRowSchema = z.object({
  key: z.string().min(1).max(64),
  value: z.string().max(8192),
});

export type SettingRow = z.infer<typeof settingRowSchema>;

export function mapAnimeRow(row: AnimeRow): Anime {
  return {
    id: row.id,
    titleRomaji: row.title_romaji,
    titleEnglish: row.title_english,
    titleNative: row.title_native,
    coverUrl: row.cover_url,
    coverColor: row.cover_color,
    bannerUrl: row.banner_url,
    synopsis: row.synopsis,
    status: row.status,
    format: row.format,
    seasonYear: row.season_year,
    totalEpisodes: row.total_episodes,
    durationMinutes: row.duration_minutes,
    averageScore: row.average_score,
    genres: row.genres,
    siteUrl: row.site_url,
    nextEpisodeNumber: row.next_episode_number,
    nextEpisodeAiringAt: row.next_episode_airing_at,
    streamingEpisodes: row.streaming_episodes,
    platformLinks: row.platform_links,
    manualWatchUrl: row.manual_watch_url,
    manualWatchLabel: row.manual_watch_label,
    isFavorite: row.is_favorite === 1,
    notificationsMuted: row.notifications_muted === 1,
    notificationDelayMinutes: row.notification_delay_minutes,
    lastWatchedEpisode: row.last_watched_episode,
    followedAt: row.followed_at,
    followedAtEpisode: row.followed_at_episode,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    completionSource: row.completion_source,
    completionManualOverride: row.completion_manual_override === 1,
  };
}
