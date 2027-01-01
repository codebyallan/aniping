import { getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

import { normalizeSearchText } from "./quickSearch";

export const FOLLOWING_FILTERS = [
  "airing",
  "upcoming",
  "finished",
  "pending",
  "favorites",
] as const;
export type FollowingFilter = (typeof FOLLOWING_FILTERS)[number];

export const FOLLOWING_SORTS = ["nextEpisode", "name", "pending", "recentlyAdded"] as const;
export type FollowingSort = (typeof FOLLOWING_SORTS)[number];

export interface SeriesGroupSortSummary {
  id: string;
  name: string;
  anime: readonly Anime[];
}

function isPending(anime: Anime): boolean {
  const remaining = getWatchProgress(anime).remaining;
  return remaining !== null && remaining > 0;
}

function matchesFilter(anime: Anime, filter: FollowingFilter): boolean {
  switch (filter) {
    case "airing":
      return anime.status === "RELEASING";
    case "upcoming":
      return anime.status === "NOT_YET_RELEASED";
    case "finished":
      return anime.status === "FINISHED";
    case "pending":
      return isPending(anime);
    case "favorites":
      return anime.isFavorite;
  }
}

/** Applies local title search and all selected filters to individual anime entries. */
export function filterFollowingAnime(
  anime: readonly Anime[],
  query: string,
  filters: ReadonlySet<FollowingFilter>,
): Anime[] {
  const normalizedQuery = normalizeSearchText(query);
  return anime.filter((entry) => {
    const titles = [entry.titleEnglish, entry.titleRomaji, entry.titleNative];
    const matchesQuery =
      normalizedQuery.length === 0 ||
      titles.some(
        (title) => title !== null && normalizeSearchText(title).includes(normalizedQuery),
      );
    return matchesQuery && [...filters].every((filter) => matchesFilter(entry, filter));
  });
}

function compareNames(first: string, second: string): number {
  return first.localeCompare(second, undefined, { sensitivity: "base" });
}

/** Sorts anime using the selected Following order, preserving title/id tie breakers. */
export function sortFollowingAnime(
  anime: readonly Anime[],
  sort: FollowingSort,
): Anime[] {
  return [...anime].sort((first, second) => {
    if (sort === "nextEpisode") {
      const airTime =
        (first.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER) -
        (second.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER);
      if (airTime !== 0) {
        return airTime;
      }
    } else if (sort === "pending") {
      const pending =
        (getWatchProgress(second).remaining ?? 0) -
        (getWatchProgress(first).remaining ?? 0);
      if (pending !== 0) {
        return pending;
      }
    } else if (sort === "recentlyAdded") {
      const addedAt = second.followedAt - first.followedAt;
      if (addedAt !== 0) {
        return addedAt;
      }
    }

    return compareNames(first.titleEnglish ?? first.titleRomaji, second.titleEnglish ?? second.titleRomaji) ||
      first.id - second.id;
  });
}

/** Sorts grouped series by their earliest air time, name, pending episodes, or newest follow. */
export function sortSeriesGroups<T extends SeriesGroupSortSummary>(
  groups: readonly T[],
  sort: FollowingSort,
): T[] {
  return [...groups].sort((first, second) => {
    if (sort === "nextEpisode") {
      const firstAirTime = Math.min(
        ...first.anime.map((anime) => anime.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER),
      );
      const secondAirTime = Math.min(
        ...second.anime.map((anime) => anime.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER),
      );
      if (firstAirTime !== secondAirTime) {
        return firstAirTime - secondAirTime;
      }
    } else if (sort === "pending") {
      const pending = (group: T) =>
        group.anime.reduce(
          (total, anime) => total + (getWatchProgress(anime).remaining ?? 0),
          0,
        );
      const pendingDifference = pending(second) - pending(first);
      if (pendingDifference !== 0) {
        return pendingDifference;
      }
    } else if (sort === "recentlyAdded") {
      const newestFollow = (group: T) =>
        Math.max(...group.anime.map((anime) => anime.followedAt));
      const addedDifference = newestFollow(second) - newestFollow(first);
      if (addedDifference !== 0) {
        return addedDifference;
      }
    } else if (sort === "name") {
      return compareNames(first.name, second.name) || first.id.localeCompare(second.id);
    }

    return compareNames(first.name, second.name) || first.id.localeCompare(second.id);
  });
}
