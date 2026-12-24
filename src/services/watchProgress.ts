import { latestAiredEpisode } from "@/services/episodes";
import type { Anime } from "@/types/domain";

export const MAX_WATCHED_EPISODE = 20_000;

type WatchProgressAnime = Pick<
  Anime,
  "status" | "totalEpisodes" | "nextEpisodeNumber" | "lastWatchedEpisode"
>;

export interface WatchProgress {
  watched: number;
  total: number | null;
  aired: number | null;
  /** Aired episodes not yet watched; null when the aired count is unknown. */
  remaining: number | null;
  /** Highest value the editor may store, based on known limits. */
  max: number;
  /** Denominator for the progress bar when one is known. */
  barMax: number | null;
  percent: number | null;
}

/**
 * Latest episode that has aired. Unreleased series are known to have zero
 * aired episodes; other unknown counts stay null instead of being guessed.
 */
export function airedEpisodeLimit(anime: WatchProgressAnime): number | null {
  const latest = latestAiredEpisode(anime);
  if (latest !== null) {
    return latest;
  }
  return anime.status === "NOT_YET_RELEASED" ? 0 : null;
}

/** Clamps watched progress to known aired/total limits and the stored maximum. */
export function clampWatchedEpisode(value: number, anime: WatchProgressAnime): number {
  const limit = airedEpisodeLimit(anime) ?? anime.totalEpisodes ?? MAX_WATCHED_EPISODE;
  const max = Math.min(Math.max(0, limit), MAX_WATCHED_EPISODE);
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(0, Math.trunc(value)), max);
}

export function getWatchProgress(anime: WatchProgressAnime): WatchProgress {
  const aired = airedEpisodeLimit(anime);
  const total = anime.totalEpisodes;
  const max = Math.min(
    Math.max(0, aired ?? total ?? MAX_WATCHED_EPISODE),
    MAX_WATCHED_EPISODE,
  );
  const watched = Math.min(Math.max(0, Math.trunc(anime.lastWatchedEpisode)), max);
  const remaining = aired === null ? null : Math.max(0, aired - watched);
  const barMax = total !== null && total > 0 ? total : aired !== null && aired > 0 ? aired : null;
  const percent =
    barMax !== null ? Math.min(100, Math.round((watched / barMax) * 100)) : null;
  return { watched, total, aired, remaining, max, barMax, percent };
}
