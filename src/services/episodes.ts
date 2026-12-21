import type { AnimeMetadata } from "@/types/domain";

type EpisodeInfo = Pick<AnimeMetadata, "status" | "totalEpisodes" | "nextEpisodeNumber">;

/**
 * Latest episode that has aired according to AniList.
 *
 * - With a scheduled next episode, the latest aired one is the previous number.
 * - Finished/cancelled series fall back to the total episode count.
 * - Anything else is unknown (null): the UI falls back to the series page
 *   instead of guessing.
 */
export function latestAiredEpisode(anime: EpisodeInfo): number | null {
  if (anime.nextEpisodeNumber !== null) {
    return Math.max(0, anime.nextEpisodeNumber - 1);
  }

  if ((anime.status === "FINISHED" || anime.status === "CANCELLED") && anime.totalEpisodes !== null) {
    return anime.totalEpisodes;
  }

  return null;
}

/**
 * Notification baseline stored when following. Unreleased series have aired
 * zero episodes, so their first episode may notify. When the latest aired
 * episode is otherwise unknown, the baseline stays null and no episode is
 * notified for that anime rather than risking a replay of past episodes.
 */
export function followBaselineEpisode(anime: EpisodeInfo): number | null {
  const latest = latestAiredEpisode(anime);
  if (latest !== null) {
    return latest;
  }
  return anime.status === "NOT_YET_RELEASED" ? 0 : null;
}
