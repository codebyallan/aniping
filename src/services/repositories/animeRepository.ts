import { z } from "zod";

import { getDb } from "@/services/db";
import {
  animeMetadataSchema,
  completionSourceSchema,
  followBaselineSchema,
  manualWatchLinkSchema,
  notificationDelayMinutesSchema,
  watchedEpisodeSchema,
  type Anime,
  type AnimeMetadata,
  type CompletionSource,
  type FollowBaseline,
  type ManualWatchLink,
  type NotificationDelayMinutes,
} from "@/types/domain";

import { animeRowSchema, mapAnimeRow } from "./rowSchemas";

/**
 * Fixed column list shared by the read queries. It is a compile-time constant;
 * no user input is ever interpolated into SQL text.
 */
const ANIME_COLUMNS = `
  id, title_romaji, title_english, title_native, cover_url, cover_color, banner_url,
  synopsis, status, format, season_year, total_episodes, duration_minutes, average_score,
  genres, site_url, next_episode_number, next_episode_airing_at, streaming_episodes, platform_links,
  manual_watch_url, manual_watch_label, is_following, is_favorite, notifications_muted, notification_delay_minutes, last_watched_episode, followed_at, followed_at_episode, updated_at,
  completed_at, completion_source, completion_manual_override
`;

const LIST_FOLLOWING_SQL = `
  SELECT ${ANIME_COLUMNS}
  FROM anime
  WHERE is_following = 1 AND completed_at IS NULL
  ORDER BY is_favorite DESC, title_romaji COLLATE NOCASE ASC
`;

const LIST_COMPLETED_SQL = `
  SELECT ${ANIME_COLUMNS}
  FROM anime
  WHERE is_following = 1 AND completed_at IS NOT NULL
  ORDER BY completed_at DESC, is_favorite DESC, title_romaji COLLATE NOCASE ASC
`;

const GET_ANIME_SQL = `SELECT ${ANIME_COLUMNS} FROM anime WHERE id = $1`;

const FOLLOW_ANIME_SQL = `
  INSERT INTO anime (
    id, title_romaji, title_english, title_native, cover_url, cover_color, banner_url,
    synopsis, status, format, season_year, total_episodes, duration_minutes, average_score,
    genres, site_url, next_episode_number, next_episode_airing_at, streaming_episodes, platform_links,
    is_following, followed_at, followed_at_episode, updated_at
  ) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
    $21, $22, $23, $24
  )
  ON CONFLICT (id) DO UPDATE SET
    title_romaji = excluded.title_romaji,
    title_english = excluded.title_english,
    title_native = excluded.title_native,
    cover_url = excluded.cover_url,
    cover_color = excluded.cover_color,
    banner_url = excluded.banner_url,
    synopsis = excluded.synopsis,
    status = excluded.status,
    format = excluded.format,
    season_year = excluded.season_year,
    total_episodes = excluded.total_episodes,
    duration_minutes = excluded.duration_minutes,
    average_score = excluded.average_score,
    genres = excluded.genres,
    site_url = excluded.site_url,
    next_episode_number = excluded.next_episode_number,
    next_episode_airing_at = excluded.next_episode_airing_at,
    streaming_episodes = excluded.streaming_episodes,
    platform_links = excluded.platform_links,
    is_following = 1,
    is_favorite = CASE WHEN anime.is_following = 1 THEN anime.is_favorite ELSE 0 END,
    notifications_muted = CASE WHEN anime.is_following = 1 THEN anime.notifications_muted ELSE 0 END,
    notification_delay_minutes = CASE WHEN anime.is_following = 1 THEN anime.notification_delay_minutes ELSE NULL END,
    followed_at = CASE WHEN anime.is_following = 1 THEN anime.followed_at ELSE excluded.followed_at END,
    followed_at_episode = CASE WHEN anime.is_following = 1 THEN anime.followed_at_episode ELSE excluded.followed_at_episode END,
    last_watched_episode = CASE WHEN anime.is_following = 1 THEN anime.last_watched_episode ELSE 0 END,
    completed_at = CASE WHEN anime.is_following = 1 THEN anime.completed_at ELSE NULL END,
    completion_source = CASE WHEN anime.is_following = 1 THEN anime.completion_source ELSE NULL END,
    completion_manual_override = CASE WHEN anime.is_following = 1 THEN anime.completion_manual_override ELSE 0 END,
    updated_at = excluded.updated_at
`;

const REFRESH_ANIME_SQL = `
  UPDATE anime SET
    title_romaji = $2,
    title_english = $3,
    title_native = $4,
    cover_url = $5,
    cover_color = $6,
    banner_url = $7,
    synopsis = $8,
    status = $9,
    format = $10,
    season_year = $11,
    total_episodes = $12,
    duration_minutes = $13,
    average_score = $14,
    genres = $15,
    site_url = $16,
    next_episode_number = $17,
    next_episode_airing_at = $18,
    streaming_episodes = $19,
    platform_links = $20,
    updated_at = $21
  WHERE id = $1 AND is_following = 1
`;

const UNFOLLOW_ANIME_SQL = `
  UPDATE anime SET is_following = 0, is_favorite = 0, notifications_muted = 0, notification_delay_minutes = NULL, last_watched_episode = 0, completed_at = NULL, completion_source = NULL, completion_manual_override = 0, updated_at = $2 WHERE id = $1
`;

const SET_LAST_WATCHED_EPISODE_SQL = `
  UPDATE anime SET last_watched_episode = $2, updated_at = $3 WHERE id = $1 AND is_following = 1
`;

const SET_FAVORITE_SQL = `
  UPDATE anime SET is_favorite = $2, updated_at = $3 WHERE id = $1 AND is_following = 1
`;

const SET_NOTIFICATIONS_MUTED_SQL = `
  UPDATE anime SET notifications_muted = $2, updated_at = $3 WHERE id = $1 AND is_following = 1
`;

const SET_NOTIFICATION_DELAY_SQL = `
  UPDATE anime SET notification_delay_minutes = $2, updated_at = $3 WHERE id = $1 AND is_following = 1
`;

const SET_MANUAL_WATCH_LINK_SQL = `
  UPDATE anime SET manual_watch_url = $2, manual_watch_label = $3, updated_at = $4 WHERE id = $1
`;

const SET_COMPLETED_SQL = `
  UPDATE anime SET completed_at = $2, completion_source = $3, completion_manual_override = 0, updated_at = $2 WHERE id = $1 AND is_following = 1
`;

const CLEAR_COMPLETION_SQL = `
  UPDATE anime SET completed_at = NULL, completion_source = NULL, completion_manual_override = $3, updated_at = $2 WHERE id = $1 AND is_following = 1
`;

const animeIdSchema = z.number().int().positive();
const timestampSchema = z.number().int().nonnegative();

function parseAnimeRows(rows: unknown[]): Anime[] {
  return z.array(animeRowSchema).parse(rows).map(mapAnimeRow);
}

/** All non-completed followed anime, favorites first then by romaji title. */
export async function listFollowing(): Promise<Anime[]> {
  const db = await getDb();
  const rows = await db.select(LIST_FOLLOWING_SQL);
  return parseAnimeRows(rows);
}

/** All completed anime, most recently completed first. */
export async function listCompleted(): Promise<Anime[]> {
  const db = await getDb();
  const rows = await db.select(LIST_COMPLETED_SQL);
  return parseAnimeRows(rows);
}

export async function getAnimeById(id: number): Promise<Anime | null> {
  const validId = animeIdSchema.parse(id);
  const db = await getDb();
  const rows = await db.select(GET_ANIME_SQL, [validId]);
  const parsed = z.array(animeRowSchema).max(1).parse(rows);
  const row = parsed[0];
  return row ? mapAnimeRow(row) : null;
}

/**
 * Inserts or reactivates an anime. A new follow stores the notification baseline;
 * following an already-followed anime keeps its existing baseline and manual link.
 */
export async function followAnime(metadata: AnimeMetadata, baseline: FollowBaseline): Promise<void> {
  const anime = animeMetadataSchema.parse(metadata);
  const validBaseline = followBaselineSchema.parse(baseline);
  const db = await getDb();
  await db.execute(FOLLOW_ANIME_SQL, [
    anime.id,
    anime.titleRomaji,
    anime.titleEnglish,
    anime.titleNative,
    anime.coverUrl,
    anime.coverColor,
    anime.bannerUrl,
    anime.synopsis,
    anime.status,
    anime.format,
    anime.seasonYear,
    anime.totalEpisodes,
    anime.durationMinutes,
    anime.averageScore,
    JSON.stringify(anime.genres),
    anime.siteUrl,
    anime.nextEpisodeNumber,
    anime.nextEpisodeAiringAt,
    JSON.stringify(anime.streamingEpisodes),
    JSON.stringify(anime.platformLinks),
    1,
    validBaseline.followedAt,
    validBaseline.followedAtEpisode,
    validBaseline.followedAt,
  ]);
}

/** Updates AniList metadata of a followed anime without touching follow, favorite, or manual link state. */
export async function refreshAnime(metadata: AnimeMetadata, updatedAt: number): Promise<void> {
  const anime = animeMetadataSchema.parse(metadata);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  await db.execute(REFRESH_ANIME_SQL, [
    anime.id,
    anime.titleRomaji,
    anime.titleEnglish,
    anime.titleNative,
    anime.coverUrl,
    anime.coverColor,
    anime.bannerUrl,
    anime.synopsis,
    anime.status,
    anime.format,
    anime.seasonYear,
    anime.totalEpisodes,
    anime.durationMinutes,
    anime.averageScore,
    JSON.stringify(anime.genres),
    anime.siteUrl,
    anime.nextEpisodeNumber,
    anime.nextEpisodeAiringAt,
    JSON.stringify(anime.streamingEpisodes),
    JSON.stringify(anime.platformLinks),
    now,
  ]);
}

/** Soft delete: keeps notification history so re-following cannot replay old episodes, and clears favorite state. */
export async function unfollowAnime(id: number, updatedAt: number): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  await db.execute(UNFOLLOW_ANIME_SQL, [validId, now]);
}

/** Updates favorite state for a followed anime. Unfollowed anime cannot be favorited. */
export async function setAnimeFavorite(
  id: number,
  isFavorite: boolean,
  updatedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validFavorite = z.boolean().parse(isFavorite);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  const result = await db.execute(SET_FAVORITE_SQL, [validId, validFavorite ? 1 : 0, now]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to update favorite state");
  }
}

/** Updates notification mute state for a followed anime without changing follow, favorite, or metadata. */
export async function setAnimeNotificationsMuted(
  id: number,
  notificationsMuted: boolean,
  updatedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validMuted = z.boolean().parse(notificationsMuted);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  const result = await db.execute(SET_NOTIFICATIONS_MUTED_SQL, [validId, validMuted ? 1 : 0, now]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to update notification mute state");
  }
}

/** Updates the per-anime notification delay override, or null to use the global default. */
export async function setAnimeNotificationDelay(
  id: number,
  notificationDelayMinutes: NotificationDelayMinutes | null,
  updatedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validDelay = notificationDelayMinutesSchema.nullable().parse(notificationDelayMinutes);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  const result = await db.execute(SET_NOTIFICATION_DELAY_SQL, [validId, validDelay, now]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to update notification delay");
  }
}

/** Updates the last watched episode for a followed anime without changing metadata or notifications. */
export async function setAnimeLastWatchedEpisode(
  id: number,
  episode: number,
  updatedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validEpisode = watchedEpisodeSchema.parse(episode);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  const result = await db.execute(SET_LAST_WATCHED_EPISODE_SQL, [validId, validEpisode, now]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to update watched progress");
  }
}

/** Saves or clears the manual watch link and its optional label. Invalid links are rejected before SQL runs. */
export async function setManualWatchLink(
  id: number,
  link: ManualWatchLink | null,
  updatedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validLink = manualWatchLinkSchema.nullable().parse(link);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  await db.execute(SET_MANUAL_WATCH_LINK_SQL, [
    validId,
    validLink?.url ?? null,
    validLink?.label ?? null,
    now,
  ]);
}

/** Marks a followed anime as completed with an automatic or manual source. */
export async function setAnimeCompleted(
  id: number,
  source: CompletionSource,
  completedAt: number,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const validSource = completionSourceSchema.parse(source);
  const now = timestampSchema.parse(completedAt);
  const db = await getDb();
  const result = await db.execute(SET_COMPLETED_SQL, [validId, now, validSource]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to complete");
  }
}

/** Returns a completed anime to Following without touching progress or favorite state. */
export async function clearAnimeCompletion(
  id: number,
  updatedAt: number,
  manualOverride: boolean,
): Promise<void> {
  const validId = animeIdSchema.parse(id);
  const now = timestampSchema.parse(updatedAt);
  const override = z.boolean().parse(manualOverride);
  const db = await getDb();
  const result = await db.execute(CLEAR_COMPLETION_SQL, [validId, now, override ? 1 : 0]);
  if (result.rowsAffected !== 1) {
    throw new Error("Anime must be followed to update completion state");
  }
}
