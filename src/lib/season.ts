import { z } from "zod";

import type { AnimeMetadata } from "@/types/domain";

/**
 * AniList MediaSeason enum values verified against https://graphql.anilist.co:
 * - WINTER: predominantly started airing between January and March
 * - SPRING: predominantly started airing between April and June
 * - SUMMER: predominantly started airing between July and September
 * - FALL: predominantly started airing between October and November (December
 *   falls at the end of the Fall quarter before Winter begins in January).
 *
 * Continuing series from earlier seasons are intentionally NOT merged into a
 * season view because AniList's `Page.media(season, seasonYear)` returns only
 * titles that premiered in that season, and merging a separate `RELEASING`
 * query would break clean pagination and double request cost under AniList's
 * 30 req/min rate limit. Users can follow continuing series from Search and
 * track them on Home.
 */
export const ANIME_SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;
export const animeSeasonSchema = z.enum(ANIME_SEASONS);
export type AnimeSeason = z.infer<typeof animeSeasonSchema>;

export const seasonYearSchema = z.number().int().min(1940).max(2200);

export interface SeasonPeriod {
  season: AnimeSeason;
  year: number;
}

export const SEASON_SORT_OPTIONS = ["POPULARITY_DESC", "SCORE_DESC", "NEXT_EPISODE"] as const;
export type SeasonSortOption = (typeof SEASON_SORT_OPTIONS)[number];

/** Server-side MediaSort values supported by AniList for seasonal browsing. */
export const SEASON_API_SORTS = ["POPULARITY_DESC", "SCORE_DESC"] as const;
export type SeasonApiSort = (typeof SEASON_API_SORTS)[number];

/**
 * Anime-only formats accepted by AniList's `MediaFormat` enum (excludes manga,
 * light novels, and one-shots since seasonal queries set `type: ANIME`).
 */
export const SEASON_FORMAT_OPTIONS = [
  "TV",
  "TV_SHORT",
  "MOVIE",
  "SPECIAL",
  "OVA",
  "ONA",
  "MUSIC",
] as const;
export type SeasonFormatOption = (typeof SEASON_FORMAT_OPTIONS)[number];
export const seasonFormatSchema = z.enum(SEASON_FORMAT_OPTIONS);

/**
 * Non-adult genres from AniList's `GenreCollection` (excludes `"Hentai"` since
 * seasonal browsing always enforces `isAdult: false`).
 */
export const SEASON_GENRE_OPTIONS = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
] as const;
export type SeasonGenreOption = (typeof SEASON_GENRE_OPTIONS)[number];
export const seasonGenreSchema = z.enum(SEASON_GENRE_OPTIONS);

export interface SeasonQueryParams {
  season: AnimeSeason;
  year: number;
  sort: SeasonApiSort;
  genre: SeasonGenreOption | null;
  format: SeasonFormatOption | null;
}

export function getSeasonApiSort(sort: SeasonSortOption): SeasonApiSort {
  return sort === "SCORE_DESC" ? "SCORE_DESC" : "POPULARITY_DESC";
}

/**
 * Computes the current AniList season and year from a local calendar date.
 * - Jan–Mar -> WINTER (year)
 * - Apr–Jun -> SPRING (year)
 * - Jul–Sep -> SUMMER (year)
 * - Oct–Dec -> FALL (year)
 */
export function getCurrentSeason(date: Date = new Date()): SeasonPeriod {
  const month = date.getMonth();
  const year = date.getFullYear();

  if (month <= 2) {
    return { season: "WINTER", year };
  }
  if (month <= 5) {
    return { season: "SPRING", year };
  }
  if (month <= 8) {
    return { season: "SUMMER", year };
  }
  return { season: "FALL", year };
}

export function getPreviousSeason(period: SeasonPeriod): SeasonPeriod {
  switch (period.season) {
    case "WINTER":
      return { season: "FALL", year: period.year - 1 };
    case "SPRING":
      return { season: "WINTER", year: period.year };
    case "SUMMER":
      return { season: "SPRING", year: period.year };
    case "FALL":
      return { season: "SUMMER", year: period.year };
  }
}

export function getNextSeason(period: SeasonPeriod): SeasonPeriod {
  switch (period.season) {
    case "WINTER":
      return { season: "SPRING", year: period.year };
    case "SPRING":
      return { season: "SUMMER", year: period.year };
    case "SUMMER":
      return { season: "FALL", year: period.year };
    case "FALL":
      return { season: "WINTER", year: period.year + 1 };
  }
}

export function isSameSeason(a: SeasonPeriod, b: SeasonPeriod): boolean {
  return a.season === b.season && a.year === b.year;
}

export function seasonCacheKey(params: SeasonQueryParams): string {
  return [
    params.season,
    String(params.year),
    params.sort,
    params.genre ?? "ALL",
    params.format ?? "ALL",
  ].join(":");
}

/**
 * Applies client-side sorting when needed. AniList's `MediaSort` enum does not
 * include a next-airing-episode sort, so `NEXT_EPISODE` sorts the loaded items
 * by soonest scheduled air time ascending (unscheduled items last), keeping the
 * original relative order on ties.
 */
export function sortSeasonAnime(
  items: readonly AnimeMetadata[],
  sort: SeasonSortOption,
): AnimeMetadata[] {
  if (sort !== "NEXT_EPISODE") {
    return [...items];
  }

  return [...items]
    .map((anime, index) => ({ anime, index }))
    .sort((a, b) => {
      const aAir = a.anime.nextEpisodeAiringAt;
      const bAir = b.anime.nextEpisodeAiringAt;
      if (aAir !== null && bAir !== null) {
        return aAir !== bAir ? aAir - bAir : a.index - b.index;
      }
      if (aAir !== null) {
        return -1;
      }
      if (bAir !== null) {
        return 1;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.anime);
}
