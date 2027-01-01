import { getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

export const HOME_TO_WATCH_LIMIT = 5;

function pendingEpisodes(anime: Anime): number {
  return getWatchProgress(anime).remaining ?? 0;
}

function compareNames(first: Anime, second: Anime): number {
  return (first.titleEnglish ?? first.titleRomaji).localeCompare(
    second.titleEnglish ?? second.titleRomaji,
    undefined,
    { sensitivity: "base" },
  );
}

/** Returns the home-screen preview, prioritizing favorites and larger backlogs. */
export function getHomeToWatchAnime(following: readonly Anime[]): Anime[] {
  return following
    .filter((anime) => pendingEpisodes(anime) > 0)
    .sort(
      (first, second) =>
        Number(second.isFavorite) - Number(first.isFavorite) ||
        pendingEpisodes(second) - pendingEpisodes(first) ||
        (first.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER) -
          (second.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER) ||
        compareNames(first, second),
    )
    .slice(0, HOME_TO_WATCH_LIMIT);
}

/** Counts all known unwatched aired episodes, including anime beyond the preview limit. */
export function getPendingEpisodeCount(following: readonly Anime[]): number {
  return following.reduce((total, anime) => total + pendingEpisodes(anime), 0);
}
