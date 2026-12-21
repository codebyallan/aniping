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
